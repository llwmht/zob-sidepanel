using System.Globalization;
using System.Text.Json.Nodes;

namespace ZobAgent;

/// <summary>claude.usage in /state: the newer fresh percentage (probe, then claude-hud file), else local token
/// counts, else the newer stale percentage, else null.</summary>
public class UsageSources(UsageProbe probe, bool probeEnabled, UsageReader hud, TokenCounter tokens, Func<DateTime> now)
{
    static readonly TimeSpan ProbeFresh = TimeSpan.FromMinutes(30);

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
        if (tokens.Totals() is (var five, var seven))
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

    static JsonObject Percentages((string Source, DateTime At, JsonObject Usage, bool Fresh) f, bool stale) => new()
    {
        ["source"] = f.Source,
        ["fiveHour"] = f.Usage["fiveHour"]?.DeepClone(),
        ["sevenDay"] = f.Usage["sevenDay"]?.DeepClone(),
        ["updatedAt"] = f.At.ToUniversalTime().ToString("o"),
        ["stale"] = stale,
    };
}
