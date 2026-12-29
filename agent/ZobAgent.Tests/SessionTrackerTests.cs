using System.Text.Json;
using System.Text.Json.Nodes;

namespace ZobAgent.Tests;

public class SessionTrackerTests
{
    DateTime clock = new(2026, 11, 29, 10, 0, 0, DateTimeKind.Utc);
    SessionTracker Make() => new(() => clock);

    static JsonObject Ev(string ev, string id = "s1", string cwd = @"C:\Projects\zob-sidepanel", object? input = null, string? tool = null, string? ntype = null)
    {
        var o = new JsonObject { ["session_id"] = id, ["cwd"] = cwd, ["hook_event_name"] = ev };
        if (tool != null) o["tool_name"] = tool;
        if (input != null) o["tool_input"] = JsonSerializer.SerializeToNode(input);
        if (ntype != null) o["notification_type"] = ntype;
        return o;
    }

    static JsonObject Load(string name) => (JsonObject)JsonNode.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "samples", name)))!;

    [Fact]
    public void PermissionRequestShowsToolAndDetail()
    {
        var t = Make();
        t.OnEvent(Load("hook-permission-request.json"));
        var s = (JsonObject)t.Sessions()[0]!;
        Assert.Equal("permission", (string?)s["state"]);
        Assert.Equal("Bash", (string?)s["tool"]);
        Assert.Equal("git push origin m6-pc-agent", (string?)s["detail"]);
        Assert.Equal("zob-sidepanel", (string?)s["project"]);
        Assert.Equal("2026-11-29T10:00:00.0000000Z", (string?)s["since"]);
    }

    [Fact]
    public void PostToolUseEndsPermission()
    {
        var t = Make();
        t.OnEvent(Load("hook-permission-request.json"));
        clock = clock.AddSeconds(5);
        t.OnEvent(Load("hook-post-tool-use.json"));
        var s = (JsonObject)t.Sessions()[0]!;
        Assert.Equal("working", (string?)s["state"]);
        Assert.Null(s["tool"]);
        Assert.Null(s["detail"]);
    }

    [Fact]
    public void StopMeansWaiting()
    {
        var t = Make();
        t.OnEvent(Ev("UserPromptSubmit"));
        t.OnEvent(Ev("Stop"));
        Assert.Equal("waiting", (string?)t.Sessions()[0]!["state"]);
    }

    [Fact]
    public void NotificationPromptsMapToStates()
    {
        var t = Make();
        t.OnEvent(Ev("Notification", ntype: "permission_prompt"));
        Assert.Equal("permission", (string?)t.Sessions()[0]!["state"]);
        t.OnEvent(Load("hook-notification-idle.json").With("session_id", "s1"));
        Assert.Equal("waiting", (string?)t.Sessions()[0]!["state"]);
    }

    [Fact]
    public void UnknownNotificationDoesNotCreateOrChangeSession()
    {
        var t = Make();
        t.OnEvent(Ev("Notification", ntype: "auth_success"));
        Assert.Empty(t.Sessions());
        t.OnEvent(Ev("PreToolUse"));
        t.OnEvent(Ev("Notification", ntype: "auth_success"));
        Assert.Equal("working", (string?)t.Sessions()[0]!["state"]);
    }

    [Fact]
    public void SinceChangesOnlyWithState()
    {
        var t = Make();
        t.OnEvent(Ev("PreToolUse"));
        var first = (string?)t.Sessions()[0]!["since"];
        clock = clock.AddMinutes(1);
        t.OnEvent(Ev("PostToolUse"));
        Assert.Equal(first, (string?)t.Sessions()[0]!["since"]);
        t.OnEvent(Ev("Stop"));
        Assert.NotEqual(first, (string?)t.Sessions()[0]!["since"]);
    }

    [Fact]
    public void SessionEndRemoves()
    {
        var t = Make();
        t.OnEvent(Ev("SessionStart"));
        t.OnEvent(Load("hook-session-end.json").With("session_id", "s1"));
        Assert.Empty(t.Sessions());
    }

    [Fact]
    public void SilentThirtyMinutesDropsOff()
    {
        var t = Make();
        t.OnEvent(Ev("SessionStart"));
        clock = clock.AddMinutes(29);
        Assert.Single(t.Sessions());
        clock = clock.AddMinutes(1);
        Assert.Empty(t.Sessions());
    }

    [Fact]
    public void PermissionWaitStaysTwelveHours()
    {
        var t = Make();
        t.OnEvent(Ev("PermissionRequest", tool: "Bash", input: new { command = "ls" }));
        clock = clock.AddHours(12).AddSeconds(-1);
        Assert.Equal("permission", (string?)Assert.Single(t.Sessions())!["state"]);
        clock = clock.AddSeconds(1);
        Assert.Empty(t.Sessions());
        // Once answered, the usual 30 minutes apply again.
        t.OnEvent(Ev("PermissionRequest", tool: "Bash", input: new { command = "ls" }));
        t.OnEvent(Ev("PostToolUse"));
        clock = clock.AddMinutes(30);
        Assert.Empty(t.Sessions());
    }

    [Fact]
    public void ProjectFromWindowsPathWithTrailingSlash()
    {
        var t = Make();
        t.OnEvent(Ev("SessionStart", cwd: @"C:\Projects\zob-sidepanel\"));
        Assert.Equal("zob-sidepanel", (string?)t.Sessions()[0]!["project"]);
    }

    [Fact]
    public void ProjectAtDriveRoot()
    {
        var t = Make();
        t.OnEvent(Ev("SessionStart", cwd: @"C:\"));
        Assert.Equal("C:", (string?)t.Sessions()[0]!["project"]);
    }

    [Fact]
    public void DetailOneLineMax120()
    {
        var t = Make();
        t.OnEvent(Ev("PermissionRequest", tool: "Bash", input: new { command = "echo a\nb\r\nc " + new string('x', 200) }));
        var d = (string)t.Sessions()[0]!["detail"]!;
        Assert.Equal(120, d.Length);
        Assert.EndsWith("…", d);
        Assert.StartsWith("echo a b c ", d);
        t.OnEvent(Ev("PermissionRequest", tool: "WebFetch", input: new { url = "https://example.com" }));
        Assert.Equal("https://example.com", (string?)t.Sessions()[0]!["detail"]);
    }

    [Fact]
    public void SortedWaitingFirst()
    {
        var t = Make();
        t.OnEvent(Ev("PreToolUse", "work"));
        clock = clock.AddSeconds(1);
        t.OnEvent(Ev("Stop", "wait"));
        clock = clock.AddSeconds(1);
        t.OnEvent(Ev("PermissionRequest", "perm", tool: "Bash"));
        Assert.Equal(["perm", "wait", "work"], t.Sessions().Select(s => (string)s!["id"]!).ToArray());
    }

    [Fact]
    public void UnknownEventIgnored()
    {
        var t = Make();
        t.OnEvent(Ev("SomethingNew"));
        Assert.Empty(t.Sessions());
        t.OnEvent(Ev("Stop"));
        t.OnEvent(Ev("SomethingNew"));
        Assert.Equal("waiting", (string?)t.Sessions()[0]!["state"]);
        t.OnEvent([]);
        Assert.Single(t.Sessions());
    }
}

static class JsonExt
{
    public static JsonObject With(this JsonObject o, string k, string v) { o[k] = v; return o; }
}
