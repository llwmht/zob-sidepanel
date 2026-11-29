using System.Text.Json.Nodes;
using ZobAgent;

namespace ZobAgent.Tests;

public class HooksInstallerTests : IDisposable
{
    readonly string dir = Path.Combine(Path.GetTempPath(), "zob-test-" + Guid.NewGuid().ToString("N"));
    readonly string path;
    const string Exe = @"C:\Users\x\AppData\Local\Programs\zob-sidepanel-agent\zob-agent.exe";
    const string Command = "\"C:/Users/x/AppData/Local/Programs/zob-sidepanel-agent/zob-agent.exe\" hook";
    static readonly string[] Events = ["SessionStart", "UserPromptSubmit", "PreToolUse", "PostToolUse", "PermissionRequest", "Notification", "Stop", "SessionEnd"];

    // Same shape as the owner's settings.json (values made up).
    const string Owner = """
        {
          "hooks": {
            "Stop": [
              { "hooks": [ { "type": "command", "command": "bash /c/Users/x/.claude/timeline-stop-hook", "timeout": 5 } ] }
            ],
            "SessionStart": [
              { "hooks": [ { "type": "command", "command": "node \"$HOME/.claude/skill-inventory/inventory.mjs\" --hook", "timeout": 20 } ] }
            ]
          },
          "enableWorkflows": true,
          "statusLine": { "type": "command", "command": "node \"$HOME/.claude/hud/index.js\" <&0 'x' + é" },
          "enabledPlugins": { "a@b": true, "c@d": false },
          "extraKnownMarketplaces": { "m": { "source": { "source": "github", "repo": "o/r" } } }
        }
        """;

    public HooksInstallerTests()
    {
        Directory.CreateDirectory(dir);
        path = Path.Combine(dir, "settings.json");
    }

    public void Dispose()
    {
        try { Directory.Delete(dir, true); } catch (IOException) { }
    }

    JsonObject Read() => JsonNode.Parse(File.ReadAllText(path))!.AsObject();

    static IEnumerable<string> Commands(JsonObject root, string ev) =>
        root["hooks"]![ev]!.AsArray().SelectMany(g => g!["hooks"]!.AsArray()).Select(h => (string)h!["command"]!);

    [Fact]
    public void InstallKeepsExistingHooks()
    {
        File.WriteAllText(path, Owner);
        var r = HooksInstaller.Install(path, Exe);
        Assert.True(r.Ok, r.Error);
        var j = Read();
        var before = JsonNode.Parse(Owner)!.AsObject();
        Assert.Equal(before.Select(kv => kv.Key), j.Select(kv => kv.Key));
        Assert.Equal(["Stop", "SessionStart", "UserPromptSubmit", "PreToolUse", "PostToolUse", "PermissionRequest", "Notification", "SessionEnd"],
            j["hooks"]!.AsObject().Select(kv => kv.Key));
        foreach (var k in new[] { "enableWorkflows", "statusLine", "enabledPlugins", "extraKnownMarketplaces" })
            Assert.True(JsonNode.DeepEquals(before[k], j[k]), k);
        Assert.Equal(["bash /c/Users/x/.claude/timeline-stop-hook", Command], Commands(j, "Stop"));
        Assert.Equal(["node \"$HOME/.claude/skill-inventory/inventory.mjs\" --hook", Command], Commands(j, "SessionStart"));
        Assert.True(JsonNode.DeepEquals(before["hooks"]!["Stop"]![0], j["hooks"]!["Stop"]![0]));
        foreach (var ev in Events)
        {
            var ours = j["hooks"]![ev]!.AsArray().Last()!.AsObject();
            Assert.False(ours.ContainsKey("matcher"));
            Assert.True(JsonNode.DeepEquals(JsonNode.Parse($$"""{"hooks":[{"type":"command","command":{{JsonValue.Create(Command).ToJsonString()}},"timeout":2}]}"""), ours), ev);
        }
        Assert.True(HooksInstaller.IsInstalled(path));
        // No \u-escaping of the owner's text.
        Assert.Contains("<&0 'x' + é", File.ReadAllText(path));
    }

    [Fact]
    public void InstallIsIdempotent()
    {
        File.WriteAllText(path, Owner);
        Assert.True(HooksInstaller.Install(path, Exe).Ok);
        var once = File.ReadAllBytes(path);
        var backup = File.ReadAllBytes(path + ".zob-backup");
        Assert.True(HooksInstaller.Install(path, Exe).Ok);
        Assert.Equal(once, File.ReadAllBytes(path));
        Assert.Equal(backup, File.ReadAllBytes(path + ".zob-backup"));

        // A moved exe replaces our entries instead of adding more.
        Assert.True(HooksInstaller.Install(path, @"D:\other\zob-agent.exe").Ok);
        var j = Read();
        foreach (var ev in Events) Assert.Single(Commands(j, ev), c => c.EndsWith("zob-agent.exe\" hook"));
        Assert.Contains("\"D:/other/zob-agent.exe\" hook", Commands(j, "Stop"));
    }

    [Fact]
    public void RemoveOnlyOurs()
    {
        File.WriteAllText(path, Owner);
        Assert.True(HooksInstaller.Install(path, Exe).Ok);
        // An owner hook sharing a group with ours stays.
        var j = Read();
        j["hooks"]!["Stop"]![1]!["hooks"]!.AsArray().Add(new JsonObject { ["type"] = "command", ["command"] = "echo mine" });
        File.WriteAllText(path, j.ToJsonString());
        var r = HooksInstaller.Remove(path);
        Assert.True(r.Ok, r.Error);
        Assert.False(HooksInstaller.IsInstalled(path));
        j = Read();
        Assert.Equal(["bash /c/Users/x/.claude/timeline-stop-hook", "echo mine"], Commands(j, "Stop"));
        j["hooks"]!["Stop"]!.AsArray().RemoveAt(1);
        Assert.True(JsonNode.DeepEquals(JsonNode.Parse(Owner), j));
        Assert.Equal(["Stop", "SessionStart"], j["hooks"]!.AsObject().Select(kv => kv.Key));
    }

    [Fact]
    public void InstallThenRemoveRoundTrips()
    {
        File.WriteAllText(path, Owner);
        Assert.True(HooksInstaller.Install(path, Exe).Ok);
        Assert.True(HooksInstaller.Remove(path).Ok);
        var j = Read();
        Assert.True(JsonNode.DeepEquals(JsonNode.Parse(Owner), j));
        Assert.Equal(JsonNode.Parse(Owner)!.AsObject().Select(kv => kv.Key), j.Select(kv => kv.Key));
    }

    [Theory]
    [InlineData("{ \"hooks\": ")]
    [InlineData("{ \"a\": 1, \"a\": 2 }")]
    [InlineData("{ \"hooks\": { \"Stop\": [], \"Stop\": [] } }")]
    [InlineData("{ \"enabledPlugins\": { \"a@b\": true, \"a@b\": false } }")]
    [InlineData("{ // comment\n \"a\": 1 }")]
    [InlineData("{ \"a\": 1, }")]
    [InlineData("[]")]
    [InlineData("")]
    [InlineData("{ \"hooks\": [] }")]
    [InlineData("{ \"hooks\": { \"Stop\": {} } }")]
    public void InvalidJsonRefused(string text)
    {
        File.WriteAllText(path, text);
        var bytes = File.ReadAllBytes(path);
        var r = HooksInstaller.Install(path, Exe);
        Assert.False(r.Ok);
        Assert.False(string.IsNullOrEmpty(r.Error));
        Assert.False(HooksInstaller.Remove(path).Ok);
        Assert.False(HooksInstaller.IsInstalled(path));
        Assert.Equal(bytes, File.ReadAllBytes(path));
        Assert.False(File.Exists(path + ".zob-backup"));
    }

    [Fact]
    public void MissingFileCreated()
    {
        var p = Path.Combine(dir, "sub", "settings.json");
        Assert.False(HooksInstaller.IsInstalled(p));
        Assert.True(HooksInstaller.Install(p, Exe).Ok);
        Assert.True(HooksInstaller.IsInstalled(p));
        Assert.False(File.Exists(p + ".zob-backup"));
        Assert.True(HooksInstaller.Remove(p).Ok);
        Assert.True(JsonNode.DeepEquals(new JsonObject(), JsonNode.Parse(File.ReadAllText(p))));
        // Remove with no file writes nothing.
        var q = Path.Combine(dir, "none.json");
        Assert.True(HooksInstaller.Remove(q).Ok);
        Assert.False(File.Exists(q));
    }

    [Fact]
    public void BackupWritten()
    {
        File.WriteAllText(path, Owner);
        Assert.True(HooksInstaller.Install(path, Exe).Ok);
        Assert.Equal(Owner, File.ReadAllText(path + ".zob-backup"));
        var installed = File.ReadAllText(path);
        Assert.True(HooksInstaller.Remove(path).Ok);
        Assert.Equal(installed, File.ReadAllText(path + ".zob-backup"));
        Assert.Empty(Directory.GetFiles(dir, "*.zob-tmp"));
    }
}
