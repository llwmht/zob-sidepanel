using ZobAgent;

namespace ZobAgent.Tests;

public class NetCounterTests
{
    static Dictionary<string, (long Rx, long Tx)> Nics(params (string Id, long Rx, long Tx)[] nics) =>
        nics.ToDictionary(n => n.Id, n => (n.Rx, n.Tx));

    [Fact]
    public void FirstSampleIsNull()
    {
        var c = new NetCounter(() => DateTime.UnixEpoch);
        Assert.Equal((null, null), c.Sample(Nics(("eth", 100, 200))));
    }

    [Fact]
    public void RateIsMegabytesPerSecond()
    {
        var t = DateTime.UnixEpoch; var c = new NetCounter(() => t);
        c.Sample(Nics(("eth", 0, 0)));
        t += TimeSpan.FromSeconds(2);
        var (down, up) = c.Sample(Nics(("eth", 10_000_000, 1_000_000)));
        Assert.Equal(5.0, down);
        Assert.Equal(0.5, up);
    }

    [Fact]
    public void CounterGoingDownGivesZero()
    {
        var t = DateTime.UnixEpoch; var c = new NetCounter(() => t);
        c.Sample(Nics(("eth", 5_000_000, 5_000_000)));
        t += TimeSpan.FromSeconds(5);
        Assert.Equal((0.0, 0.0), c.Sample(Nics(("eth", 1_000, 2_000_000))));
    }

    [Fact]
    public void InterfaceAppearingAddsNothing()
    {
        var t = DateTime.UnixEpoch; var c = new NetCounter(() => t);
        c.Sample(Nics(("eth", 0, 0)));
        t += TimeSpan.FromSeconds(1);
        Assert.Equal((1.0, 0.0), c.Sample(Nics(("eth", 1_000_000, 0), ("wifi", 4_000_000_000, 900_000_000))));
    }

    [Fact]
    public void InterfaceVanishingIsNotNegative()
    {
        var t = DateTime.UnixEpoch; var c = new NetCounter(() => t);
        c.Sample(Nics(("eth", 0, 0), ("wifi", 4_000_000_000, 900_000_000)));
        t += TimeSpan.FromSeconds(1);
        Assert.Equal((2.0, 0.0), c.Sample(Nics(("eth", 2_000_000, 0))));
    }

    [Fact]
    public void LongGapRebaselines()
    {
        var t = DateTime.UnixEpoch; var c = new NetCounter(() => t);
        c.Sample(Nics(("eth", 0, 0)));
        t += TimeSpan.FromSeconds(31);
        Assert.Equal((null, null), c.Sample(Nics(("eth", 100_000_000, 0))));
        t += TimeSpan.FromSeconds(5);
        Assert.Equal((1.0, 0.0), c.Sample(Nics(("eth", 105_000_000, 0))));
    }
}
