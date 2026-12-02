using ZobAgent;

namespace ZobAgent.Tests;

public class AudioOutputsTests
{
    class FakeEndpoints : IAudioEndpoints
    {
        public List<string> Set = [];
        public string? Default;
        public IReadOnlyList<(string Id, string Name)> List() => [("{a}", "Speakers"), ("{b}", "Headphones")];
        public void SetDefault(string id) => Set.Add(id);
        public string? DefaultId() => Default;
    }

    [Fact]
    public void SwitchFlipsBetweenTheTwo()
    {
        var fake = new FakeEndpoints { Default = "{a}" };
        var outputs = new AudioOutputs(fake);
        Assert.Equal(new ActionResult(true), outputs.Switch("speakers", "Headphones")); // the first is on: to the second
        fake.Default = "{b}";
        Assert.True(outputs.Switch("Speakers", "Headphones").Ok); // the second is on: back to the first
        fake.Default = null;
        Assert.True(outputs.Switch("Speakers", "Headphones").Ok); // neither (or none): to the first
        Assert.Equal(["{b}", "{a}", "{a}"], fake.Set);
        fake.Default = "{a}";
        Assert.Equal(new ActionResult(false, "Device not found"), outputs.Switch("Speakers", "TV")); // to a missing one
    }

    [Fact]
    public void UnknownNameIsDeviceNotFound()
    {
        var fake = new FakeEndpoints();
        Assert.Equal(new ActionResult(false, "Device not found"), new AudioOutputs(fake).SetDefault("TV"));
        Assert.Empty(fake.Set);
    }

    [Fact]
    public void NameMatchesCaseInsensitively()
    {
        var fake = new FakeEndpoints();
        Assert.Equal(new ActionResult(true), new AudioOutputs(fake).SetDefault("headphones"));
        Assert.Equal(["{b}"], fake.Set);
    }

    // Read only: lists the active outputs to %TEMP%\zob-audio-outputs.txt. Never switches the default.
    [Fact, Trait("Category", "Manual")]
    public void ListsRealOutputs()
    {
        if (Environment.GetEnvironmentVariable("ZOB_MANUAL") != "1") return;
        var lines = new AudioOutputs().List().Select(o => $"{o.Id} | {o.Name}").ToList();
        // Creates the PolicyConfig object and asks for IPolicyConfig only (QueryInterface), without calling it.
        var policy = Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("870AF99C-171D-4F9E-AF0D-E63DF40C2BC9"))!)!;
        var unk = System.Runtime.InteropServices.Marshal.GetIUnknownForObject(policy);
        var iid = new Guid("F8679F50-850A-41CF-9C72-430F290290C8");
        var hr = System.Runtime.InteropServices.Marshal.QueryInterface(unk, in iid, out var p);
        if (hr == 0) System.Runtime.InteropServices.Marshal.Release(p);
        System.Runtime.InteropServices.Marshal.Release(unk);
        System.Runtime.InteropServices.Marshal.ReleaseComObject(policy);
        lines.Add($"IPolicyConfig QueryInterface hr=0x{hr:X8}");
        File.WriteAllText(Path.Combine(Path.GetTempPath(), "zob-audio-outputs.txt"), string.Join("\n", lines) + "\n");
    }
}
