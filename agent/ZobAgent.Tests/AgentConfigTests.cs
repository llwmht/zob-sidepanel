using ZobAgent;

namespace ZobAgent.Tests;

public class AgentConfigTests
{
    static string TempDir() => Path.Combine(Path.GetTempPath(), "zob-test-" + Guid.NewGuid().ToString("N"));

    [Fact]
    public void LoadOrCreateWritesDefaults()
    {
        var dir = TempDir();
        var c = AgentConfig.LoadOrCreate(dir);
        Assert.True(File.Exists(Path.Combine(dir, "config.json")));
        Assert.Equal(8771, c.Port);
        Assert.Equal(32, c.AgentId.Length);
        Assert.Equal(Environment.MachineName, c.PcName);
        Assert.EndsWith(Path.Combine(".claude", "zob-usage.json"), c.UsagePath);
    }

    [Fact]
    public void LoadKeepsSavedValues()
    {
        var dir = TempDir();
        var first = AgentConfig.LoadOrCreate(dir);
        (first with { PcName = "Desk", Port = 9000 }).Save(dir);
        var c = AgentConfig.LoadOrCreate(dir);
        Assert.Equal("Desk", c.PcName);
        Assert.Equal(9000, c.Port);
        Assert.Equal(first.AgentId, c.AgentId);
    }

    [Fact]
    public void AFailedSaveKeepsTheOldFile()
    {
        var dir = TempDir();
        var first = AgentConfig.LoadOrCreate(dir);
        Assert.Equal(["config.json"], Directory.GetFileSystemEntries(dir).Select(Path.GetFileName));
        Directory.CreateDirectory(Path.Combine(dir, "config.json.tmp")); // the new file cannot be written
        Assert.ThrowsAny<Exception>(() => (first with { PcName = "Desk" }).Save(dir));
        Assert.Equal(first, AgentConfig.LoadOrCreate(dir));
    }

    [Fact]
    public void OldConfigWithoutUsageProbeLoadsWithProbeOn()
    {
        var dir = TempDir();
        Directory.CreateDirectory(dir);
        File.WriteAllText(Path.Combine(dir, "config.json"),
            $$"""{"AgentId":"{{new string('a', 32)}}","PcName":"Desk","Port":8771,"UsagePath":"C:\\u.json"}""");
        var c = AgentConfig.LoadOrCreate(dir);
        Assert.True(c.UsageProbe);
        Assert.False((c with { UsageProbe = false }).UsageProbe);
    }

    [Fact]
    public void CorruptFileIsReplacedAndBackedUp()
    {
        var dir = TempDir();
        Directory.CreateDirectory(dir);
        File.WriteAllText(Path.Combine(dir, "config.json"), "{garbage");
        var c = AgentConfig.LoadOrCreate(dir);
        Assert.Equal(8771, c.Port);
        Assert.Equal("{garbage", File.ReadAllText(Path.Combine(dir, "config.json.bad")));
        Assert.Equal(c, AgentConfig.LoadOrCreate(dir));
    }
}
