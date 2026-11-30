namespace ZobAgent.Tests;

public class UsageProbeTests
{
    static readonly string Sample = File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "samples", "probe-stream.jsonl"));
    static string Iso(long epoch) => DateTimeOffset.FromUnixTimeSeconds(epoch).UtcDateTime.ToString("o");

    DateTime now = new(2026, 11, 30, 12, 0, 0, DateTimeKind.Utc);
    int runs;
    readonly List<string> logged = [];

    UsageProbe Make(Func<CancellationToken, Task<string>>? run = null) =>
        new(() => now, run ?? (_ => { runs++; return Task.FromResult(Sample); }), logged.Add);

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
        var p = Make(_ => { runs++; return pending.Task; });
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
        var p = Make(_ => { runs++; return fail ? throw new InvalidOperationException("claude not found") : Task.FromResult(Sample); });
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
