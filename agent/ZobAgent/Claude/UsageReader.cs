using System.Globalization;
using System.Text.Json.Nodes;

namespace ZobAgent;

/// <summary>Reads the usage snapshot a status line (e.g. claude-hud) writes: {updated_at, five_hour: {used_percentage, resets_at}, seven_day: {...}}.</summary>
public class UsageReader(string path, Func<DateTime> now)
{
    static readonly TimeSpan Stale = TimeSpan.FromMinutes(10);

    public JsonObject? Usage()
    {
        try
        {
            if (!File.Exists(path) || JsonNode.Parse(File.ReadAllText(path)) is not JsonObject root) return null;
            var five = Window(root["five_hour"]);
            var seven = Window(root["seven_day"]);
            if (five == null && seven == null) return null;
            var updated = ParseDate(root["updated_at"]) ?? File.GetLastWriteTimeUtc(path);
            return new JsonObject
            {
                ["fiveHour"] = five,
                ["sevenDay"] = seven,
                ["updatedAt"] = updated.ToString("o"),
                ["stale"] = now().ToUniversalTime() - updated > Stale,
            };
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or System.Text.Json.JsonException or InvalidOperationException) { return null; }
    }

    static JsonObject? Window(JsonNode? n)
    {
        if (n is not JsonObject o || o["used_percentage"] is not JsonValue v || !v.TryGetValue<double>(out var pct) || !double.IsFinite(pct)) return null;
        return new JsonObject
        {
            ["percent"] = (int)Math.Round(Math.Clamp(pct, 0, 100)),
            ["resetsAt"] = ParseDate(o["resets_at"])?.ToString("o"),
        };
    }

    // ISO 8601 string, or epoch seconds / milliseconds.
    static DateTime? ParseDate(JsonNode? n)
    {
        if (n is not JsonValue v) return null;
        if (v.TryGetValue<double>(out var d))
        {
            var ms = d > 1e12 ? d : d * 1000;
            return ms > 0 && ms < 253402300800000 /* year 10000: DateTimeOffset throws */ ? DateTimeOffset.FromUnixTimeMilliseconds((long)ms).UtcDateTime : null;
        }
        return v.TryGetValue<string>(out var s) && DateTimeOffset.TryParse(s, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var t)
            ? t.UtcDateTime : null;
    }
}
