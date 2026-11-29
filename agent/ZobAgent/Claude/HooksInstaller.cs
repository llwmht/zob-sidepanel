using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace ZobAgent;

public record InstallResult(bool Ok, string? Error = null);

/// <summary>
/// Adds or removes our hooks in Claude Code's settings.json. Ours are recognised by their command alone
/// (no marker key: Claude Code validates its settings). Anything unexpected is refused without writing.
/// </summary>
public static class HooksInstaller
{
    static readonly string[] Events = ["SessionStart", "UserPromptSubmit", "PreToolUse", "PostToolUse", "PermissionRequest", "Notification", "Stop", "SessionEnd"];
    const string OurSuffix = "zob-agent.exe\" hook";
    static readonly JsonSerializerOptions Out = new() { WriteIndented = true, Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    public static InstallResult Install(string settingsPath, string exePath)
    {
        // Forward slashes: Claude Code runs hook commands through Git Bash on Windows.
        var command = "\"" + exePath.Replace('\\', '/') + "\" hook";
        return Edit(settingsPath, root =>
        {
            if (root["hooks"] is not JsonObject hooks) root["hooks"] = hooks = [];
            Strip(hooks);
            foreach (var ev in Events)
            {
                if (hooks[ev] is not JsonArray groups) hooks[ev] = groups = [];
                groups.Add(new JsonObject { ["hooks"] = new JsonArray(new JsonObject { ["type"] = "command", ["command"] = command, ["timeout"] = 2 }) });
            }
        });
    }

    public static InstallResult Remove(string settingsPath) => Edit(settingsPath, root =>
    {
        if (root["hooks"] is JsonObject hooks && Strip(hooks) && hooks.Count == 0) root.Remove("hooks");
    });

    public static bool IsInstalled(string settingsPath)
    {
        try
        {
            if (!File.Exists(settingsPath) || Parse(File.ReadAllText(settingsPath)) is not { } root || !Valid(root)) return false;
            return root["hooks"] is JsonObject hooks && Events.All(ev =>
                hooks[ev] is JsonArray groups && groups.Any(g => g is JsonObject o && o["hooks"] is JsonArray hs && hs.Any(IsOurs)));
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return false; }
    }

    static InstallResult Edit(string path, Action<JsonObject> change)
    {
        try
        {
            var text = File.Exists(path) ? File.ReadAllText(path) : null;
            var root = text == null ? new JsonObject() : Parse(text);
            if (root == null) return new(false, "settings.json is not valid JSON (comments and duplicate keys are not allowed); nothing changed.");
            if (!Valid(root)) return new(false, "settings.json has an unexpected \"hooks\" layout; nothing changed.");
            var before = root.DeepClone();
            change(root);
            if (JsonNode.DeepEquals(before, root)) return new(true);
            Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(path))!);
            if (text != null) File.Copy(path, path + ".zob-backup", true);
            var tmp = path + ".zob-tmp";
            File.WriteAllText(tmp, root.ToJsonString(Out));
            File.Move(tmp, path, true);
            return new(true);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return new(false, e.Message); }
    }

    static JsonObject? Parse(string text)
    {
        try { return JsonNode.Parse(text, documentOptions: new JsonDocumentOptions { AllowDuplicateProperties = false }) as JsonObject; }
        catch (JsonException) { return null; }
    }

    static bool Valid(JsonObject root) =>
        root["hooks"] switch
        {
            null => true,
            JsonObject hooks => Events.All(ev => hooks[ev] is null or JsonArray),
            _ => false,
        };

    static bool IsOurs(JsonNode? hook) =>
        hook is JsonObject h && h["command"] is JsonValue v && v.TryGetValue<string>(out var c) && c.EndsWith(OurSuffix, StringComparison.Ordinal);

    // Removes our hook entries; a group or event array goes only when our removal emptied it. True if anything was removed.
    static bool Strip(JsonObject hooks)
    {
        var any = false;
        foreach (var ev in hooks.Select(kv => kv.Key).ToList())
        {
            if (hooks[ev] is not JsonArray groups) continue;
            var removedHere = false;
            for (var i = groups.Count - 1; i >= 0; i--)
            {
                if (groups[i] is not JsonObject g || g["hooks"] is not JsonArray hs) continue;
                var before = hs.Count;
                for (var j = hs.Count - 1; j >= 0; j--) if (IsOurs(hs[j])) hs.RemoveAt(j);
                if (hs.Count == before) continue;
                removedHere = true;
                if (hs.Count == 0) groups.RemoveAt(i);
            }
            if (removedHere && groups.Count == 0) hooks.Remove(ev);
            any |= removedHere;
        }
        return any;
    }
}
