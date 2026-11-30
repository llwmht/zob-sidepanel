using System.Runtime.CompilerServices;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Security.Principal;
using System.Text;
using System.Windows.Forms;

namespace ZobAgent;

static class Program
{
    [STAThread]
    static int Main(string[] args)
    {
        // Fast path: Claude Code runs this on every event, so nothing else may load before it.
        if (args.Length > 0 && args[0] == "hook")
            return HookCommand.Run(new StreamReader(Console.OpenStandardInput(), Encoding.UTF8),
                () => File.ReadAllText(AgentPaths.HookSecretFile),
                HookCommand.CreateHandler());
        if (args.Length > 0 && args[0] == "--install") return Install();
        if (args.Length > 0 && args[0] == "--enable-startup") return EnableStartup();
        return RunTray();
    }

    // Separate methods so the hook path never JIT-compiles anything that touches WinForms, Kestrel or LHM.
    [MethodImpl(MethodImplOptions.NoInlining)]
    static int Install() => Installer.Run();

    [MethodImpl(MethodImplOptions.NoInlining)]
    static int EnableStartup() => Installer.EnableStartup();

    [MethodImpl(MethodImplOptions.NoInlining)]
    static int RunTray()
    {
        Application.SetHighDpiMode(HighDpiMode.PerMonitorV2);
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);

        Mutex? mutex;
        bool created;
        try { mutex = new Mutex(true, Installer.MutexName, out created); }
        catch (UnauthorizedAccessException) { mutex = null; created = false; } // held by an elevated copy
        if (!created)
        {
            mutex?.Dispose();
            if (Installer.RunningFromInstallPath)
                MessageBox.Show("The agent is already running (see the tray).", "zob-sidepanel agent");
            else if (MessageBox.Show("The agent is already running. Install this copy in its place?", "zob-sidepanel agent",
                         MessageBoxButtons.YesNo, MessageBoxIcon.Question) == DialogResult.Yes)
                Installer.StartInstall();
            return 0;
        }

        using (mutex)
        {
            Agent agent;
            try { agent = new Agent(); }
            catch (Exception e)
            {
                Agent.Log($"{DateTime.Now:o} start failed: {e}");
                MessageBox.Show("The agent could not start: " + e.Message, "zob-sidepanel agent", MessageBoxButtons.OK, MessageBoxIcon.Error);
                return 1;
            }
            using (agent)
            using (var tray = new TrayApp(agent))
                Application.Run(tray);
            mutex!.ReleaseMutex();
        }
        return 0;
    }
}

/// <summary>Every part of the running agent, one instance each, shared by the LAN server, the loopback server,
/// the settings page and the tray.</summary>
sealed class Agent : IDisposable
{
    const int LoopbackPort = 8772;
    static readonly object logGate = new();

    readonly string dir = AgentPaths.DataDir;
    readonly object gate = new();
    readonly LhmSource lhm;
    readonly StatsSampler stats;
    readonly MediaSource media = new();
    readonly AudioControl audio = new();
    readonly AgentActions actions;
    readonly SessionTracker tracker = new(() => DateTime.UtcNow);
    readonly LoopbackServer? loopback;
    readonly string settingsSecret = NewSecret();
    AgentConfig cfg;
    X509Certificate2 cert;
    LanServer? lan;
    MdnsAdvertiser? mdns;
    AgentSnapshot? snapshot;

    public DeviceStore Devices { get; }
    public MacroStore Macros { get; }
    public PairingWindow Window { get; } = new(() => DateTime.UtcNow, RandomNumberGenerator.GetBytes);
    public WindowsActions Shell { get; }
    public bool Admin { get; } = IsAdmin();
    public bool Installed { get; } = Installer.RunningFromInstallPath;
    public string? LanError { get; private set; }
    public string? LoopbackError { get; }
    public int Port => cfg.Port;
    public string SettingsUrl => $"http://127.0.0.1:{LoopbackPort}/settings/?s={settingsSecret}";

    /// <summary>Set by the tray: POST /control/quit (an update being installed) calls it from a Kestrel thread.</summary>
    public Action? QuitRequested { get; set; }

    public Agent()
    {
        Directory.CreateDirectory(dir);
        cfg = AgentConfig.LoadOrCreate(dir);
        Devices = new DeviceStore(Path.Combine(dir, "devices.json"));
        Macros = new MacroStore(Path.Combine(dir, "macros.json"));
        stats = new StatsSampler(lhm = new LhmSource(), () => DateTime.UtcNow, Admin);
        Shell = new WindowsActions(audio);
        actions = new AgentActions(new MacroRunner(Macros, Shell, () => DateTime.Now, Log), media, audio);
        cert = CertStore.LoadOrCreate(dir);
        StartLan();

        var settings = new SettingsApi(settingsSecret, Macros, Devices, () => cfg, ApplyConfig,
            claudeSettingsPath: Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".claude", "settings.json"),
            installPath: AgentPaths.InstallPath, installed: Installed, admin: Admin, cpuTempC: CpuTempC, audioOutputs: AudioOutputNames);
        var controlSecret = NewSecret();
        try
        {
            loopback = LoopbackServer.Start(LoopbackPort, NewSecret(), AgentPaths.HookSecretFile, tracker, r =>
            {
                settings.Map(r);
                Installer.MapQuit(r, controlSecret, () => QuitRequested?.Invoke());
            });
            File.WriteAllText(Installer.ControlSecretFile, controlSecret); // after the bind, like hook.secret
        }
        catch (Exception e)
        {
            LoopbackError = e is IOException ? $"Port {LoopbackPort} is busy" : "Settings unavailable: " + e.Message;
            Log($"{DateTime.Now:o} loopback: {e.Message}");
        }
    }

    static string NewSecret() => Convert.ToHexString(RandomNumberGenerator.GetBytes(32)).ToLowerInvariant();

    static bool IsAdmin()
    {
        using var id = WindowsIdentity.GetCurrent();
        return new WindowsPrincipal(id).IsInRole(WindowsBuiltInRole.Administrator);
    }

    // (Re)starts everything that captured the config or the certificate: LAN server, mDNS, snapshot (usage path).
    void StartLan()
    {
        lock (gate)
        {
            lan?.Stop();
            lan = null;
            mdns?.Dispose();
            mdns = null;
            snapshot?.Dispose();
            snapshot = new AgentSnapshot(stats, media, audio, tracker, new UsageReader(cfg.UsagePath, () => DateTime.UtcNow), Macros);
            try
            {
                lan = LanServer.Start(cfg, cert, Window, Devices, snapshot, actions, media);
                LanError = null;
            }
            catch (Exception e)
            {
                LanError = e is IOException ? $"Port {cfg.Port} is busy" : "LAN server failed: " + e.Message;
                Log($"{DateTime.Now:o} LAN: {e.Message}");
                return;
            }
            try { mdns = MdnsAdvertiser.Start(cfg); }
            catch (Exception e) { Log($"{DateTime.Now:o} mDNS: {e.Message}"); } // tablets can still add the PC by address
        }
    }

    void ApplyConfig(AgentConfig c)
    {
        lock (gate)
        {
            c.Save(dir);
            cfg = c;
            StartLan();
        }
    }

    /// <summary>Opens the pairing window for the certificate the LAN server serves right now.</summary>
    public string OpenPairing()
    {
        lock (gate) return Window.Open(cert.RawData);
    }

    /// <summary>New certificate, every paired device forgotten.</summary>
    public void ResetPairing()
    {
        lock (gate)
        {
            Window.Close();
            lan?.Stop();
            lan = null;
            cert.Dispose();
            CertStore.Reset(dir);
            Devices.Clear();
            cert = CertStore.LoadOrCreate(dir);
            StartLan();
        }
        Log($"{DateTime.Now:o} pairing reset");
    }

    // One reading through the shared sampler (LHM is not used from two threads at once).
    double? CpuTempC()
    {
        stats.Touch();
        stats.Tick();
        return stats.Json()["cpu"]?["tempC"]?.GetValue<double>();
    }

    static IReadOnlyList<string> AudioOutputNames() =>
        Windows.Devices.Enumeration.DeviceInformation.FindAllAsync(Windows.Media.Devices.MediaDevice.GetAudioRenderSelector())
            .AsTask().GetAwaiter().GetResult().Select(d => d.Name).ToList();

    public string Status
    {
        get
        {
            var s = $"{Devices.List().Count} paired · {(Admin ? "Admin" : "Not admin")} · {(Installed ? "Installed" : "Not installed")}";
            foreach (var e in new[] { LanError, LoopbackError }) if (e != null) s += " · " + e;
            return s;
        }
    }

    /// <summary>Appends to agent.log in the data folder; one old file kept (agent.log.1).</summary>
    public static void Log(string line)
    {
        try
        {
            lock (logGate)
            {
                var file = Path.Combine(AgentPaths.DataDir, "agent.log");
                if (File.Exists(file) && new FileInfo(file).Length > 1 << 20) File.Move(file, file + ".1", true);
                File.AppendAllText(file, line + Environment.NewLine);
            }
        }
        catch (Exception) { } // logging never takes the agent down
    }

    public void Dispose()
    {
        loopback?.Stop();
        lock (gate)
        {
            lan?.Stop();
            mdns?.Dispose();
            snapshot?.Dispose();
        }
        lhm.Dispose();
        cert.Dispose();
    }
}
