namespace ZobAgent.Tests;

public class UsageSourcesTests : IDisposable
{
    static readonly string Sample = File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "samples", "probe-stream.jsonl"));
    readonly string dir = Directory.CreateTempSubdirectory("zob-sources-").FullName;
    DateTime now = new(2026, 11, 30, 12, 0, 0, DateTimeKind.Utc);
    static readonly string FableSample = UsageProbeTests.FableLine + "\n";
    readonly UsageProbe probe;
    bool fableAnswers; // off: every probe answers like Haiku, so the first (Fable) probe keeps the plain sample

    public UsageSourcesTests() => probe = new UsageProbe(() => now, (args, _) => Task.FromResult(fableAnswers && args.Contains(UsageProbe.Fable) ? FableSample : Sample), _ => { });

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
        Assert.Equal(["five_hour", "seven_day"], u["windows"]!.AsArray().Select(x => (string?)x!["key"])); // built from the hud limits
    }

    [Fact]
    public void FableKeptFromAnEarlierProbe()
    {
        fableAnswers = true;
        var start = now;
        for (var i = 0; i < 2; i++, now = now.AddMinutes(30)) probe.MaybeRun(true, now); // Fable, then Haiku
        var fableAt = start;
        now = start.AddMinutes(40);
        var u = Make().Usage()!;
        Assert.Equal("probe", (string?)u["source"]);
        Assert.Equal(3, (int)u["fiveHour"]!["percent"]!); // the Haiku reading, old fields unchanged
        Assert.Equal(17, (int)u["sevenDay"]!["percent"]!);
        var w = u["windows"]!.AsArray();
        Assert.Equal(["five_hour", "seven_day", "seven_day_overage_included"], w.Select(x => (string?)x!["key"]));
        Assert.Equal(5, (int)w[2]!["percent"]!);
        Assert.Equal(fableAt.ToString("o"), (string?)w[2]!["updatedAt"]);
        Assert.False((bool)w[2]!["stale"]!);
        Assert.Null(w[0]!["updatedAt"]);

        now = fableAt.AddHours(4).AddSeconds(-1);
        Assert.False((bool)Make().Usage()!["windows"]![2]!["stale"]!);
        now = fableAt.AddHours(4);
        Assert.True((bool)Make().Usage()!["windows"]![2]!["stale"]!);
        now = fableAt.AddHours(24).AddSeconds(1);
        Assert.Equal(2, Make().Usage()!["windows"]!.AsArray().Count);
    }

    [Fact]
    public void FreshHudKeepsTheFableWindow()
    {
        fableAnswers = true;
        probe.MaybeRun(true, now); // Fable reading at 12:00
        WriteHud(now.AddMinutes(10));
        now = now.AddMinutes(11);
        var u = Make().Usage()!;
        Assert.Equal("hud", (string?)u["source"]);
        var w = u["windows"]!.AsArray();
        Assert.Equal(["five_hour", "seven_day", "seven_day_overage_included"], w.Select(x => (string?)x!["key"]));
        Assert.Equal(42, (int)w[0]!["percent"]!);
        Assert.Equal(5, (int)w[2]!["percent"]!);
    }

    [Fact]
    public void KeptFableWindowAfterItsResetIsStale()
    {
        var line = UsageProbeTests.FableLine.Replace("1796446800", "1796043600");
        var p = new UsageProbe(() => now, (_, _) => Task.FromResult(line + "\n"), _ => { });
        p.MaybeRun(true, now);
        now = now.AddMinutes(61); // the Fable window reset at 13:00; the reading is only 61 min old
        WriteHud(now);
        var u = new UsageSources(p, true, new UsageReader(Hud, () => now), new TokenCounter(Projects, () => now), () => now).Usage()!;
        Assert.True((bool)u["windows"]![2]!["stale"]!);
    }

    [Fact]
    public void FableReadingCarriesItsOwnWindow()
    {
        fableAnswers = true;
        probe.MaybeRun(true, now); // the first probe is Fable
        var w = Make().Usage()!["windows"]!.AsArray();
        Assert.Equal(3, w.Count);
        Assert.Equal(5, (int)w[2]!["percent"]!);
        Assert.Null(w[2]!["stale"]);
    }

    [Fact]
    public void StaleProbeFallsBackToTokens()
    {
        WriteTokens();
        probe.MaybeRun(true, now);
        now = now.AddMinutes(31);
        var s = Make();
        Assert.Equal("probe", (string?)s.Usage()!["source"]); // the first count runs in the background: stale probe meanwhile
        var until = DateTime.UtcNow.AddSeconds(5);
        while ((string?)s.Usage()!["source"] != "tokens" && DateTime.UtcNow < until) Thread.Sleep(10);
        var u = s.Usage()!;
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

    class SlowCounter(string dir, Func<DateTime> now) : TokenCounter(dir, now)
    {
        public readonly ManualResetEventSlim Release = new();
        public override (long fiveHour, long sevenDay)? Totals() { Release.Wait(TimeSpan.FromSeconds(10)); return (1, 2); }
    }

    [Fact]
    public void UsageNeverWaitsForTheTokenCount()
    {
        var slow = new SlowCounter(Projects, () => now);
        var s = new UsageSources(probe, true, new UsageReader(Hud, () => now), slow, () => now);
        var watch = System.Diagnostics.Stopwatch.StartNew();
        Assert.Null(s.Usage()); // the count is still running
        Assert.Null(s.Usage());
        Assert.True(watch.ElapsedMilliseconds < 1000, $"{watch.ElapsedMilliseconds} ms");
        slow.Release.Set();
        var until = DateTime.UtcNow.AddSeconds(5);
        while (s.Usage() == null && DateTime.UtcNow < until) Thread.Sleep(10);
        Assert.Equal(2, (long)s.Usage()!["sevenDay"]!["tokens"]!);
    }

    [Fact]
    public void FreshProbeBeatsNewerStaleHud()
    {
        probe.MaybeRun(true, now);
        WriteHud(now.AddMinutes(5));
        now = now.AddMinutes(20); // probe 20 min old (fresh), hud 15 min old (stale)
        var u = Make().Usage()!;
        Assert.Equal("probe", (string?)u["source"]);
        Assert.False((bool)u["stale"]!);
    }

    [Fact]
    public void NothingIsNull() => Assert.Null(Make().Usage());
}
