using ZobAgent;

namespace ZobAgent.Tests;

public class InstallerTests
{
    [Fact]
    public void InstallCommandsUsePrivateProfileAndInstallPath()
    {
        const string exe = @"C:\Users\Some One\AppData\Local\Programs\zob-sidepanel-agent\zob-agent.exe";
        var sys = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "System32");
        var c = Installer.Commands(exe, 8771);
        Assert.Equal(2, c.Count);

        Assert.Equal(Path.Combine(sys, "netsh.exe"), c[0].File);
        Assert.Equal($"advfirewall firewall add rule name=\"zob-sidepanel agent\" dir=in action=allow protocol=TCP localport=8771 profile=private program=\"{exe}\"", c[0].Args);

        Assert.Equal(Path.Combine(sys, "schtasks.exe"), c[1].File);
        Assert.Equal($"/Create /TN \"zob-sidepanel agent\" /TR \"\\\"{exe}\\\"\" /SC ONLOGON /RL HIGHEST /F", c[1].Args);
    }
}
