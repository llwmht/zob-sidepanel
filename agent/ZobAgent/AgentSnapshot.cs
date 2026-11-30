using System.Text.Json.Nodes;

namespace ZobAgent;

/// <summary>GET /state body (LanServer adds "agent"). Owns the 5 s stats timer. A part that throws is null, never a 500.</summary>
public sealed class AgentSnapshot : ISnapshotSource, IDisposable
{
    static readonly TimeSpan Idle = TimeSpan.FromMinutes(2);
    readonly StatsSampler stats;
    readonly MediaSource media;
    readonly AudioControl audio;
    readonly SessionTracker sessions;
    readonly UsageSources usage;
    readonly MacroStore macros;
    readonly System.Threading.Timer timer;
    readonly object gate = new();
    DateTime lastState = DateTime.MinValue;
    DateTime? claudeShownAt;
    int ticking;

    public AgentSnapshot(StatsSampler stats, MediaSource media, AudioControl audio, SessionTracker sessions, UsageSources usage, MacroStore macros)
    {
        (this.stats, this.media, this.audio, this.sessions, this.usage, this.macros) = (stats, media, audio, sessions, usage, macros);
        timer = new System.Threading.Timer(_ => Tick(), null, TimeSpan.FromSeconds(5), TimeSpan.FromSeconds(5));
    }

    // LHM reads stay off the request thread; a failing read must not kill the timer.
    void Tick()
    {
        if (Interlocked.Exchange(ref ticking, 1) == 1) return;
        try { stats.Tick(); }
        catch (Exception) { }
        finally { Volatile.Write(ref ticking, 0); }
    }

    static JsonNode? Part(Func<JsonNode?> f)
    {
        try { return f(); }
        catch (Exception) { return null; }
    }

    public JsonObject Snapshot(bool claudeShown)
    {
        bool wasIdle;
        DateTime? shownAt;
        lock (gate)
        {
            var now = DateTime.UtcNow;
            wasIdle = now - lastState > Idle;
            lastState = now;
            if (claudeShown) claudeShownAt = now;
            shownAt = claudeShownAt;
        }
        try { usage.Shown(shownAt); }
        catch (Exception) { } // the probe never fails /state
        stats.Touch();
        var o = new JsonObject
        {
            ["stats"] = Part(stats.Json), // before the wake-up tick: Json() would wait on the sampler lock during a read
            ["media"] = Part(() =>
            {
                if (media.Json() is not { } m) return null;
                m["volume"] = Part(() => audio.Volume);
                return m;
            }),
            ["claude"] = new JsonObject { ["usage"] = Part(usage.Usage), ["sessions"] = Part(sessions.Sessions) },
            ["macros"] = Part(macros.WireList),
            ["mic"] = Part(() => audio.MicMuted is { } muted ? new JsonObject { ["muted"] = muted } : null),
        };
        if (wasIdle) Task.Run(Tick); // first poll after idle: read now rather than up to 5 s later
        return o;
    }

    public void Dispose() => timer.Dispose();
}
