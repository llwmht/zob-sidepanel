namespace ZobAgent.Tests;

public class UsageReaderTests
{
    static readonly string Sample = Path.Combine(AppContext.BaseDirectory, "samples", "claude-hud-usage.json");
    static readonly DateTime Updated = new(2026, 11, 29, 10, 0, 0, DateTimeKind.Utc);

    [Fact]
    public void UsageParsesClaudeHudSample()
    {
        var u = new UsageReader(Sample, () => Updated.AddMinutes(1)).Usage()!;
        Assert.Equal(42, (int)u["fiveHour"]!["percent"]!);
        Assert.Equal("2026-11-29T13:30:00.0000000Z", (string?)u["fiveHour"]!["resetsAt"]);
        Assert.Equal(18, (int)u["sevenDay"]!["percent"]!);
        Assert.Equal("2026-11-29T10:00:00.0000000Z", (string?)u["updatedAt"]);
        Assert.False((bool)u["stale"]!);
    }

    [Fact]
    public void UsageStaleAfterTenMinutes()
    {
        Assert.False((bool)new UsageReader(Sample, () => Updated.AddMinutes(10)).Usage()!["stale"]!);
        Assert.True((bool)new UsageReader(Sample, () => Updated.AddMinutes(10).AddSeconds(1)).Usage()!["stale"]!);
    }

    [Fact]
    public void UsageAcceptsEpochResetsAndMissingUpdatedAt()
    {
        var p = Path.GetTempFileName();
        File.WriteAllText(p, """{"five_hour":{"used_percentage":5,"resets_at":1795958400},"seven_day":{"used_percentage":null}}""");
        var u = new UsageReader(p, () => DateTime.UtcNow).Usage()!;
        Assert.Equal(DateTimeOffset.FromUnixTimeSeconds(1795958400).UtcDateTime.ToString("o"), (string?)u["fiveHour"]!["resetsAt"]);
        Assert.Null(u["sevenDay"]);
        Assert.False((bool)u["stale"]!);
        File.Delete(p);
    }

    [Theory]
    [InlineData("1.76e15")] // microseconds
    [InlineData("9e11")] // too large as seconds
    [InlineData("1e300")]
    public void UsageIgnoresADateOutOfRange(string date)
    {
        var p = Path.GetTempFileName();
        File.WriteAllText(p, """{"updated_at":DATE,"five_hour":{"used_percentage":5,"resets_at":DATE}}""".Replace("DATE", date));
        var u = new UsageReader(p, () => DateTime.UtcNow).Usage()!;
        Assert.Equal(5, (int)u["fiveHour"]!["percent"]!);
        Assert.Null(u["fiveHour"]!["resetsAt"]);
        Assert.False((bool)u["stale"]!); // the file's own time instead
        File.Delete(p);
    }

    [Fact]
    public void UsageMissingFileIsNull() =>
        Assert.Null(new UsageReader(Path.Combine(Path.GetTempPath(), "nope-" + Guid.NewGuid() + ".json"), () => Updated).Usage());

    [Theory]
    [InlineData("not json {")]
    [InlineData("[1,2]")]
    [InlineData("{}")]
    [InlineData("""{"five_hour":{"used_percentage":"lots"}}""")]
    public void UsageGarbageIsNull(string content)
    {
        var p = Path.GetTempFileName();
        File.WriteAllText(p, content);
        Assert.Null(new UsageReader(p, () => Updated).Usage());
        File.Delete(p);
    }
}
