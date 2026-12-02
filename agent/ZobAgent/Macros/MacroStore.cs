using System.Text.Json;
using System.Text.Json.Nodes;

namespace ZobAgent;

/// <summary>macros.json in the agent data folder, in display order. Missing file = no macros; a corrupt file is moved to macros.json.bad.</summary>
public class MacroStore(string path)
{
    static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { WriteIndented = true };
    readonly object gate = new();

    public IReadOnlyList<Macro> List()
    {
        lock (gate)
        {
            if (!File.Exists(path)) return [];
            try { return JsonSerializer.Deserialize<List<Macro>>(File.ReadAllText(path), Json) ?? []; }
            catch (JsonException)
            {
                File.Move(path, path + ".bad", overwrite: true); // keep the original bytes
                return [];
            }
        }
    }

    /// <summary>Throws ArgumentException with the first validation error; nothing is written then.</summary>
    public void Save(IEnumerable<Macro> macros)
    {
        var all = macros.ToList();
        foreach (var m in all)
            if (Validate(m) is { } error) throw new ArgumentException($"{m.Name}: {error}");
        lock (gate)
        {
            Directory.CreateDirectory(System.IO.Path.GetDirectoryName(System.IO.Path.GetFullPath(path))!);
            var tmp = path + ".tmp";
            File.WriteAllText(tmp, JsonSerializer.Serialize(all, Json));
            File.Move(tmp, path, overwrite: true);
        }
    }

    public static string? Validate(Macro m)
    {
        if (string.IsNullOrWhiteSpace(m.Id)) return "Missing id";
        if (m.Name is null || m.Name.Trim().Length is < 1 or > 40) return "Name must be 1 to 40 characters";
        if (!Macro.Kinds.Contains(m.Kind)) return "Unknown macro type";
        return m.Kind switch
        {
            "program" when m.Path is null || !System.IO.Path.IsPathFullyQualified(m.Path) || !(File.Exists(m.Path) || Directory.Exists(m.Path))
                => "Path must be the full path of an existing file or folder",
            "url" when !Uri.TryCreate(m.Url, UriKind.Absolute, out var u) || u.Scheme is not ("http" or "https")
                => "URL must start with http:// or https://",
            "keys" when KeyCombo.Parse(m.Combo) is null => "Unknown key combination",
            "audioOutput" when string.IsNullOrWhiteSpace(m.DeviceName) => "Pick an output device",
            "audioSwitch" when string.IsNullOrWhiteSpace(m.DeviceName) || string.IsNullOrWhiteSpace(m.DeviceName2)
                || string.Equals(m.DeviceName.Trim(), m.DeviceName2.Trim(), StringComparison.OrdinalIgnoreCase) => "Pick two different output devices",
            _ => null,
        };
    }

    /// <summary>What crosses the wire: no paths, URLs, arguments or key combos.</summary>
    public JsonArray WireList() => new(List().Select(m => (JsonNode)new JsonObject
    {
        ["id"] = m.Id, ["name"] = m.Name, ["icon"] = m.Icon, ["confirm"] = m.Confirm, ["kind"] = m.Kind,
    }).ToArray());
}
