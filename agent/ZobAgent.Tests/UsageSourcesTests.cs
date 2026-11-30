namespace ZobAgent.Tests;

public class UsageSourcesTests : IDisposable
{
    static readonly string Sample = File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "samples", "probe-stream.jsonl"));
    readonly string dir = Directory.CreateTempSubdirectory("zob-sources-").FullName;
    DateTime now = new(2026, 11, 30, 12, 0, 0, DateTimeKind.Utc);
    readonly UsageProbe probe;

    public UsageSourcesTests() => probe = new UsageProbe(() => now, _ => Task.FromResult(Sample), _ => { });

    public void Dispose()
    {
        try { Directory.Delete(dir, true); } catch (IOException) { }
    }

    string Hud => Path.Combine(dir, "zob-usage.json");
    string Projects => Path.Combine(dir, "projects");

    void WriteHud(DateTime updated) => File.WriteAllText(Hud,
        $$"""{"updated_at":"{{updated:o}}","five_hour":{"used_percentage":42},"seven_day":{"used_percentage":50""" + "}}");

    void WriteTokens()
    {
        var f = Path.Combine(Projects, "p", "s.jsonl");
        Directory.CreateDirectory(Path.GetDirectoryName(f)!);
        File.WriteAllText(f, $$"""{"type":"assistant","timestamp":"{{now:o}}","message":{"id":"m","usage":{"input_tokens":1200,"output_tokens":34""" + "}}}" + "\n");
        File.SetLastWriteTimeUtc(f, now);
    }

    UsageSources Make() => new(probe, true, new UsageReader(Hud, () => now), new TokenCounter(Projects, () => now), () => now);

    [Fact]
    public void FreshProbeBeatsTokens()
    {
        WriteTokens();
        probe.MaybeRun(true, now);
        now = now.AddMinutes(30);
        var s = Make();
        for (var i = 0; i < 2; i++) // the cached probe result is copied, not moved, into each answer
        {
            var u = s.Usage()!;
            Assert.Equal("probe", (string?)u["source"]);
            Assert.Equal(3, (int)u["fiveHour"]!["percent"]!);
            Assert.Equal(17, (int)u["sevenDay"]!["percent"]!);
            Assert.Equal(now.AddMinutes(-30).ToString("o"), (string?)u["updatedAt"]);
            Assert.False((bool)u["stale"]!);
        }
    }

    [Fact]
    public void NewerHudBeatsOlderProbe()
    {
        probe.MaybeRun(true, now);
        WriteHud(now.AddMinutes(5));
        now = now.AddMinutes(6);
        var u = Make().Usage()!;
        Assert.Equal("hud", (string?)u["source"]);
        Assert.Equal(42, (int)u["fiveHour"]!["percent"]!);
        Assert.False((bool)u["stale"]!);
    }

    [Fact]
    public void StaleProbeFallsBackToTokens()
    {
        WriteTokens();
        probe.MaybeRun(true, now);
        now = now.AddMinutes(31);
        var u = Make().Usage()!;
        Assert.Equal("tokens", (string?)u["source"]);
        Assert.Equal(1234, (long)u["fiveHour"]!["tokens"]!);
        Assert.Equal(1234, (long)u["sevenDay"]!["tokens"]!);
        Assert.Equal(now.ToString("o"), (string?)u["updatedAt"]);
        Assert.False((bool)u["stale"]!);
    }

    [Fact]
    public void StaleWithoutTokensIsNewerStalePercentage()
    {
        probe.MaybeRun(true, now);
        WriteHud(now.AddMinutes(-1));
        now = now.AddMinutes(31);
        var u = Make().Usage()!;
        Assert.Equal("probe", (string?)u["source"]);
        Assert.True((bool)u["stale"]!);
    }

    [Fact]
    public void NothingIsNull() => Assert.Null(Make().Usage());
}
