using ZobAgent;

namespace ZobAgent.Tests;

public class StatsSamplerTests
{
    class Fake : IStatsSource
    {
        public int Reads;
        public StatsReading Next = new(10, 50, 20, "GTX", 5, 40, 8, 16, false);
        public StatsReading Read() { Reads++; return Next; }
    }

    [Fact]
    public void NoReadWithoutTouch()
    {
        var f = new Fake(); var s = new StatsSampler(f, () => DateTime.UnixEpoch, true);
        s.Tick();
        Assert.Equal(0, f.Reads);
    }

    [Fact]
    public void ReadsWhileTouchedWithinTwoMinutes()
    {
        var t = DateTime.UnixEpoch; var f = new Fake(); var s = new StatsSampler(f, () => t, true);
        s.Touch(); t += TimeSpan.FromSeconds(119); s.Tick();
        Assert.Equal(1, f.Reads);
        Assert.Equal(10.0, (double)s.Json()["cpu"]!["load"]!);
    }

    [Fact]
    public void StopsAfterTwoMinutes()
    {
        var t = DateTime.UnixEpoch; var f = new Fake(); var s = new StatsSampler(f, () => t, true);
        s.Touch(); t += TimeSpan.FromSeconds(121); s.Tick();
        Assert.Equal(0, f.Reads);
    }

    [Fact]
    public void HistoryCappedAtSixty()
    {
        var f = new Fake(); var s = new StatsSampler(f, () => DateTime.UnixEpoch, true);
        s.Touch();
        for (var i = 0; i < 70; i++) s.Tick();
        Assert.Equal(60, s.Json()["history"]!["cpuLoad"]!.AsArray().Count);
    }

    [Fact]
    public void NullTempGivesAdminNote()
    {
        var f = new Fake { Next = new(10, null, null, "GTX", 5, 40, 8, 16, false) };
        var s = new StatsSampler(f, () => DateTime.UnixEpoch, false);
        s.Touch(); s.Tick();
        var j = s.Json();
        Assert.Null(j["cpu"]!["tempC"]);
        Assert.Equal("Run the agent as administrator for CPU temperature", (string)j["cpu"]!["note"]!);
        Assert.Null(j["history"]!["cpuTemp"]![0]);
    }

    [Fact]
    public void DriverMissingGivesPawnIoNote()
    {
        var f = new Fake { Next = new(10, null, null, "GTX", 5, 40, 8, 16, true) };
        var s = new StatsSampler(f, () => DateTime.UnixEpoch, true);
        s.Touch(); s.Tick();
        Assert.Equal("Install PawnIO for CPU temperature", (string)s.Json()["cpu"]!["note"]!);
    }
}
