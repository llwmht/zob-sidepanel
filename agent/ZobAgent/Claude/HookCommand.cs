using System.Net.Sockets;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace ZobAgent;

/// <summary>`zob-agent.exe hook`: forwards what the agent needs of one Claude Code hook payload to it. Never fails, never prints.</summary>
public static class HookCommand
{
    public const string Url = "http://127.0.0.1:8772/hook";
    public const string SecretHeader = "X-Zob-Secret";
    static readonly TimeSpan Budget = TimeSpan.FromSeconds(1);

    public static int Run(TextReader stdin, Func<string?> readSecret, HttpMessageHandler handler)
    {
        try
        {
            var cts = new CancellationTokenSource(Budget); // not disposed: Post may still hold its token after Wait gives up
            // Wait() also bounds a handler that ignores cancellation; the process exits right after anyway.
            Task.Run(() => Post(stdin, readSecret, handler, cts.Token)).Wait(Budget);
        }
        catch { }
        return 0;
    }

    // Windows retries a refused SYN for ~0.5 s; with no agent listening that would be the hook's whole cost.
    public static HttpMessageHandler CreateHandler() => new SocketsHttpHandler
    {
        UseProxy = false,
        ConnectTimeout = TimeSpan.FromMilliseconds(100),
        ConnectCallback = async (ctx, ct) =>
        {
            var s = new Socket(AddressFamily.InterNetwork, SocketType.Stream, ProtocolType.Tcp) { NoDelay = true };
            try
            {
                // SIO_TCP_INITIAL_RTO { Rtt = unspecified, MaxSynRetransmissions = TCP_INITIAL_RTO_NO_SYN_RETRANSMISSIONS }; optional
                try { s.IOControl(unchecked((int)0x98000011), [0xFF, 0xFF, 0xFE, 0x00], null); } catch (SocketException) { }
                await s.ConnectAsync(ctx.DnsEndPoint, ct);
                return new NetworkStream(s, ownsSocket: true);
            }
            catch { s.Dispose(); throw; }
        },
    };

    // What SessionTracker reads. Prompts and tool output stay in this process.
    static readonly string[] Fields = ["session_id", "hook_event_name", "notification_type", "cwd", "tool_name"], InputFields = ["command", "file_path", "url"];
    const int MaxInput = 500; // the panel shows the first 120 characters

    /// <summary>The payload with only the fields the agent uses; null when it is not a JSON object.</summary>
    public static string? Trim(string payload)
    {
        try
        {
            using var d = JsonDocument.Parse(payload);
            if (d.RootElement.ValueKind != JsonValueKind.Object) return null;
            var o = Pick(d.RootElement, Fields, int.MaxValue);
            if (d.RootElement.TryGetProperty("tool_input", out var i) && i.ValueKind == JsonValueKind.Object) o["tool_input"] = Pick(i, InputFields, MaxInput);
            return o.ToJsonString();
        }
        catch (JsonException) { return null; }
    }

    static JsonObject Pick(JsonElement from, string[] names, int max)
    {
        var o = new JsonObject();
        foreach (var n in names)
            if (from.TryGetProperty(n, out var v) && v.ValueKind == JsonValueKind.String && v.GetString() is { } s) o[n] = s.Length > max ? s[..max] : s;
        return o;
    }

    static async Task Post(TextReader stdin, Func<string?> readSecret, HttpMessageHandler handler, CancellationToken ct)
    {
        try
        {
            if (Trim(await stdin.ReadToEndAsync(ct)) is not { } body) return;
            if (readSecret() is not { Length: > 0 } secret) return;
            using var http = new HttpClient(handler, disposeHandler: false) { Timeout = Budget };
            using var req = new HttpRequestMessage(HttpMethod.Post, Url) { Content = new StringContent(body, Encoding.UTF8, "application/json") };
            req.Headers.Add(SecretHeader, secret);
            using var _ = await http.SendAsync(req, ct);
        }
        catch { }
    }
}
