namespace ZobAgent;

/// <summary>Turns cumulative byte counters into MB/s (10^6 bytes) since the previous sample.</summary>
public class NetCounter(Func<DateTime> now)
{
    (long Rx, long Tx, DateTime At)? prev;

    public (double? Down, double? Up) Sample(long rxBytes, long txBytes)
    {
        var at = now();
        var p = prev;
        prev = (rxBytes, txBytes, at);
        if (p is not { } q || at <= q.At) return (null, null);
        var secs = (at - q.At).TotalSeconds * 1e6;
        // A counter that went down (adapter reset or wrap) gives 0, never a negative rate.
        return (Math.Max(0, rxBytes - q.Rx) / secs, Math.Max(0, txBytes - q.Tx) / secs);
    }
}
