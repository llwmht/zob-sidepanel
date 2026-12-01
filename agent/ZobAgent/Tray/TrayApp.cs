using System.Drawing;
using System.Windows.Forms;

namespace ZobAgent;

/// <summary>The tray icon and its menu: status line, Pair a device…, Settings…, Start with Windows, Install, Reset pairing…, Quit.</summary>
sealed class TrayApp : ApplicationContext
{
    const string Title = "zob-sidepanel agent";
    readonly Agent agent;
    readonly NotifyIcon icon;
    readonly ContextMenuStrip menu = new(); // creating a control installs the WinForms SynchronizationContext
    readonly ToolStripMenuItem status = new() { Enabled = false };
    readonly ToolStripMenuItem startWithWindows = new("Start with Windows");
    readonly SynchronizationContext ui;
    PairWindow? pairing;

    /// <summary>The Z logo, at the size Windows wants for tray and title-bar icons.</summary>
    internal static readonly Icon Logo = new(typeof(TrayApp).Assembly.GetManifestResourceStream("zob-agent.ico")!, SystemInformation.SmallIconSize);

    public TrayApp(Agent agent)
    {
        this.agent = agent;
        ui = SynchronizationContext.Current!;
        var settings = new ToolStripMenuItem("Settings…", null, (_, _) => OpenSettings()) { Enabled = agent.LoopbackError == null };
        var install = new ToolStripMenuItem("Install", null, (_, _) => Installer.StartInstall()) { Visible = !agent.Installed };
        startWithWindows.Click += (_, _) => ToggleStartWithWindows();
        menu.Items.AddRange([
            status, new ToolStripSeparator(),
            new ToolStripMenuItem("Pair a device…", null, (_, _) => Pair()),
            settings, startWithWindows, install,
            new ToolStripMenuItem("Reset pairing…", null, (_, _) => ResetPairing()),
            new ToolStripSeparator(),
            new ToolStripMenuItem("Quit", null, (_, _) => ExitThread()),
        ]);
        menu.Opening += (_, _) => Refresh();

        icon = new NotifyIcon { Icon = Logo, ContextMenuStrip = menu, Visible = true };
        icon.DoubleClick += (_, _) => OpenSettings();
        Refresh();
        agent.QuitRequested = () => ui.Post(_ => ExitThread(), null);

        var problems = new[] { agent.LanError, agent.LoopbackError }.Where(e => e != null).ToList();
        if (problems.Count > 0) icon.ShowBalloonTip(10000, Title, string.Join("\n", problems), ToolTipIcon.Warning);
        else if (!agent.Installed)
            icon.ShowBalloonTip(10000, Title, "Not installed: the firewall may block tablets. Choose Install in the tray menu.", ToolTipIcon.Info);
    }

    void Refresh()
    {
        var s = agent.Status;
        status.Text = s;
        icon.Text = s.Length <= 63 ? s : s[..62] + "…";
        var task = Installer.TaskExists();
        startWithWindows.Checked = task;
        startWithWindows.Enabled = task || agent.Installed; // the task always points at the installed copy
    }

    void OpenSettings()
    {
        try { agent.Shell.Url(agent.SettingsUrl); } // through Explorer: an elevated agent must not start an elevated browser
        catch (Exception e) { icon.ShowBalloonTip(5000, Title, "Could not open the browser: " + e.Message, ToolTipIcon.Error); }
    }

    void ToggleStartWithWindows()
    {
        // On: the installed (administrator-only) copy writes the task XML itself, elevated.
        var (file, args) = startWithWindows.Checked ? Installer.DeleteTaskCommand : (AgentPaths.InstallPath, "--enable-startup");
        if (!Installer.RunElevated(file, args)) icon.ShowBalloonTip(5000, Title, "Start with Windows was not changed.", ToolTipIcon.Warning);
        Refresh();
    }

    void Pair()
    {
        if (pairing is { IsDisposed: false }) { pairing.Activate(); return; }
        var before = agent.Devices.List().Count;
        var w = pairing = new PairWindow(agent.OpenPairing(), () => agent.Window.Nonce != null);
        w.FormClosed += (_, _) =>
        {
            agent.Window.Close();
            var now = agent.Devices.List();
            if (now.Count > before) icon.ShowBalloonTip(5000, Title, "Paired: " + now[^1].Name, ToolTipIcon.Info);
        };
        w.Show();
        w.Activate();
    }

    void ResetPairing()
    {
        if (MessageBox.Show("Make a new certificate and forget every paired device? Each tablet will have to pair again.",
                Title, MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
        pairing?.Close();
        agent.ResetPairing();
        Refresh();
    }

    protected override void ExitThreadCore()
    {
        agent.QuitRequested = null;
        pairing?.Close();
        icon.Visible = false;
        base.ExitThreadCore();
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing) { icon.Dispose(); menu.Dispose(); }
        base.Dispose(disposing);
    }
}
