using System.Text.Json.Serialization;
using System.Windows.Forms;

namespace ZobAgent;

public record Macro(string Id, string Name, string Icon, string Kind, string? Path = null, string? Args = null,
    string? Url = null, string? Combo = null, string? DeviceName = null, string? DeviceName2 = null)
{
    public static readonly IReadOnlySet<string> Kinds = new HashSet<string>
        { "program", "url", "keys", "lock", "sleep", "restart", "shutdown", "screensOff", "micToggle", "audioOutput", "audioSwitch" };

    [JsonIgnore] public bool Confirm => Kind is "sleep" or "restart" or "shutdown";
}

/// <summary>Parses "Ctrl+Shift+M": any of Ctrl, Shift, Alt, Win, then exactly one key named like System.Windows.Forms.Keys (digits as 0–9).</summary>
public static class KeyCombo
{
    static readonly Dictionary<string, Keys> Modifiers = new(StringComparer.OrdinalIgnoreCase)
        { ["Ctrl"] = Keys.ControlKey, ["Control"] = Keys.ControlKey, ["Shift"] = Keys.ShiftKey, ["Alt"] = Keys.Menu, ["Win"] = Keys.LWin };

    /// <summary>Virtual-key codes in press order (modifiers first), or null when the combo does not parse.</summary>
    public static ushort[]? Parse(string? combo)
    {
        if (string.IsNullOrWhiteSpace(combo)) return null;
        var parts = combo.Split('+', StringSplitOptions.TrimEntries);
        var keys = new List<ushort>();
        foreach (var m in parts[..^1])
        {
            if (!Modifiers.TryGetValue(m, out var k) || keys.Contains((ushort)k)) return null;
            keys.Add((ushort)k);
        }
        var last = parts[^1];
        if (last.Length == 1 && char.IsAsciiDigit(last[0])) last = "D" + last;
        // Enum.TryParse also accepts numbers and comma lists: require a plain name.
        if (last.Length == 0 || !char.IsAsciiLetter(last[0]) || !last.All(char.IsAsciiLetterOrDigit)
            || !Enum.TryParse<Keys>(last, true, out var key) || key is < Keys.Back or > Keys.OemClear // no mouse buttons or flag values
            || Modifiers.ContainsValue(key)) return null;
        keys.Add((ushort)key);
        return [.. keys];
    }
}
