using System.ComponentModel;
using System.Diagnostics;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Text;
using System.Xml.Linq;
using System.Windows.Forms;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;

namespace ZobAgent;

/// <summary>`zob-agent.exe --install` (elevated): quit the running copy, copy this exe to the install path,
/// firewall rules (private networks) and logon task, start the installed copy. Also the quit endpoint it calls.</summary>
public static class Installer
{
    public const string RuleName = "zob-sidepanel agent";
    const string QuitUrl = "http://127.0.0.1:8772/control/quit";

    static string System32 => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "System32");
    static string Netsh => Path.Combine(System32, "netsh.exe");
    static string Schtasks => Path.Combine(System32, "schtasks.exe");

    public static string ControlSecretFile => Path.Combine(AgentPaths.DataDir, "control.secret");

    public static string MutexName
    {
        get
        {
            using var id = WindowsIdentity.GetCurrent();
            return @"Global\zob-sidepanel-agent-" + id.User!.Value;
        }
    }

    public static bool RunningFromInstallPath =>
        string.Equals(Path.GetFullPath(Environment.ProcessPath!), AgentPaths.InstallPath, StringComparison.OrdinalIgnoreCase);

    public static IReadOnlyList<(string File, string Args)> Commands(string exePath, int port, string taskXmlFile) =>
        [.. FirewallRules(exePath, port), CreateTaskCommand(taskXmlFile)];

    /// <summary>The LAN port, and UDP 5353 for the in-process mDNS responder; both named <see cref="RuleName"/>.</summary>
    public static IReadOnlyList<(string File, string Args)> FirewallRules(string exePath, int port) =>
    [
        (Netsh, $"advfirewall firewall add rule name=\"{RuleName}\" dir=in action=allow protocol=TCP localport={port} profile=private program=\"{exePath}\""),
        (Netsh, $"advfirewall firewall add rule name=\"{RuleName}\" dir=in action=allow protocol=UDP localport=5353 profile=private program=\"{exePath}\""),
    ];

    /// <summary>Deletes every rule named <see cref="RuleName"/> (both of <see cref="FirewallRules"/>).</summary>
    public static (string File, string Args) DeleteRulesCommand => (Netsh, $"advfirewall firewall delete rule name=\"{RuleName}\"");

    public static (string File, string Args) CreateTaskCommand(string taskXmlFile) => (Schtasks, $"/Create /TN \"{RuleName}\" /XML \"{taskXmlFile}\" /F");

    static readonly XNamespace Ns = "http://schemas.microsoft.com/windows/2004/02/mit/task";

    /// <summary>Logon task for one user, highest privileges, never stopped for battery or run time
    /// (schtasks /SC ONLOGON would keep "AC power only" and the 72-hour limit).</summary>
    public static string TaskXml(string exePath, string userId)
    {
        XElement E(string name, params object[] content) => new(Ns + name, content);
        var task = E("Task", new XAttribute("version", "1.2"),
            E("Triggers", E("LogonTrigger", E("Enabled", "true"), E("UserId", userId))),
            E("Principals", E("Principal", new XAttribute("id", "Author"),
                E("UserId", userId), E("LogonType", "InteractiveToken"), E("RunLevel", "HighestAvailable"))),
            E("Settings",
                E("MultipleInstancesPolicy", "IgnoreNew"),
                E("DisallowStartIfOnBatteries", "false"),
                E("StopIfGoingOnBatteries", "false"),
                E("ExecutionTimeLimit", "PT0S"),
                E("Enabled", "true")),
            E("Actions", new XAttribute("Context", "Author"), E("Exec", E("Command", exePath))));
        return new XDeclaration("1.0", "UTF-16", null) + Environment.NewLine + task;
    }

    /// <summary>A fresh name in the install folder, which only administrators can write: unelevated code
    /// cannot swap the file between our write and schtasks reading it.</summary>
    public static string NewTaskXmlPath() => Path.Combine(Path.GetDirectoryName(AgentPaths.InstallPath)!,
        "task-" + Convert.ToHexString(RandomNumberGenerator.GetBytes(16)).ToLowerInvariant() + ".xml");

    // Elevated only. Writes the task XML (UTF-16, as schtasks expects) to a new file, creates the task, deletes the file.
    static int CreateTask(string exePath)
    {
        using var id = WindowsIdentity.GetCurrent();
        var file = NewTaskXmlPath();
        Directory.CreateDirectory(Path.GetDirectoryName(file)!);
        using (var f = new FileStream(file, FileMode.CreateNew, FileAccess.Write)) // never reuse an existing file
        using (var w = new StreamWriter(f, Encoding.Unicode))
            w.Write(TaskXml(exePath, id.Name));
        try
        {
            var (exe, args) = CreateTaskCommand(file);
            return RunHidden(exe, args);
        }
        finally { File.Delete(file); }
    }

    /// <summary>`zob-agent.exe --enable-startup`, run elevated from the tray's "Start with Windows".</summary>
    public static int EnableStartup()
    {
        try { return CreateTask(AgentPaths.InstallPath); }
        catch (Exception) { return 1; }
    }

    public static (string File, string Args) DeleteTaskCommand => (Schtasks, $"/Delete /TN \"{RuleName}\" /F");

    public static bool TaskExists() => RunHidden(Schtasks, $"/Query /TN \"{RuleName}\"") == 0;

    /// <summary>Starts a command elevated (UAC prompt) and waits; false when it failed or the prompt was declined.</summary>
    public static bool RunElevated(string file, string args)
    {
        try
        {
            using var p = Process.Start(new ProcessStartInfo(file, args) { UseShellExecute = true, Verb = "runas", WindowStyle = ProcessWindowStyle.Hidden });
            if (p == null) return false;
            p.WaitForExit();
            return p.ExitCode == 0;
        }
        catch (Win32Exception) { return false; } // UAC declined
    }

    /// <summary>Relaunches this exe with --install through UAC; false when declined.</summary>
    public static bool StartInstall()
    {
        try
        {
            Process.Start(new ProcessStartInfo(Environment.ProcessPath!, "--install") { UseShellExecute = true, Verb = "runas" })?.Dispose();
            return true;
        }
        catch (Win32Exception) { return false; }
    }

    static int RunHidden(string file, string args)
    {
        using var p = Process.Start(new ProcessStartInfo(file, args) { UseShellExecute = false, CreateNoWindow = true })!;
        p.WaitForExit();
        return p.ExitCode;
    }

    /// <summary>POST /control/quit on the loopback listener; the running copy answers then exits.</summary>
    public static void MapQuit(IEndpointRouteBuilder r, string secret, Action quit)
    {
        var expected = Encoding.UTF8.GetBytes(secret);
        r.MapPost("/control/quit", (HttpContext c) =>
        {
            var given = Encoding.UTF8.GetBytes(c.Request.Headers[HookCommand.SecretHeader].ToString());
            if (!CryptographicOperations.FixedTimeEquals(given, expected)) return Results.StatusCode(403);
            quit(); // must only post the shutdown: stopping this server inside its own request would hang
            return Results.NoContent();
        });
    }

    static void AskRunningCopyToQuit()
    {
        try
        {
            var secret = File.ReadAllText(ControlSecretFile);
            using var http = new HttpClient { Timeout = TimeSpan.FromSeconds(2) };
            var m = new HttpRequestMessage(HttpMethod.Post, QuitUrl);
            m.Headers.Add(HookCommand.SecretHeader, secret);
            http.Send(m).Dispose();
        }
        catch (Exception) { } // nothing running, or an older copy without the endpoint
    }

    // True when no other copy holds the single-instance mutex (within the timeout).
    static bool WaitForOtherCopyToExit(TimeSpan timeout)
    {
        try
        {
            using var m = new Mutex(false, MutexName);
            bool got;
            try { got = m.WaitOne(timeout); }
            catch (AbandonedMutexException) { got = true; }
            if (got) m.ReleaseMutex();
            return got;
        }
        catch (UnauthorizedAccessException) { return false; } // held by a copy we cannot open
    }

    static void CopyWithRetry(string from, string to)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(to)!);
        for (var i = 0; ; i++)
        {
            try { File.Copy(from, to, true); return; }
            catch (IOException) when (i < 25) { Thread.Sleep(200); } // the old exe stays locked a moment after its mutex is released
        }
    }

    public static int Run()
    {
        try
        {
            AskRunningCopyToQuit();
            if (!WaitForOtherCopyToExit(TimeSpan.FromSeconds(5)))
                throw new InvalidOperationException("The running agent did not quit. Quit it from the tray, then install again.");
            var target = AgentPaths.InstallPath;
            if (!RunningFromInstallPath) CopyWithRetry(Environment.ProcessPath!, target);
            var port = AgentConfig.LoadOrCreate(AgentPaths.DataDir).Port;
            RunHidden(DeleteRulesCommand.File, DeleteRulesCommand.Args); // an update would add duplicate rules otherwise
            foreach (var (netsh, ruleArgs) in FirewallRules(target, port))
                if (RunHidden(netsh, ruleArgs) is var code and not 0) throw new InvalidOperationException($"netsh failed (exit code {code}).");
            if (CreateTask(target) is var taskCode and not 0) throw new InvalidOperationException($"schtasks failed (exit code {taskCode}).");
            Process.Start(new ProcessStartInfo(target) { UseShellExecute = false, WorkingDirectory = Path.GetDirectoryName(target)! })?.Dispose();
            return 0;
        }
        catch (Exception e)
        {
            MessageBox.Show("Install failed: " + e.Message, "zob-sidepanel agent", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }
}
