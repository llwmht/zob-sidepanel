using System.Text.Json.Nodes;
using ZobAgent;

namespace ZobAgent.Tests;

public class MacroTests : IDisposable
{
    readonly string dir = Directory.CreateTempSubdirectory("zob-macros-").FullName;
    string File_ => Path.Combine(dir, "macros.json");
    string Exe => typeof(MacroTests).Assembly.Location; // an existing absolute path

    public void Dispose() => Directory.Delete(dir, true);

    internal class FakeActions : IWindowsActions
    {
        public readonly List<string> Calls = [];
        public void Program(string path, string? args) => Calls.Add($"program {path} {args}");
        public void Url(string url) => Calls.Add($"url {url}");
        public void Keys(string combo) => Calls.Add($"keys {combo}");
        public void Lock() => Calls.Add("lock");
        public void Sleep() => Calls.Add("sleep");
        public void Restart() => Calls.Add("restart");
        public void Shutdown() => Calls.Add("shutdown");
        public void ScreensOff() => Calls.Add("screensOff");
        public void MicToggle() => Calls.Add("micToggle");
        public void AudioOutput(string deviceName) => Calls.Add($"audioOutput {deviceName}");
        public void AudioSwitch(string deviceName, string deviceName2) => Calls.Add($"audioSwitch {deviceName} {deviceName2}");
    }

    Macro[] All() =>
    [
        new("p", "Notes", "app", "program", Path: Exe, Args: "--secret-arg"),
        new("u", "Site", "web", "url", Url: "https://secret.example/x"),
        new("k", "Mute", "keys", "keys", Combo: "Ctrl+Shift+M"),
        new("l", "Lock", "lock", "lock"),
        new("s", "Sleep", "moon", "sleep"),
        new("r", "Restart", "power", "restart"),
        new("d", "Off", "power", "shutdown"),
        new("o", "Screens", "screen", "screensOff"),
        new("m", "Mic", "mic", "micToggle"),
        new("a", "Output", "speaker", "audioOutput", DeviceName: "Speakers"),
        new("w", "Switch", "speaker", "audioSwitch", DeviceName: "Speakers", DeviceName2: "Headset"),
    ];

    MacroStore Store()
    {
        var s = new MacroStore(File_);
        s.Save(All());
        return s;
    }

    [Fact]
    public void NamesStayOnOneLogLine()
    {
        var log = new List<string>();
        var store = new MacroStore(File_);
        store.Save([new("l", "Lo\nck", "lock", "lock")]);
        var t = DateTime.UnixEpoch;
        var r = new MacroRunner(store, new FakeActions(), () => t, log.Add);
        r.Run("l", "Tab\r\nlet");
        r.Run("l", "Tab\r\nlet");
        r.Run("nope", "Tab\r\nlet");
        Assert.Equal(3, log.Count);
        Assert.All(log, l => Assert.DoesNotContain(l, char.IsControl));
        Assert.Contains("Lo?ck", log[0]);
    }

    [Fact]
    public void MacroWithoutANameIsRefused()
    {
        File.WriteAllText(File_, """[{"id":"x","icon":"lock","kind":"lock"}]""");
        var log = new List<string>(); var fake = new FakeActions();
        Assert.False(new MacroRunner(new MacroStore(File_), fake, () => DateTime.UnixEpoch, log.Add).Run("x", "Tab").Ok);
        Assert.Empty(fake.Calls);
        Assert.Single(log);
    }

    [Fact]
    public void WireListHidesPathUrlAndCombo()
    {
        var wire = Store().WireList();
        Assert.Equal(11, wire.Count);
        foreach (var m in wire)
            Assert.Equal(["confirm", "icon", "id", "kind", "name"], m!.AsObject().Select(kv => kv.Key).Order());
        var text = wire.ToJsonString();
        Assert.DoesNotContain("secret", text);
        Assert.DoesNotContain("Ctrl", text);
        Assert.DoesNotContain("Speakers", text);
        Assert.DoesNotContain("Headset", text);
    }

    [Fact]
    public void ConfirmOnlyForSleepRestartShutdown()
    {
        var confirmed = Store().WireList().Where(m => (bool)m!["confirm"]!).Select(m => (string)m!["kind"]!);
        Assert.Equal(["sleep", "restart", "shutdown"], confirmed);
    }

    [Fact]
    public void UnknownMacroRefusedAndLogged()
    {
        var log = new List<string>(); var fake = new FakeActions();
        var r = new MacroRunner(Store(), fake, () => DateTime.UnixEpoch, log.Add).Run("nope", "Tab");
        Assert.Equal(new ActionResult(false, "Unknown macro"), r);
        Assert.Empty(fake.Calls);
        Assert.Contains(log, l => l.Contains("nope") && l.Contains("Tab"));
    }

    [Fact]
    public void SecondRunWithinOneSecondIsTooFast()
    {
        var t = DateTime.UnixEpoch; var fake = new FakeActions();
        var runner = new MacroRunner(Store(), fake, () => t, _ => { });
        Assert.True(runner.Run("l", "Tab").Ok);
        t += TimeSpan.FromMilliseconds(999);
        Assert.Equal(new ActionResult(false, "Too fast"), runner.Run("o", "Tab"));
        t += TimeSpan.FromMilliseconds(1);
        Assert.True(runner.Run("o", "Tab").Ok);
        Assert.Equal(["lock", "screensOff"], fake.Calls);
    }

    [Fact]
    public void RunCallsTheRightAction()
    {
        var t = DateTime.UnixEpoch; var fake = new FakeActions(); var log = new List<string>();
        var runner = new MacroRunner(Store(), fake, () => t, log.Add);
        foreach (var m in All()) { Assert.True(runner.Run(m.Id, "Tab").Ok); t += TimeSpan.FromSeconds(1); }
        Assert.Equal([$"program {Exe} --secret-arg", "url https://secret.example/x", "keys Ctrl+Shift+M", "lock", "sleep", "restart",
            "shutdown", "screensOff", "micToggle", "audioOutput Speakers", "audioSwitch Speakers Headset"], fake.Calls);
        Assert.Equal(11, log.Count(l => l.Contains(" run ")));
    }

    [Fact]
    public void AudioSwitchNeedsTwoDifferentOutputs()
    {
        Assert.Null(MacroStore.Validate(new("w", "W", "speaker", "audioSwitch", DeviceName: "A", DeviceName2: "B")));
        Assert.NotNull(MacroStore.Validate(new("w", "W", "speaker", "audioSwitch", DeviceName: "A")));
        Assert.NotNull(MacroStore.Validate(new("w", "W", "speaker", "audioSwitch", DeviceName: "A", DeviceName2: "a ")));
    }

    [Fact]
    public void ValidateRejectsFileUrl()
    {
        Assert.NotNull(MacroStore.Validate(new("u", "U", "web", "url", Url: "file:///C:/Windows/System32/cmd.exe")));
        Assert.Null(MacroStore.Validate(new("u", "U", "web", "url", Url: "http://example.com")));
    }

    [Fact]
    public void ValidateRejectsRelativePath()
    {
        Assert.NotNull(MacroStore.Validate(new("p", "P", "app", "program", Path: "notepad.exe")));
        Assert.NotNull(MacroStore.Validate(new("p", "P", "app", "program", Path: Path.Combine(dir, "missing.exe"))));
        Assert.Null(MacroStore.Validate(new("p", "P", "app", "program", Path: dir))); // folders are fine
    }

    [Fact]
    public void ValidateRejectsBadNameKindAndCombo()
    {
        Assert.NotNull(MacroStore.Validate(new("l", "", "lock", "lock")));
        Assert.NotNull(MacroStore.Validate(new("l", new string('x', 41), "lock", "lock")));
        Assert.NotNull(MacroStore.Validate(new("l", "L", "lock", "format")));
        foreach (var bad in new[] { "", "Ctrl+", "Ctrl+Shift", "Ctrl+65", "Hyper+A", "Ctrl+Ctrl+A", "A,B", "Ctrl+A+B", "LButton", "Ctrl+Modifiers" })
            Assert.Null(KeyCombo.Parse(bad));
        Assert.Equal(new ushort[] { 0x11, 0x10, 0x4D }, KeyCombo.Parse("ctrl + shift + m")!);
        Assert.Equal(new ushort[] { 0x5B, 0x31 }, KeyCombo.Parse("Win+1")!);
        Assert.Equal(new ushort[] { 0x12, 0x73 }, KeyCombo.Parse("Alt+F4")!);
    }

    [Fact]
    public void MediaPositionExtrapolatedOnlyWithADuration()
    {
        static TimeSpan s(double v) => TimeSpan.FromSeconds(v);
        Assert.Equal(s(13), MediaSource.Position(s(10), s(100), true, s(3)));
        Assert.Equal(s(10), MediaSource.Position(s(10), s(100), false, s(3)));
        Assert.Equal(s(100), MediaSource.Position(s(99), s(100), true, s(30)));
        Assert.Equal(TimeSpan.Zero, MediaSource.Position(TimeSpan.Zero, TimeSpan.Zero, true, TimeSpan.FromDays(20000))); // no timeline
    }

    [Fact]
    public void ShutdownStartedFromSystem32() // builds the start info only, runs nothing
    {
        var si = WindowsActions.ShutdownStartInfo("/s /t 0");
        Assert.Equal(Path.Combine(Environment.SystemDirectory, "shutdown.exe"), si.FileName);
        Assert.True(Path.IsPathFullyQualified(si.FileName));
    }

    [Fact]
    public void SendInputStructHasTheNativeSize() => Assert.Equal(40, WindowsActions.InputSize);

    [Fact]
    public void MissingFileIsEmptyAndCorruptFileMovedAside()
    {
        Assert.Empty(new MacroStore(File_).List());
        File.WriteAllText(File_, "{not json");
        Assert.Empty(new MacroStore(File_).List());
        Assert.False(File.Exists(File_));
        Assert.Equal("{not json", File.ReadAllText(File_ + ".bad"));
    }

    [Fact]
    public void SaveRefusesInvalidAndRoundTrips()
    {
        var s = new MacroStore(File_);
        Assert.Throws<ArgumentException>(() => s.Save([new("u", "U", "web", "url", Url: "javascript:alert(1)")]));
        Assert.False(File.Exists(File_));
        s.Save(All());
        Assert.Equal(All(), new MacroStore(File_).List());
    }

    [Fact]
    public void HandEditedInvalidMacroRefusedAtRunTime()
    {
        File.WriteAllText(File_, """[{"id":"x","name":"X","icon":"web","kind":"url","url":"file:///C:/x"}]""");
        var fake = new FakeActions();
        var r = new MacroRunner(new MacroStore(File_), fake, () => DateTime.UnixEpoch, _ => { }).Run("x", "Tab");
        Assert.Equal(new ActionResult(false, "Invalid macro"), r);
        Assert.Empty(fake.Calls);
    }
}
