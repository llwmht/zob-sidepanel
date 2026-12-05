using System.Text.Json.Nodes;
using ZobAgent;

namespace ZobAgent.Tests;

public class AgentActionsTests : IDisposable
{
    readonly string dir = Directory.CreateTempSubdirectory("zob-actions-").FullName;

    public void Dispose() => Directory.Delete(dir, true);

    // Never touch the real devices: the owner is using this PC.
    class FakeAudio : AudioControl
    {
        public int? Set;
        public bool Fail;
        protected override void ApplyVolume(int percent) => Set = percent;
        public override int Volume => Fail ? throw new InvalidOperationException("No audio output") : 40;
        public override bool? MicMuted => Fail ? throw new System.Runtime.InteropServices.COMException("boom") : true;
    }

    class FakeMedia : MediaSource
    {
        public bool Fail;
        public readonly List<string> Commands = [];
        public override JsonObject? Json() => Fail ? throw new InvalidOperationException("boom") : new JsonObject { ["title"] = "Song" };
        public override Task Command(string action) { Commands.Add(action); return Task.CompletedTask; }
    }

    class FakeStats : IStatsSource
    {
        public int Reads;
        public StatsReading Read() { Interlocked.Increment(ref Reads); return new(10, 50, 20, "GTX", 5, 40, 8, 16, false); }
    }

    (AgentActions actions, FakeAudio audio, FakeMedia media, MacroTests.FakeActions win) Make()
    {
        var store = new MacroStore(Path.Combine(dir, "macros.json"));
        store.Save([new Macro("l", "Lock", "lock", "lock")]);
        var audio = new FakeAudio(); var media = new FakeMedia(); var win = new MacroTests.FakeActions();
        return (new AgentActions(new MacroRunner(store, win, () => DateTime.UnixEpoch, _ => { }), media, audio), audio, media, win);
    }

    static JsonObject J(string json) => JsonNode.Parse(json)!.AsObject();

    [Fact]
    public void VolumeClamped()
    {
        var (a, audio, _, _) = Make();
        Assert.True(a.Handle(J("""{"type":"volume","percent":150}"""), "Tab").Ok);
        Assert.Equal(100, audio.Set);
        a.Handle(J("""{"type":"volume","percent":-3}"""), "Tab");
        Assert.Equal(0, audio.Set);
        Assert.Equal(new ActionResult(false, "Bad volume"), a.Handle(J("""{"type":"volume","percent":"50"}"""), "Tab"));
    }

    [Fact]
    public void UnknownActionTypeRefused()
    {
        var (a, _, media, win) = Make();
        Assert.Equal(new ActionResult(false, "Unknown action"), a.Handle(J("""{"type":"shell","cmd":"calc"}"""), "Tab"));
        Assert.Equal(new ActionResult(false, "Unknown action"), a.Handle(J("""{"type":5}"""), "Tab"));
        Assert.Equal(new ActionResult(false, "Unknown media action"), a.Handle(J("""{"type":"media","action":"stop"}"""), "Tab"));
        Assert.Empty(media.Commands);
        Assert.Empty(win.Calls);
    }

    [Fact]
    public void MacroAndMediaDispatched()
    {
        var (a, _, media, win) = Make();
        Assert.True(a.Handle(J("""{"type":"macro","id":"l"}"""), "Tab").Ok);
        Assert.True(a.Handle(J("""{"type":"media","action":"next"}"""), "Tab").Ok);
        Assert.Equal(["lock"], win.Calls);
        Assert.Equal(["next"], media.Commands);
    }

    UsageSources NoUsage() => new(new UsageProbe(() => DateTime.UtcNow, (_, _) => Task.FromResult(""), _ => { }), false,
        new UsageReader(Path.Combine(dir, "none.json"), () => DateTime.UtcNow), new TokenCounter(Path.Combine(dir, "no-projects"), () => DateTime.UtcNow),
        () => DateTime.UtcNow);

    [Fact]
    public void FailingPartBecomesNull()
    {
        var macros = Path.Combine(dir, "macros.json");
        new MacroStore(macros).Save([new Macro("l", "Lock", "lock", "lock")]);
        var stats = new StatsSampler(new FakeStats(), () => DateTime.UtcNow, true);
        var sessions = new SessionTracker(() => DateTime.UtcNow);
        var usage = NoUsage();
        using var snap = new AgentSnapshot(stats, new FakeMedia { Fail = true }, new FakeAudio { Fail = true }, sessions, usage, new MacroStore(macros));
        JsonObject o;
        using (new FileStream(macros, FileMode.Open, FileAccess.Read, FileShare.None)) o = snap.Snapshot(false); // macros.json unreadable
        Assert.Equal(["claude", "macros", "media", "mic", "stats"], o.Select(kv => kv.Key).Order());
        Assert.Null(o["media"]);
        Assert.Null(o["macros"]);
        Assert.Null(o["mic"]);
        Assert.NotNull(o["stats"]);
        Assert.Empty(o["claude"]!["sessions"]!.AsArray());

        using var snap2 = new AgentSnapshot(stats, new FakeMedia(), new FakeAudio(), sessions, usage, new MacroStore(macros));
        var ok = snap2.Snapshot(false);
        Assert.Equal(40, (int)ok["media"]!["volume"]!);
        Assert.True((bool)ok["mic"]!["muted"]!);
        Assert.Single(ok["macros"]!.AsArray());
    }

    [Fact]
    public void VolumeFailureKeepsMedia()
    {
        var stats = new StatsSampler(new FakeStats(), () => DateTime.UtcNow, true);
        using var snap = new AgentSnapshot(stats, new FakeMedia(), new FakeAudio { Fail = true }, new SessionTracker(() => DateTime.UtcNow),
            NoUsage(), new MacroStore(Path.Combine(dir, "macros.json")));
        var o = snap.Snapshot(false);
        Assert.Equal("Song", (string)o["media"]!["title"]!);
        Assert.Null(o["media"]!["volume"]);
    }

    [Fact]
    public void FirstStateAfterIdleReadsSensorsRightAway()
    {
        var src = new FakeStats();
        using var snap = new AgentSnapshot(new StatsSampler(src, () => DateTime.UtcNow, true), new FakeMedia(), new FakeAudio(),
            new SessionTracker(() => DateTime.UtcNow), NoUsage(),
            new MacroStore(Path.Combine(dir, "macros.json")));
        snap.Snapshot(false);
        var until = DateTime.UtcNow.AddSeconds(4); // still before the 5 s timer; a busy CI runner can take 2 s
        while (Volatile.Read(ref src.Reads) == 0 && DateTime.UtcNow < until) Thread.Sleep(10);
        Assert.Equal(1, src.Reads); // well before the 5 s timer
        snap.Snapshot(false);
        Thread.Sleep(200);
        Assert.Equal(1, src.Reads); // not idle any more: the timer does the next read
    }
}
