using ZobAgent;

namespace ZobAgent.Tests;

public class LhmSensorNamesTests
{
    static (string, float?)[] S(params (string, float?)[] s) => s;

    [Fact]
    public void PlainCores()
    {
        var loads = LhmSource.CoreLoads(S(("CPU Total", 50), ("CPU Core #2", 20), ("CPU Core #1", 10), ("CPU Core #4", 40), ("CPU Core #3", 30)));
        Assert.Equal([10.0, 20, 30, 40], loads!);
    }

    [Fact]
    public void SmtThreadsReplaceTheirCore()
    {
        var loads = LhmSource.CoreLoads(S(("CPU Core #1", 99), ("CPU Core #1 Thread #2", 20), ("CPU Core #1 Thread #1", 10), ("CPU Core Max", 99)));
        Assert.Equal([10.0, 20], loads!);
    }

    [Fact]
    public void HybridKeepsPThreadsThenECores()
    {
        var loads = LhmSource.CoreLoads(S(("E-Core #2", 40), ("P-Core #1 Thread #2", 20), ("E-Core #1", 30), ("P-Core #1 Thread #1", 10), ("P-Core #1", 99)));
        Assert.Equal([10.0, 20, 30, 40], loads!);
    }

    [Fact]
    public void NoCoreSensorsGivesNull() => Assert.Null(LhmSource.CoreLoads(S(("CPU Total", 5), ("CPU Core #1", null))));

    [Fact]
    public void ClockAveragesCoreClocksOnly()
    {
        var ghz = LhmSource.ClockGHz(S(("Core #1", 5000), ("P-Core #1", 4000), ("E-Core #1", 3000), ("Bus Speed", 100)));
        Assert.Equal(4.0, ghz);
        Assert.Null(LhmSource.ClockGHz(S(("Bus Speed", 100))));
    }

    [Theory]
    [InlineData("Samsung SSD 990 PRO 2TB", "Samsung", true)]
    [InlineData("Samsung SSD 990 PRO 2TB", "990 pro", true)]
    [InlineData("WDC WD40EFRX-68N32N0", "WD40", false)]
    [InlineData("Samsung SSD 990 PRO 2TB", "Sams", false)]
    [InlineData("Samsung SSD 990 PRO 2TB", "SSD", false)]
    [InlineData("Samsung SSD 990 PRO 2TB", "", false)]
    [InlineData("Samsung SSD 990 PRO 2TB", null, false)]
    public void DriveLabelMatchesAWholeWordOfFourOrMore(string device, string? label, bool match) =>
        Assert.Equal(match, LhmSource.LabelMatches(device, label));
}
