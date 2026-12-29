namespace ZobAgent.Tests;

public class UsageProbeTests
{
    static readonly string Sample = File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "samples", "probe-stream.jsonl"));
    static string Iso(long epoch) => DateTimeOffset.FromUnixTimeSeconds(epoch).UtcDateTime.ToString("o");

    DateTime now = new(2026, 11, 30, 12, 0, 0, DateTimeKind.Utc);
    int runs;
    readonly List<string> logged = [];

    UsageProbe Make(Func<string, CancellationToken, Task<string>>? run = null) =>
        new(() => now, run ?? ((_, _) => { runs++; return Task.FromResult(Sample); }), logged.Add);

    internal const string FableLine = """{"type":"rate_limit_event","rate_limit_info":{"unifiedWindows":{"five_hour":{"utilization":0.58,"resetsAt":1796141400,"status":"allowed"},"seven_day":{"utilization":0.38,"resetsAt":1796446800,"status":"allowed"},"seven_day_overage_included":{"utilization":0.05,"resetsAt":1796446800,"status":"allowed"}}}}""";

    [Fact]
    public void ParsesEveryWindowInOrder()
    {
        var u = UsageProbe.Parse("{\"type\":\"system\"}\n" + FableLine + "\n")!;
        var w = u["windows"]!.AsArray();
        Assert.Equal(["five_hour", "seven_day", "seven_day_overage_included"], w.Select(x => (string?)x!["key"]));
        Assert.Equal([58, 38, 5], w.Select(x => (int)x!["percent"]!));
        Assert.Equal(Iso(1796446800), (string?)w[2]!["resetsAt"]);
        Assert.Equal(58, (int)u["fiveHour"]!["percent"]!); // old fields unchanged
        Assert.Equal(38, (int)u["sevenDay"]!["percent"]!);
        Assert.Equal(2, UsageProbe.Parse(Sample)!["windows"]!.AsArray().Count);
    }

    List<string> Models(bool fableAnswers, int attempts, int failAt = -1)
    {
        var models = new List<string>();
        var p = Make((args, _) =>
        {
            models.Add(args.Contains("--model " + UsageProbe.Fable + " ") ? "fable" : args.Contains("--model haiku ") ? "haiku" : args);
            return models.Count == failAt ? throw new InvalidOperationException("boom") : Task.FromResult(fableAnswers && models[^1] == "fable" ? FableLine + "\n" : Sample);
        });
        for (var i = 0; i < attempts; i++, now = now.AddMinutes(30)) p.MaybeRun(true, now);
        return models;
    }

    [Fact]
    public void FableWhenMissingOrTwoHoursOld() =>
        Assert.Equal(["fable", "haiku", "haiku", "haiku", "fable"], Models(true, 5));

    [Fact]
    public void FableWaitsTwoHoursAfterAMissToo()
    {
        Assert.Equal(["fable", "haiku", "haiku", "haiku", "fable"], Models(false, 5)); // answers without a Fable window
        Assert.Equal(["fable", "haiku", "haiku", "haiku", "fable"], Models(false, 5, failAt: 1));
    }

    [Fact]
    public void FailuresInARowSpaceTheProbes()
    {
        var fail = true;
        var at = new List<double>();
        var start = now;
        var p = Make((_, _) => { at.Add((now - start).TotalHours); return Task.FromResult(fail ? "" : Sample); });
        for (; now < start.AddHours(12); now = now.AddMinutes(30)) p.MaybeRun(true, now);
        Assert.Equal([0, 0.5, 1, 2, 4, 8], at);
        fail = false;
        p.MaybeRun(true, now); // 12 h: works again
        now = now.AddMinutes(30);
        p.MaybeRun(true, now);
        Assert.Equal([12, 12.5], at.Skip(6));
    }

    [Fact]
    public void ParsesRateLimitEvent()
    {
        var u = UsageProbe.Parse(Sample)!;
        Assert.Equal(3, (int)u["fiveHour"]!["percent"]!);
        Assert.Equal(17, (int)u["sevenDay"]!["percent"]!);
        Assert.Equal(Iso(1796026200), (string?)u["fiveHour"]!["resetsAt"]);
        Assert.Equal(Iso(1796446800), (string?)u["sevenDay"]!["resetsAt"]);
    }

    [Fact]
    public void NoRateLimitEventIsNull() =>
        Assert.Null(UsageProbe.Parse(string.Join('\n', Sample.Split('\n').Where(l => !l.Contains("rate_limit_event")))));

    [Fact]
    public void GarbageLinesSkipped()
    {
        var u = UsageProbe.Parse("garbage\n{\"type\":\n" + Sample.Split('\n')[3] + "\n[1,2]\n\"x\"\n")!;
        Assert.Equal(3, (int)u["fiveHour"]!["percent"]!);
    }

    [Fact]
    public void ProbeOnlyWhileWidgetShown()
    {
        var p = Make();
        p.MaybeRun(true, null);
        p.MaybeRun(true, now.AddMinutes(-2).AddSeconds(-1));
        Assert.Equal(0, runs);
        p.MaybeRun(true, now.AddMinutes(-2));
        Assert.Equal(1, runs);
        Assert.True((bool)p.LastResult!["ok"]!);
        Assert.Equal("5 h 3% · week 17%", (string?)p.LastResult!["text"]);
    }

    [Fact]
    public void ProbeAtMostEvery30Min()
    {
        var p = Make();
        p.MaybeRun(true, now);
        now = now.AddMinutes(29);
        p.MaybeRun(true, now);
        Assert.Equal(1, runs);
        now = now.AddMinutes(1);
        p.MaybeRun(true, now);
        Assert.Equal(2, runs);
    }

    [Fact]
    public void ProbeDisabledNeverRuns()
    {
        var p = Make();
        p.MaybeRun(false, now);
        Assert.Equal(0, runs);
        Assert.Null(p.LastResult);
    }

    [Fact]
    public void OneRunInFlight()
    {
        var pending = new TaskCompletionSource<string>();
        var p = Make((_, _) => { runs++; return pending.Task; });
        p.MaybeRun(true, now);
        now = now.AddMinutes(31);
        p.MaybeRun(true, now);
        Assert.Equal(1, runs);
        pending.SetResult(Sample);
        var until = DateTime.UtcNow.AddSeconds(5);
        while (p.LastResult == null && DateTime.UtcNow < until) Thread.Sleep(10);
        now = now.AddMinutes(31);
        p.MaybeRun(true, now);
        Assert.Equal(2, runs);
    }

    [Fact]
    public void FailureLoggedOnce()
    {
        var fail = true;
        var p = Make((_, _) => { runs++; return fail ? throw new InvalidOperationException("claude not found") : Task.FromResult(Sample); });
        p.MaybeRun(true, now);
        now = now.AddMinutes(30);
        p.MaybeRun(true, now);
        Assert.Equal(2, runs);
        Assert.Single(logged);
        Assert.Contains("claude not found", logged[0]);
        Assert.False((bool)p.LastResult!["ok"]!);
        Assert.Equal("claude not found", (string?)p.LastResult!["text"]);
        Assert.Null(p.LastSuccess);

        fail = false;
        now = now.AddMinutes(30);
        p.MaybeRun(true, now);
        Assert.Equal(now, p.LastSuccess!.Value.At);
        fail = true;
        now = now.AddMinutes(30);
        p.MaybeRun(true, now);
        Assert.Equal(2, logged.Count); // logged again after a success
    }
}
