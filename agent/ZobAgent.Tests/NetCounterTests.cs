using ZobAgent;

namespace ZobAgent.Tests;

public class NetCounterTests
{
    [Fact]
    public void FirstSampleIsNull()
    {
        var c = new NetCounter(() => DateTime.UnixEpoch);
        Assert.Equal((null, null), c.Sample(100, 200));
    }

    [Fact]
    public void RateIsMegabytesPerSecond()
    {
        var t = DateTime.UnixEpoch; var c = new NetCounter(() => t);
        c.Sample(0, 0);
        t += TimeSpan.FromSeconds(2);
        var (down, up) = c.Sample(10_000_000, 1_000_000);
        Assert.Equal(5.0, down);
        Assert.Equal(0.5, up);
    }

    [Fact]
    public void CounterGoingDownGivesZero()
    {
        var t = DateTime.UnixEpoch; var c = new NetCounter(() => t);
        c.Sample(5_000_000, 5_000_000);
        t += TimeSpan.FromSeconds(5);
        Assert.Equal((0.0, 0.0), c.Sample(1_000, 2_000_000));
    }
}
