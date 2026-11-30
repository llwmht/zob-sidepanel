using System.Net;
using System.Xml.Linq;
using ZobAgent;

namespace ZobAgent.Tests;

public class InstallerTests
{
    const string Exe = @"C:\Program Files\zob-sidepanel-agent\zob-agent.exe";

    [Fact]
    public void InstallPathIsUnderProgramFiles() =>
        Assert.Equal(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "zob-sidepanel-agent", "zob-agent.exe"),
            AgentPaths.InstallPath);

    [Fact]
    public void TaskXmlPathIsFreshAndInTheInstallFolder()
    {
        var a = Installer.NewTaskXmlPath();
        var b = Installer.NewTaskXmlPath();
        Assert.NotEqual(a, b);
        var folder = Path.GetDirectoryName(AgentPaths.InstallPath);
        Assert.Equal(folder, Path.GetDirectoryName(a));
        Assert.Equal(folder, Path.GetDirectoryName(b));
    }

    [Fact]
    public void InstallCommandsUsePrivateProfileAndInstallPath()
    {
        var sys = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "System32");
        var c = Installer.Commands(Exe, 8771, @"C:\Temp\task.xml");
        Assert.Equal(3, c.Count);

        Assert.Equal(Path.Combine(sys, "netsh.exe"), c[0].File);
        Assert.Equal($"advfirewall firewall add rule name=\"zob-sidepanel agent\" dir=in action=allow protocol=TCP localport=8771 profile=private program=\"{Exe}\"", c[0].Args);
        // mDNS: the agent answers the tablets' queries itself, so its UDP 5353 needs a rule too.
        Assert.Equal(Path.Combine(sys, "netsh.exe"), c[1].File);
        Assert.Equal($"advfirewall firewall add rule name=\"zob-sidepanel agent\" dir=in action=allow protocol=UDP localport=5353 profile=private program=\"{Exe}\"", c[1].Args);
        Assert.Equal(c.Take(2), Installer.FirewallRules(Exe, 8771));
        // Both rules share the name, so the one delete run before them on every install removes both.
        Assert.Equal((Path.Combine(sys, "netsh.exe"), "advfirewall firewall delete rule name=\"zob-sidepanel agent\""), Installer.DeleteRulesCommand);

        Assert.Equal(Path.Combine(sys, "schtasks.exe"), c[2].File);
        Assert.Equal("/Create /TN \"zob-sidepanel agent\" /XML \"C:\\Temp\\task.xml\" /F", c[2].Args);
        Assert.Equal(c[2], Installer.CreateTaskCommand(@"C:\Temp\task.xml"));
    }

    [Fact]
    public void TaskXmlRunsOnBatteryWithoutTimeLimitAtLogonOfTheUser()
    {
        var x = XDocument.Parse(Installer.TaskXml(Exe, @"PC\Some One"));
        XNamespace ns = "http://schemas.microsoft.com/windows/2004/02/mit/task";
        string V(params string[] path) => path.Aggregate((XElement?)x.Root, (e, n) => e?.Element(ns + n))!.Value;

        Assert.Equal("false", V("Settings", "DisallowStartIfOnBatteries"));
        Assert.Equal("false", V("Settings", "StopIfGoingOnBatteries"));
        Assert.Equal("PT0S", V("Settings", "ExecutionTimeLimit"));
        Assert.Equal(@"PC\Some One", V("Triggers", "LogonTrigger", "UserId"));
        Assert.Equal(@"PC\Some One", V("Principals", "Principal", "UserId"));
        Assert.Equal("HighestAvailable", V("Principals", "Principal", "RunLevel"));
        Assert.Equal(Exe, V("Actions", "Exec", "Command"));
    }

    [Fact]
    public async Task QuitNeedsTheControlSecret()
    {
        var dir = Directory.CreateTempSubdirectory("zob-quit-").FullName;
        var quits = 0;
        var server = LoopbackServer.Start(0, "hook-secret", Path.Combine(dir, "hook.secret"), new SessionTracker(() => DateTime.UtcNow),
            a => Installer.MapQuit(a, "control-secret", () => Interlocked.Increment(ref quits)));
        try
        {
            using var http = new HttpClient { BaseAddress = new Uri($"http://127.0.0.1:{server.Port}") };
            async Task<HttpStatusCode> Quit(string? secret)
            {
                var m = new HttpRequestMessage(HttpMethod.Post, "/control/quit");
                if (secret != null) m.Headers.Add(HookCommand.SecretHeader, secret);
                return (await http.SendAsync(m)).StatusCode;
            }
            Assert.Equal(HttpStatusCode.Forbidden, await Quit(null));
            Assert.Equal(HttpStatusCode.Forbidden, await Quit("hook-secret"));
            Assert.Equal(0, quits);
            Assert.Equal(HttpStatusCode.NoContent, await Quit("control-secret"));
            Assert.Equal(1, quits);
        }
        finally
        {
            server.Stop();
            Directory.Delete(dir, true);
        }
    }
}
