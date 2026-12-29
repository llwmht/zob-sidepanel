using System.Diagnostics;
using System.Net;
using System.Text;
using System.Text.Json.Nodes;
using ZobAgent;

namespace ZobAgent.Tests;

public class HookCommandTests
{
    class Handler(Func<HttpRequestMessage, CancellationToken, Task<HttpResponseMessage>> f) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct) => f(r, ct);
    }

    static (int Code, string Out, TimeSpan Took) RunHook(string stdin, Func<string?> secret, HttpMessageHandler h)
    {
        var o = Console.Out;
        var w = new StringWriter();
        Console.SetOut(w);
        try
        {
            var sw = Stopwatch.StartNew();
            var code = HookCommand.Run(new StringReader(stdin), secret, h);
            return (code, w.ToString(), sw.Elapsed);
        }
        finally { Console.SetOut(o); }
    }

    const string Payload = """{"session_id":"s1","hook_event_name":"Stop","cwd":"C:\\x\\proj"}""";

    [Fact]
    public void HookExitsZeroWhenAgentDown()
    {
        var r = RunHook(Payload, () => "sec", new Handler((_, _) => throw new HttpRequestException("refused")));
        Assert.Equal(0, r.Code);
        Assert.Equal("", r.Out);
        Assert.True(r.Took < TimeSpan.FromSeconds(1.5), r.Took.ToString());

        // A handler that hangs and ignores cancellation still lets the hook exit in time.
        r = RunHook(Payload, () => "sec", new Handler((_, _) => new TaskCompletionSource<HttpResponseMessage>().Task));
        Assert.Equal(0, r.Code);
        Assert.Equal("", r.Out);
        Assert.True(r.Took < TimeSpan.FromSeconds(1.5), r.Took.ToString());
    }

    [Fact]
    public void HookExitsZeroOnGarbageStdin()
    {
        var r = RunHook("\u0000not json{{", () => "sec", new Handler((_, _) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.BadRequest))));
        Assert.Equal(0, r.Code);
        Assert.Equal("", r.Out);
        r = RunHook(Payload, () => throw new FileNotFoundException(), new Handler((_, _) => throw new InvalidOperationException()));
        Assert.Equal(0, r.Code);
    }

    [Fact]
    public void HookPostsPayloadWithSecret()
    {
        HttpRequestMessage? seen = null;
        string? body = null;
        var full = """{"session_id":"s1","hook_event_name":"PostToolUse","cwd":"C:\\x\\proj","prompt":"private text","tool_name":"Bash","tool_input":{"command":"ls","content":"private file"},"tool_response":{"stdout":"private output"}}""";
        var r = RunHook(full, () => "sec123", new Handler(async (req, _) =>
        {
            seen = req;
            body = await req.Content!.ReadAsStringAsync();
            return new HttpResponseMessage(HttpStatusCode.NoContent);
        }));
        Assert.Equal(0, r.Code);
        Assert.Equal(HttpMethod.Post, seen!.Method);
        Assert.Equal("http://127.0.0.1:8772/hook", seen.RequestUri!.ToString());
        Assert.Equal("sec123", seen.Headers.GetValues("X-Zob-Secret").Single());
        Assert.Equal("""{"session_id":"s1","hook_event_name":"PostToolUse","cwd":"C:\\x\\proj","tool_name":"Bash","tool_input":{"command":"ls"}}""", body);
    }

    [Theory]
    [InlineData("hook-notification-idle.json")]
    [InlineData("hook-permission-request.json")]
    [InlineData("hook-post-tool-use.json")]
    [InlineData("hook-session-end.json")]
    public void TrimmedPayloadGivesTheSameSession(string sample)
    {
        static string After(string payload)
        {
            var t = new SessionTracker(() => DateTime.UnixEpoch);
            t.OnEvent((JsonObject)JsonNode.Parse(payload)!);
            return t.Sessions().ToJsonString();
        }
        var full = File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "samples", sample));
        Assert.Equal(After(full), After(HookCommand.Trim(full)!));
    }

    [Fact]
    public void LongCommandIsCutAndOddPayloadsAreNotSent()
    {
        Assert.True(HookCommand.Trim("{\"tool_input\":{\"command\":\"" + new string('a', 100_000) + "\"}}")!.Length < 1000);
        Assert.Null(HookCommand.Trim("[1]"));
        Assert.Null(HookCommand.Trim("not json"));
    }

    [Fact]
    public void HookSkipsPostWithoutSecret()
    {
        var called = false;
        var r = RunHook(Payload, () => null, new Handler((_, _) => { called = true; return Task.FromResult(new HttpResponseMessage()); }));
        Assert.Equal(0, r.Code);
        Assert.False(called);
    }
}

public class LoopbackServerTests : IDisposable
{
    readonly string dir = Path.Combine(Path.GetTempPath(), "zob-test-" + Guid.NewGuid().ToString("N"));
    readonly SessionTracker tracker = new(() => DateTime.UtcNow);
    readonly LoopbackServer server;
    readonly HttpClient http;

    public LoopbackServerTests()
    {
        server = LoopbackServer.Start(0, "good-secret", Path.Combine(dir, "hook.secret"), tracker);
        http = new HttpClient { BaseAddress = new Uri($"http://127.0.0.1:{server.Port}") };
    }

    public void Dispose()
    {
        http.Dispose();
        server.Stop();
        try { Directory.Delete(dir, true); } catch (IOException) { }
    }

    Task<HttpResponseMessage> Post(string body, string? secret)
    {
        var m = new HttpRequestMessage(HttpMethod.Post, "/hook") { Content = new StringContent(body, Encoding.UTF8, "application/json") };
        if (secret != null) m.Headers.Add("X-Zob-Secret", secret);
        return http.SendAsync(m);
    }

    static string WithPadding(string id, int n) => "{\"session_id\":\"" + id + "\",\"hook_event_name\":\"Stop\",\"x\":\"" + new string('a', n) + "\"}";

    const string Payload = """{"session_id":"s1","hook_event_name":"UserPromptSubmit","cwd":"C:\\x\\proj"}""";

    [Fact]
    public void EmptySecretRefused() =>
        Assert.ThrowsAny<ArgumentException>(() => LoopbackServer.Start(0, "", Path.Combine(dir, "x.secret"), tracker));

    [Fact]
    public void SecretFileWritten() => Assert.Equal("good-secret", File.ReadAllText(Path.Combine(dir, "hook.secret")));

    [Fact]
    public async Task GoodEventReachesTracker()
    {
        var r = await Post(Payload, "good-secret");
        Assert.True(r.IsSuccessStatusCode, r.StatusCode.ToString());
        var s = Assert.Single(tracker.Sessions());
        Assert.Equal("proj", (string)s!["project"]!);
        Assert.Equal("working", (string)s["state"]!);
    }

    [Fact]
    public async Task MissingOrWrongSecretIs403()
    {
        Assert.Equal(HttpStatusCode.Forbidden, (await Post(Payload, null)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await Post(Payload, "bad")).StatusCode);
        Assert.Empty(tracker.Sessions());
    }

    [Fact]
    public async Task BadBodies()
    {
        Assert.Equal(HttpStatusCode.BadRequest, (await Post("""{"session_id":"a","session_id":"b","hook_event_name":"Stop"}""", "good-secret")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Post("garbage", "good-secret")).StatusCode);
        Assert.True((await Post(WithPadding("s2", 70_000), "good-secret")).IsSuccessStatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await http.GetAsync("/settings")).StatusCode);
        // Last: Kestrel drops the connection after refusing an oversized body.
        Assert.Equal(HttpStatusCode.RequestEntityTooLarge, (await Post(WithPadding("s1", 17 * 1024 * 1024), "good-secret")).StatusCode);
    }

    [Fact]
    public async Task LargePostToolUseEndsPermissionWait()
    {
        Assert.True((await Post("""{"session_id":"s1","hook_event_name":"PermissionRequest","tool_name":"Bash","tool_input":{"command":"ls"}}""", "good-secret")).IsSuccessStatusCode);
        Assert.Equal("permission", (string)tracker.Sessions().Single()!["state"]!);
        var big = "{\"session_id\":\"s1\",\"hook_event_name\":\"PostToolUse\",\"tool_response\":{\"stdout\":\"" + new string('a', 1024 * 1024) + "\"}}";
        Assert.True((await Post(big, "good-secret")).IsSuccessStatusCode);
        Assert.Equal("working", (string)tracker.Sessions().Single()!["state"]!);
    }
}
