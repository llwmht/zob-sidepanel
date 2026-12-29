using System.Globalization;
using System.Text.Json.Nodes;

namespace ZobAgent;

/// <summary>claude.usage in /state: the newer fresh percentage (probe, then claude-hud file), else local token
/// counts, else the newer stale percentage, else null.</summary>
public class UsageSources(UsageProbe probe, bool probeEnabled, UsageReader hud, TokenCounter tokens, Func<DateTime> now)
{
    // Longer than the 30 min between probes: the next one starts only once the widget is back on screen, then takes a while.
    static readonly TimeSpan ProbeFresh = TimeSpan.FromMinutes(45), FableStale = TimeSpan.FromHours(4), FableKept = TimeSpan.FromHours(24);

    /// <summary>Called on every /state with the last time a tablet showed the Claude Code widget.</summary>
    public void Shown(DateTime? claudeShownAt) => probe.MaybeRun(probeEnabled, claudeShownAt);

    public JsonObject? Usage()
    {
        var t = now();
        var found = new List<(string Source, DateTime At, JsonObject Usage, bool Fresh)>();
        if (probe.LastSuccess is { } p) found.Add(("probe", p.At, p.Usage, t - p.At <= ProbeFresh));
        if (hud.Usage() is { } h && DateTime.TryParse((string?)h["updatedAt"], CultureInfo.InvariantCulture, DateTimeStyles.AdjustToUniversal, out var hAt))
            found.Add(("hud", hAt, h, h["stale"]?.GetValue<bool>() == false));

        // Fresh first, then the newer: a fresh probe beats a newer but stale hud file.
        var best = found.OrderByDescending(f => f.Fresh).ThenByDescending(f => f.At).FirstOrDefault();
        if (best.Usage != null && best.Fresh) return Percentages(best, false);
        if (tokens.Latest() is (var five, var seven))
            return new JsonObject
            {
                ["source"] = "tokens",
                ["fiveHour"] = new JsonObject { ["tokens"] = five },
                ["sevenDay"] = new JsonObject { ["tokens"] = seven },
                ["updatedAt"] = t.ToUniversalTime().ToString("o"),
                ["stale"] = false,
            };
        return best.Usage != null ? Percentages(best, true) : null;
    }

    JsonObject Percentages((string Source, DateTime At, JsonObject Usage, bool Fresh) f, bool stale)
    {
        var u = new JsonObject
        {
            ["source"] = f.Source,
            ["fiveHour"] = f.Usage["fiveHour"]?.DeepClone(),
            ["sevenDay"] = f.Usage["sevenDay"]?.DeepClone(),
            ["updatedAt"] = f.At.ToUniversalTime().ToString("o"),
            ["stale"] = stale,
        };
        if (f.Source == "tokens") return u;
        // The hud file has no windows: build them from its two limits.
        if (f.Usage["windows"]?.DeepClone() is not JsonArray windows)
        {
            windows = [];
            foreach (var (key, n) in new[] { ("five_hour", f.Usage["fiveHour"]), ("seven_day", f.Usage["sevenDay"]) })
                if (n is JsonObject o) windows.Add(new JsonObject { ["key"] = key, ["percent"] = o["percent"]?.DeepClone(), ["resetsAt"] = o["resetsAt"]?.DeepClone() });
        }
        // A reading without the Fable window gets the one from the last Fable probe, with its own age.
        if (!windows.Any(w => (string?)w!["key"] == UsageProbe.FableKey) && probe.LastFable is { } fable && now() - fable.At <= FableKept)
        {
            var w = (JsonObject)fable.Window.DeepClone();
            w["updatedAt"] = fable.At.ToUniversalTime().ToString("o");
            // Old, or its window has reset since: the percentage no longer holds.
            w["stale"] = now() - fable.At >= FableStale || DateTime.TryParse((string?)w["resetsAt"], CultureInfo.InvariantCulture, DateTimeStyles.AdjustToUniversal, out var r) && r <= now();
            windows.Add(w);
        }
        u["windows"] = windows;
        return u;
    }
}
