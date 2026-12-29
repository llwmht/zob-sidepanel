using System.Text.Json.Nodes;

namespace ZobAgent;

/// <summary>Claude Code sessions as seen through hook events; a session silent for 30 minutes drops off,
/// or for 12 hours while it waits for a permission: Claude Code sends nothing more until the user answers.</summary>
public class SessionTracker(Func<DateTime> now)
{
    const int MaxDetail = 120;
    static readonly TimeSpan Silence = TimeSpan.FromMinutes(30), PermissionSilence = TimeSpan.FromHours(12);
    static readonly string[] Order = ["permission", "waiting", "working"];
    readonly object gate = new();
    readonly Dictionary<string, Session> sessions = [];

    class Session
    {
        public string Project = "", State = "waiting", Tool = "", Detail = "";
        public DateTime Since, LastEvent;
    }

    public void OnEvent(JsonObject p)
    {
        if (Str(p, "session_id") is not { Length: > 0 } id || Str(p, "hook_event_name") is not { } ev) return;
        lock (gate)
        {
            Prune();
            if (ev == "SessionEnd") { sessions.Remove(id); return; }
            string? state = ev switch
            {
                "SessionStart" or "Stop" => "waiting",
                "UserPromptSubmit" or "PreToolUse" or "PostToolUse" => "working",
                "PermissionRequest" => "permission",
                "Notification" => Str(p, "notification_type") switch { "permission_prompt" => "permission", "idle_prompt" => "waiting", _ => null },
                _ => null,
            };
            var known = sessions.TryGetValue(id, out var s);
            // An unknown event is ignored; an unknown notification only counts as a sign of life for a known session.
            if (state == null && (!known || ev != "Notification")) return;
            var t = now().ToUniversalTime();
            if (!known) sessions[id] = s = new Session { Since = t, State = state ?? "waiting" };
            s!.LastEvent = t;
            if (Str(p, "cwd") is { } cwd) s.Project = ProjectOf(cwd);
            if (state == null) return;
            if (s.State != state) { s.State = state; s.Since = t; }
            // Tool and detail belong to a permission wait only.
            if (state != "permission") { s.Tool = ""; s.Detail = ""; }
            else if (ev == "PermissionRequest") { s.Tool = Str(p, "tool_name") ?? ""; s.Detail = DetailOf(p["tool_input"] as JsonObject); }
        }
    }

    public JsonArray Sessions()
    {
        lock (gate)
        {
            Prune();
            return new JsonArray(sessions.Select(kv => (id: kv.Key, s: kv.Value))
                .OrderBy(x => Array.IndexOf(Order, x.s.State)).ThenBy(x => x.s.Since)
                .Select(x => (JsonNode)new JsonObject
                {
                    ["id"] = x.id,
                    ["project"] = x.s.Project,
                    ["state"] = x.s.State,
                    ["tool"] = x.s.Tool.Length > 0 ? x.s.Tool : null,
                    ["detail"] = x.s.Detail.Length > 0 ? x.s.Detail : null,
                    ["since"] = x.s.Since.ToString("o"),
                }).ToArray());
        }
    }

    void Prune()
    {
        var t = now().ToUniversalTime();
        foreach (var k in sessions.Where(kv => t - kv.Value.LastEvent >= (kv.Value.State == "permission" ? PermissionSilence : Silence)).Select(kv => kv.Key).ToList()) sessions.Remove(k);
    }

    static string? Str(JsonObject o, string key) => o[key] is JsonValue v && v.TryGetValue<string>(out var s) ? s : null;

    static string ProjectOf(string cwd) => cwd.TrimEnd('\\', '/').Split('\\', '/')[^1];

    static string DetailOf(JsonObject? input)
    {
        var d = (input == null ? null : Str(input, "command") ?? Str(input, "file_path") ?? Str(input, "url")) ?? "";
        d = d.Replace("\r\n", " ").Replace('\n', ' ').Replace('\r', ' ');
        return d.Length > MaxDetail ? d[..(MaxDetail - 1)] + "…" : d;
    }
}
