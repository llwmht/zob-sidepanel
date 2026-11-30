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
    volatile object? latest; // boxed (long, long), or null: read by /state without the lock
    int counting;

    /// <summary>For /state: the last computed totals, never waiting. Starts a background count when none runs
    /// (Totals recomputes at most every 60 s), so counting happens only while /state is polled.</summary>
    public (long fiveHour, long sevenDay)? Latest()
    {
        if (Interlocked.Exchange(ref counting, 1) == 0)
            Task.Run(() =>
            {
                try { latest = Totals(); }
                catch (Exception) { } // keep the last totals; tried again on the next poll
                finally { Volatile.Write(ref counting, 0); }
            });
        return latest is ValueTuple<long, long> l ? l : null;
    }

    /// <summary>Counts now (at most every 60 s, cached in between); blocks while a count runs.</summary>
    public virtual (long fiveHour, long sevenDay)? Totals()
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
        foreach (var path in Directory.EnumerateFiles(projectsDir, "*.jsonl", new EnumerationOptions { RecurseSubdirectories = true, IgnoreInaccessible = true }))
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

    // 1 MB chunks; a line split across chunks waits in `partial`. Offset moves past complete lines only.
    static void Read(string path, FileState f, DateTime t)
    {
        using var s = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
        s.Position = f.Offset;
        var buf = new byte[1 << 20];
        var partial = new MemoryStream();
        int n;
        while ((n = s.Read(buf, 0, buf.Length)) > 0)
        {
            var start = 0;
            for (int nl; (nl = Array.IndexOf(buf, (byte)'\n', start, n - start)) >= 0; start = nl + 1)
            {
                partial.Write(buf, start, nl - start);
                var line = Encoding.UTF8.GetString(partial.GetBuffer(), 0, (int)partial.Length);
                var lineStart = f.Offset;
                f.Offset += partial.Length + 1;
                partial.SetLength(0);
                Line(line, $"{path}#{lineStart}", f, t);
            }
            partial.Write(buf, start, n - start);
        }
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
