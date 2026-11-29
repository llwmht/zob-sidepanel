using ZobAgent;

namespace ZobAgent.Tests;

public class LhmManualTests
{
    // Reads the real sensors once and prints them: set ZOB_MANUAL=1 and run with --filter Category=Manual.
    [Fact, Trait("Category", "Manual")]
    public void ReadsRealSensors()
    {
        if (Environment.GetEnvironmentVariable("ZOB_MANUAL") != "1") return;
        using var src = new LhmSource();
        File.WriteAllText(Path.Combine(Path.GetTempPath(), "lhm-reading.txt"), src.Read().ToString());
    }
}
