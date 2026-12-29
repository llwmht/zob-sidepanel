using System.Diagnostics;
using System.Text.Json.Nodes;

namespace ZobAgent;

/// <summary>Runs `claude -p` hidden, at most every 30 min (up to 4 h after failures in a row) while a Claude Code widget is on screen, and reads the
/// usage windows from its rate_limit_event. Fable runs when its last attempt is 2 h old, whatever that gave; Haiku otherwise.
/// The run delegate gets the arguments and is injected (tests never start claude).</summary>
public class UsageProbe(Func<DateTime> now, Func<string, CancellationToken, Task<string>> run, Action<string> log)
{
    public const string Fable = "claude-fable-5-2", FableKey = "seven_day_overage_included";

    // No user settings (hooks, plugins), no saved session, no MCP servers; checked on Claude Code 2.1.322.
    public static string Args(string model) => $"-p ok --output-format stream-json --verbose --model {model} --setting-sources project,local --no-session-persistence --strict-mcp-config";
    static readonly TimeSpan FableEvery = TimeSpan.FromHours(2), Interval = TimeSpan.FromMinutes(30), ShownWithin = TimeSpan.FromMinutes(2), Timeout = TimeSpan.FromSeconds(60);

    readonly object gate = new();
    DateTime? lastAttempt;
    bool inFlight, failureLogged;
    DateTime? lastFableAttempt; // with or without a Fable window in the answer
    int failures; // in a row
    (DateTime At, JsonObject Usage)? lastSuccess;
    (DateTime At, JsonObject Window)? lastFable;
    JsonObject? lastResult;

    /// <summary>The last successful reading; the usage object is shared, callers copy it.</summary>
    public (DateTime At, JsonObject Usage)? LastSuccess { get { lock (gate) return lastSuccess; } }

    /// <summary>{at, ok, text} of the last attempt, for the settings page.</summary>
    public JsonObject? LastResult { get { lock (gate) return (JsonObject?)lastResult?.DeepClone(); } }

    /// <summary>The Fable window of the last reading that had one; shared, callers copy it.</summary>
    public (DateTime At, JsonObject Window)? LastFable { get { lock (gate) return lastFable; } }

    public void MaybeRun(bool enabled, DateTime? claudeShownAt)
    {
        string model;
        lock (gate)
        {
            var t = now();
            if (!enabled || claudeShownAt is not { } shown || t - shown > ShownWithin || inFlight) return;
            // Each run can cost a request: after a third failure in a row wait 1 h, then 2 h, then 4 h.
            if (lastAttempt is { } last && t - last < Interval * (1 << Math.Clamp(failures - 2, 0, 3))) return;
            lastAttempt = t;
            inFlight = true;
            model = lastFableAttempt is not { } lf || t - lf >= FableEvery ? Fable : "haiku"; // the first after a start too
            if (model == Fable) lastFableAttempt = t;
        }
        _ = Probe(model);
    }

    async Task Probe(string model)
    {
        string? error = null;
        JsonObject? usage = null;
        try
        {
            using var cts = new CancellationTokenSource(Timeout);
            var output = await run(Args(model), cts.Token).WaitAsync(cts.Token);
            usage = Parse(output);
            if (usage == null) error = "no rate_limit_event in the output";
        }
        catch (OperationCanceledException) { error = "timed out after 60 s"; }
        catch (Exception e) { error = e.Message; }
        lock (gate)
        {
            var t = now();
            inFlight = false;
            if (usage != null)
            {
                lastSuccess = (t, usage);
                if (usage["windows"]!.AsArray().FirstOrDefault(w => (string?)w!["key"] == FableKey) is JsonObject f) lastFable = (t, f);
                failureLogged = false;
            }
            failures = usage != null ? 0 : failures + 1;
            lastResult = new JsonObject { ["at"] = t.ToString("o"), ["ok"] = usage != null, ["text"] = usage != null ? Text(usage) : error };
            if (usage != null || failureLogged) return;
            failureLogged = true;
        }
        log($"{DateTime.Now:o} usage probe: {error}");
    }

    static string Text(JsonObject u) => string.Join(" · ",
        new[] { ("5 h", u["fiveHour"]), ("week", u["sevenDay"]), ("Fable", u["windows"]!.AsArray().FirstOrDefault(w => (string?)w!["key"] == FableKey)) }.Where(w => w.Item2 != null).Select(w => $"{w.Item1} {w.Item2!["percent"]}%"));

    /// <summary>{fiveHour: {percent, resetsAt}, sevenDay, windows: [{key, percent, resetsAt}] (every window, in
    /// Claude's order)} from the last rate_limit_event line, or null.</summary>
    public static JsonObject? Parse(string output)
    {
        JsonObject? windows = null;
        foreach (var line in output.Split('\n'))
        {
            if (!line.Contains("rate_limit_event")) continue;
            try
            {
                if (JsonNode.Parse(line) is JsonObject o && o["type"] is JsonValue t && t.TryGetValue<string>(out var type) &&
                    type == "rate_limit_event" && o["rate_limit_info"]?["unifiedWindows"] is JsonObject w)
                    windows = w;
            }
            catch (Exception e) when (e is System.Text.Json.JsonException or InvalidOperationException) { }
        }
        if (windows == null) return null;
        var five = Window(windows["five_hour"]);
        var seven = Window(windows["seven_day"]);
        if (five == null && seven == null) return null;
        var all = new JsonArray();
        foreach (var (key, n) in windows)
            if (Window(n) is { } w) { w.Insert(0, "key", key); all.Add(w); }
        return new JsonObject { ["fiveHour"] = five, ["sevenDay"] = seven, ["windows"] = all };
    }

    static JsonObject? Window(JsonNode? n)
    {
        if (n is not JsonObject o || o["utilization"] is not JsonValue v || !v.TryGetValue<double>(out var u) || !double.IsFinite(u)) return null;
        return new JsonObject
        {
            ["percent"] = (int)Math.Round(Math.Clamp(u * 100, 0, 100)),
            ["resetsAt"] = o["resetsAt"] is JsonValue r && r.TryGetValue<long>(out var s) && s > 0
                ? DateTimeOffset.FromUnixTimeSeconds(s).UtcDateTime.ToString("o") : null,
        };
    }

    /// <summary>The real run: claude.exe in an empty folder, hidden, as the logged-in user.</summary>
    public static Func<string, CancellationToken, Task<string>> Claude(bool elevated, string dataDir) => (args, ct) => Task.Run(async () =>
    {
        var exe = (Environment.GetEnvironmentVariable("PATH") ?? "").Split(Path.PathSeparator, StringSplitOptions.RemoveEmptyEntries)
            .Select(d => Path.Join(d.Trim('"'), "claude.exe"))
            .Append(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".local", "bin", "claude.exe"))
            .FirstOrDefault(f => Path.IsPathFullyQualified(f) && File.Exists(f)) ?? throw new InvalidOperationException("claude not found");
        // A fixed name: Claude Code keeps a per-folder memory leftover, so one folder, not one per run.
        var dir = Path.Combine(Path.GetTempPath(), "zob-agent-probe");
        Directory.CreateDirectory(dir);
        return elevated ? await ThroughExplorer(exe, args, dir, dataDir, ct) : await Direct(exe, args, dir, ct);
    }, ct);

    static async Task<string> Direct(string exe, string args, string dir, CancellationToken ct)
    {
        using var p = Process.Start(new ProcessStartInfo(exe, args)
        {
            UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = dir,
            RedirectStandardOutput = true, RedirectStandardInput = true,
        })!;
        p.StandardInput.Close(); // claude -p would otherwise wait for piped input
        try
        {
            var output = await p.StandardOutput.ReadToEndAsync(ct);
            await p.WaitForExitAsync(ct);
            return output;
        }
        catch (OperationCanceledException)
        {
            try { p.Kill(true); } catch (Exception) { }
            throw;
        }
    }

    // An elevated agent must not start claude elevated: Explorer starts cmd as the desktop user, cmd writes a file.
    static async Task<string> ThroughExplorer(string exe, string args, string dir, string dataDir, CancellationToken ct)
    {
        var file = Path.Combine(dataDir, "usage-probe.jsonl");
        File.Delete(file); // a leftover must not pass for this run's answer
        WindowsActions.ShellExecuteThroughExplorer("cmd.exe", $"/c \"\"{exe}\" {args} > \"{file}\" 2>nul\"", dir, 0 /* SW_HIDE */);
        // shortcut: a hung probe started this way is not killed (the agent holds no handle); upgrade if it happens.
        try
        {
            while (true)
            {
                await Task.Delay(500, ct);
                if (!File.Exists(file)) continue;
                string text;
                using (var s = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
                    text = await new StreamReader(s).ReadToEndAsync(ct);
                if (text.Split('\n').Any(l => l.Contains("\"type\":\"result\""))) return text;
            }
        }
        finally
        {
            try { File.Delete(file); } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        }
    }
}
