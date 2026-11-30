namespace ZobAgent;

/// <summary>Turns per-interface cumulative byte counters into MB/s (10^6 bytes) since the previous sample.</summary>
public class NetCounter(Func<DateTime> now)
{
    static readonly TimeSpan MaxGap = TimeSpan.FromSeconds(30);
    IReadOnlyDictionary<string, (long Rx, long Tx)>? prev;
    DateTime prevAt;

    /// <summary>Only interfaces present in both samples count, so one that (re)appears adds 0, not its whole history.
    /// The first sample, or one after a gap over 30 s (sampling paused), gives null and sets a new baseline.</summary>
    public (double? Down, double? Up) Sample(IReadOnlyDictionary<string, (long Rx, long Tx)> nics)
    {
        var at = now();
        var (p, pAt) = (prev, prevAt);
        (prev, prevAt) = (nics, at);
        if (p == null || at <= pAt || at - pAt > MaxGap) return (null, null);
        long rx = 0, tx = 0;
        foreach (var (id, n) in nics)
        {
            if (!p.TryGetValue(id, out var o)) continue;
            // A counter that went down (adapter reset or wrap) gives 0, never a negative rate.
            rx += Math.Max(0, n.Rx - o.Rx); tx += Math.Max(0, n.Tx - o.Tx);
        }
        var secs = (at - pAt).TotalSeconds * 1e6;
        return (rx / secs, tx / secs);
    }
}
