using System.Globalization;
using System.Text;
using System.Text.Json.Nodes;

namespace ZobAgent;

/// <summary>Tokens of the assistant messages in the Claude Code session logs (CLI and desktop app) over the last
/// 5 hours and 7 days: input + output + cache creation, cache reads excluded. Each file is read incrementally.</summary>
public class TokenCounter(string projectsDir, Func<DateTime> now)
{
    static readonly TimeSpan Week = TimeSpan.FromDays(7), FiveHours = TimeSpan.FromHours(5), Cache = TimeSpan.FromSeconds(60);

    sealed class FileState
    {
        public long Offset; // after the last complete line
        public readonly Dictionary<string, (DateTime At, long Tokens)> Messages = [];
    }

    readonly object gate = new();
    readonly Dictionary<string, FileState> files = [];
    DateTime? computedAt;
    (long, long)? cached;

    public (long fiveHour, long sevenDay)? Totals()
    {
        lock (gate)
        {
            var t = now();
            if (computedAt is { } at && t - at < Cache) return cached;
            computedAt = t;
            return cached = Compute(t);
        }
    }

    (long, long)? Compute(DateTime t)
    {
        if (!Directory.Exists(projectsDir)) { files.Clear(); return null; }
        var seen = new HashSet<string>();
        foreach (var path in Directory.EnumerateFiles(projectsDir, "*.jsonl", SearchOption.AllDirectories))
        {
            try
            {
                var info = new FileInfo(path);
                if (t - info.LastWriteTimeUtc > Week) continue;
                seen.Add(path);
                if (!files.TryGetValue(path, out var f) || info.Length < f.Offset) files[path] = f = new FileState();
                if (info.Length > f.Offset) Read(path, f, t);
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { } // next time
        }
        foreach (var gone in files.Keys.Where(k => !seen.Contains(k)).ToList()) files.Remove(gone);

        long five = 0, seven = 0;
        var counted = new HashSet<string>(); // a resumed session copies earlier messages into its new file
        foreach (var f in files.Values)
        {
            foreach (var old in f.Messages.Where(m => t - m.Value.At > Week).Select(m => m.Key).ToList()) f.Messages.Remove(old);
            foreach (var (id, (at, tokens)) in f.Messages)
            {
                if (!counted.Add(id)) continue;
                seven += tokens;
                if (t - at <= FiveHours) five += tokens;
            }
        }
        return seven == 0 ? null : (five, seven);
    }

    static void Read(string path, FileState f, DateTime t)
    {
        byte[] bytes;
        using (var s = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
        {
            s.Position = f.Offset;
            bytes = new byte[s.Length - f.Offset];
            bytes = bytes[..s.ReadAtLeast(bytes, bytes.Length, throwOnEndOfStream: false)];
        }
        var end = Array.LastIndexOf(bytes, (byte)'\n');
        if (end < 0) return; // no complete line yet
        var start = 0;
        while (start <= end)
        {
            var nl = Array.IndexOf(bytes, (byte)'\n', start);
            Line(Encoding.UTF8.GetString(bytes, start, nl - start), $"{path}#{f.Offset + start}", f, t);
            start = nl + 1;
        }
        f.Offset += end + 1;
    }

    static void Line(string line, string fallbackId, FileState f, DateTime t)
    {
        if (!line.Contains("\"assistant\"")) return;
        try
        {
            if (JsonNode.Parse(line) is not JsonObject o || (o["type"] as JsonValue)?.GetValue<string>() != "assistant") return;
            if (o["timestamp"] is not JsonValue ts || !DateTimeOffset.TryParse(ts.GetValue<string>(), CultureInfo.InvariantCulture,
                    DateTimeStyles.AssumeUniversal, out var at) || t - at.UtcDateTime > Week) return;
            if (o["message"] is not JsonObject m || m["usage"] is not JsonObject u) return;
            long N(string k) => u[k] is JsonValue v && v.TryGetValue<long>(out var n) ? n : 0;
            var id = m["id"] is JsonValue idv && idv.TryGetValue<string>(out var s) ? s : fallbackId;
            f.Messages[id] = (at.UtcDateTime, N("input_tokens") + N("output_tokens") + N("cache_creation_input_tokens"));
        }
        catch (Exception e) when (e is System.Text.Json.JsonException or InvalidOperationException or FormatException) { }
    }
}
