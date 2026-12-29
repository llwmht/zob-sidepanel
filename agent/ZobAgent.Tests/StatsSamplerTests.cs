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

public class StatsSamplerNewFieldsTests
{
    class Fake(StatsReading r) : IStatsSource { public StatsReading Read() => r; }

    static System.Text.Json.Nodes.JsonObject JsonOf(StatsReading r, int ticks = 1)
    {
        var s = new StatsSampler(new Fake(r), () => DateTime.UnixEpoch, true);
        s.Touch();
        for (var i = 0; i < ticks; i++) s.Tick();
        return s.Json();
    }

    [Fact]
    public void NotANumberIsNullAndTheAnswerStillSerializes()
    {
        var j = JsonOf(new(double.NaN, double.PositiveInfinity, null, "GTX", 5, double.NegativeInfinity, 8, 16, false, [double.NaN, 12], double.NaN));
        Assert.Null(j["cpu"]!["load"]);
        Assert.Null(j["cpu"]!["tempC"]);
        Assert.Null(j["cpu"]!["clockGHz"]);
        Assert.Null(j["gpu"]!["tempC"]);
        Assert.Null(j["history"]!["cpuLoad"]![0]);
        Assert.Equal(12.0, (double)j["cpu"]!["cores"]![1]!);
        Assert.Contains("\"load\":null", j.ToJsonString());
    }

    [Fact]
    public void JsonHasNewFields()
    {
        var j = JsonOf(new(10, 50, 20, "GTX", 5, 40, 8, 16, false,
            [10.04, 20], 4.63, 42.34, 3.06, [new DiskReading("C:", "System", 931.51, 412.27, 1.27)]));
        Assert.Equal([10.0, 20.0], j["cpu"]!["cores"]!.AsArray().Select(n => (double)n!));
        Assert.Equal(4.6, (double)j["cpu"]!["clockGHz"]!);
        Assert.Equal(42.3, (double)j["net"]!["down"]!);
        Assert.Equal(3.1, (double)j["net"]!["up"]!);
        var d = j["disks"]![0]!;
        Assert.Equal("C:", (string)d["name"]!);
        Assert.Equal("System", (string)d["label"]!);
        Assert.Equal(931.5, (double)d["sizeGB"]!);
        Assert.Equal(412.3, (double)d["usedGB"]!);
        Assert.Equal(1.3, (double)d["rateMBs"]!);
        Assert.Equal(42.3, (double)j["history"]!["netDown"]![0]!);
        Assert.Equal(3.1, (double)j["history"]!["netUp"]![0]!);
    }

    [Fact]
    public void JsonOmitsMissingNewFields()
    {
        var j = JsonOf(new(10, 50, 20, "GTX", 5, 40, 8, 16, false));
        var cpu = j["cpu"]!.AsObject();
        Assert.False(cpu.ContainsKey("cores"));
        Assert.False(cpu.ContainsKey("clockGHz"));
        Assert.False(j.ContainsKey("net"));
        Assert.False(j.ContainsKey("disks"));
    }

    [Fact]
    public void NetHistoryCappedAtSixty()
    {
        var j = JsonOf(new(10, 50, 20, "GTX", 5, 40, 8, 16, false, NetDown: 1, NetUp: 2), 61);
        Assert.Equal(60, j["history"]!["netDown"]!.AsArray().Count);
        Assert.Equal(60, j["history"]!["netUp"]!.AsArray().Count);
    }
}
