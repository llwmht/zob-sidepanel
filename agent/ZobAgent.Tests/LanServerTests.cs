using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using System.Text.Json.Nodes;
using ZobAgent;

namespace ZobAgent.Tests;

public class LanServerTests : IDisposable
{
    class Fakes : ISnapshotSource, IActionHandler, ICoverSource
    {
        public JsonObject? LastAction;
        public string? LastDevice;
        public bool? ClaudeShown;
        public JsonObject Snapshot(bool claudeShown)
        {
            ClaudeShown = claudeShown;
            return new() { ["stats"] = null, ["mic"] = new JsonObject { ["muted"] = false } };
        }
        public ActionResult Handle(JsonObject action, string deviceName) { LastAction = action; LastDevice = deviceName; return new(true, null); }
        public (byte[] Bytes, string ContentType)? Cover(string version) => version == "abc" ? ([1, 2, 3], "image/png") : null;
    }

    readonly string dir = Path.Combine(Path.GetTempPath(), "zob-test-" + Guid.NewGuid().ToString("N"));
    readonly Fakes fakes = new();
    readonly PairingWindow window = new(() => DateTime.UtcNow, n => RandomNumberGenerator.GetBytes(n));
    readonly DeviceStore devices;
    readonly X509Certificate2 cert;
    readonly LanServer server;
    readonly HttpClient http;
    readonly System.Collections.Concurrent.ConcurrentQueue<string> logged = new();

    public LanServerTests()
    {
        devices = new DeviceStore(Path.Combine(dir, "devices.json"));
        cert = CertStore.LoadOrCreate(dir);
        var cfg = new AgentConfig(new string('a', 32), "TEST-PC", 0);
        server = LanServer.Start(cfg, cert, window, devices, fakes, fakes, fakes, IPAddress.Loopback, logged.Enqueue);
        http = new HttpClient(new HttpClientHandler { ServerCertificateCustomValidationCallback = (_, _, _, _) => true })
        { BaseAddress = new Uri($"https://127.0.0.1:{server.Port}") };
    }

    public void Dispose()
    {
        http.Dispose();
        server.Stop();
        cert.Dispose();
        try { Directory.Delete(dir, true); } catch (IOException) { }
    }

    HttpRequestMessage Req(HttpMethod m, string path, string? token, HttpContent? body = null) =>
        new(m, path) { Content = body, Headers = { Authorization = token == null ? null : new AuthenticationHeaderValue("Bearer", token) } };

    static StringContent Json(string s) => new(s, Encoding.UTF8, "application/json");

    [Fact]
    public async Task StateWithoutTokenIs401()
    {
        var r = await http.GetAsync("/state");
        Assert.Equal(HttpStatusCode.Unauthorized, r.StatusCode);
        Assert.Equal("", await r.Content.ReadAsStringAsync());
        r = await http.SendAsync(Req(HttpMethod.Get, "/state", "wrong"));
        Assert.Equal(HttpStatusCode.Unauthorized, r.StatusCode);
    }

    [Fact]
    public async Task StateWithTokenReturnsSnapshot()
    {
        var token = devices.Add("tablet");
        var r = await http.SendAsync(Req(HttpMethod.Get, "/state", token));
        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        var o = JsonNode.Parse(await r.Content.ReadAsStringAsync())!;
        Assert.False((bool)o["mic"]!["muted"]!);
        Assert.Equal("TEST-PC", (string)o["agent"]!["name"]!);
        Assert.Equal(new string('a', 32), (string)o["agent"]!["id"]!);
        Assert.Equal("1.1.0", (string)o["agent"]!["version"]!);
        Assert.NotNull(o["agent"]!["admin"]);
    }

    [Fact]
    public async Task StateQueryClaudeMarksShown()
    {
        var token = devices.Add("tablet");
        await http.SendAsync(Req(HttpMethod.Get, "/state?claude=1", token));
        Assert.True(fakes.ClaudeShown);
        foreach (var q in new[] { "", "?claude=0", "?other=1" })
        {
            await http.SendAsync(Req(HttpMethod.Get, "/state" + q, token));
            Assert.False(fakes.ClaudeShown);
        }
    }

    [Fact]
    public async Task UnknownPathIs404()
    {
        var token = devices.Add("tablet");
        Assert.Equal(HttpStatusCode.NotFound, (await http.GetAsync("/nope")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await http.SendAsync(Req(HttpMethod.Get, "/settings", token))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await http.SendAsync(Req(HttpMethod.Post, "/state", token, Json("{}")))).StatusCode);
    }

    [Fact]
    public async Task BodyOver4KbIs413()
    {
        var token = devices.Add("tablet");
        var big = Json("{\"type\":\"" + new string('x', 5000) + "\"}");
        Assert.Equal(HttpStatusCode.RequestEntityTooLarge, (await http.SendAsync(Req(HttpMethod.Post, "/action", token, big))).StatusCode);
    }

    [Fact]
    public async Task PairGetIs404WhenClosed() =>
        Assert.Equal(HttpStatusCode.NotFound, (await http.GetAsync("/pair")).StatusCode);

    [Fact]
    public async Task PairFlowReturnsToken()
    {
        var code = window.Open(cert.RawData);
        var nonce = Convert.FromBase64String((string)(await http.GetFromJsonAsync<JsonObject>("/pair"))!["nonce"]!);
        Assert.StartsWith(PairingCode.Compute(cert.RawData, nonce) + "-", code);
        var r = await http.PostAsync("/pair", Json($"{{\"code\":\"{code}\",\"deviceName\":\"Tab\"}}"));
        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        var o = JsonNode.Parse(await r.Content.ReadAsStringAsync())!;
        Assert.Equal("TEST-PC", (string)o["name"]!);
        Assert.Equal(new string('a', 32), (string)o["agentId"]!);
        var s = await http.SendAsync(Req(HttpMethod.Get, "/state", (string)o["token"]!));
        Assert.Equal(HttpStatusCode.OK, s.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await http.GetAsync("/pair")).StatusCode); // window closed after success
        var line = Assert.Single(logged);
        Assert.EndsWith("pairing: paired Tab from 127.0.0.1", line);
        Assert.DoesNotContain(code, line);
        Assert.DoesNotContain((string)o["token"]!, line);
    }

    [Fact]
    public async Task PairNeedsTheWholeCode()
    {
        var code = window.Open(cert.RawData);
        var answer = (await http.GetFromJsonAsync<JsonObject>("/pair"))!;
        Assert.Equal("nonce", Assert.Single(answer).Key); // the last group is never sent
        var part = PairingCode.Compute(cert.RawData, Convert.FromBase64String((string)answer["nonce"]!));
        var r = await http.PostAsync("/pair", Json($"{{\"code\":\"{part}\",\"deviceName\":\"Tab\"}}"));
        Assert.Equal(HttpStatusCode.Forbidden, r.StatusCode);
        Assert.Empty(devices.List());
        r = await http.PostAsync("/pair", Json($"{{\"code\":\"{code}\",\"deviceName\":\"Tab\"}}"));
        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
    }

    [Fact]
    public async Task PairWrongCodeIs403()
    {
        window.Open(cert.RawData);
        var r = await http.PostAsync("/pair", Json("{\"code\":\"AAAAA-AAAAA\",\"deviceName\":\"Tab\"}"));
        Assert.Equal(HttpStatusCode.Forbidden, r.StatusCode);
        Assert.Equal("Wrong code", (string)JsonNode.Parse(await r.Content.ReadAsStringAsync())!["error"]!);
        var line = Assert.Single(logged);
        Assert.EndsWith("pairing: wrong code from Tab at 127.0.0.1", line);
        Assert.DoesNotContain("AAAAA", line);
    }

    [Fact]
    public async Task PairLogKeepsTheDeviceNameOnOneLine()
    {
        window.Open(cert.RawData);
        await http.PostAsync("/pair", Json("{\"code\":\"AAAAA-AAAAA\",\"deviceName\":\"Tab\\nfake line\"}"));
        Assert.EndsWith("wrong code from Tab?fake line at 127.0.0.1", Assert.Single(logged));
    }

    [Fact]
    public async Task PairPostIs404WhenClosed()
    {
        Assert.Equal(HttpStatusCode.NotFound, (await http.PostAsync("/pair", Json("{\"code\":\"x\",\"deviceName\":\"Tab\"}"))).StatusCode);
        Assert.EndsWith("pairing: attempt from 127.0.0.1 while the window is closed", Assert.Single(logged));
    }

    [Fact]
    public async Task ActionPassesDeviceName()
    {
        var token = devices.Add("Kitchen tablet");
        var r = await http.SendAsync(Req(HttpMethod.Post, "/action", token, Json("{\"type\":\"media\",\"action\":\"next\"}")));
        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        Assert.Equal("{\"ok\":true}", await r.Content.ReadAsStringAsync());
        Assert.Equal("Kitchen tablet", fakes.LastDevice);
        Assert.Equal("media", (string)fakes.LastAction!["type"]!);
    }

    [Fact]
    public async Task MalformedJsonIs400()
    {
        var token = devices.Add("tablet");
        foreach (var bad in new[] { "{not json", "[1]", "", "{\"type\":\"a\",\"type\":\"b\"}" })
            Assert.Equal(HttpStatusCode.BadRequest, (await http.SendAsync(Req(HttpMethod.Post, "/action", token, Json(bad)))).StatusCode);
        window.Open(cert.RawData);
        Assert.Equal(HttpStatusCode.BadRequest, (await http.PostAsync("/pair", Json("{\"code\":5}"))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await http.PostAsync("/pair", Json("{\"code\":\"a\",\"code\":\"b\",\"deviceName\":\"T\"}"))).StatusCode);
    }

    [Fact]
    public async Task CoverNeedsTokenAndReturnsBytes()
    {
        Assert.Equal(HttpStatusCode.Unauthorized, (await http.GetAsync("/media/cover?v=abc")).StatusCode);
        var token = devices.Add("tablet");
        var r = await http.SendAsync(Req(HttpMethod.Get, "/media/cover?v=abc", token));
        Assert.Equal("image/png", r.Content.Headers.ContentType!.MediaType);
        Assert.Equal(new byte[] { 1, 2, 3 }, await r.Content.ReadAsByteArrayAsync());
        Assert.Equal(HttpStatusCode.NotFound, (await http.SendAsync(Req(HttpMethod.Get, "/media/cover?v=zzz", token))).StatusCode);
    }

    [Fact]
    public void CertStoreReturnsSameCertOnNextRun()
    {
        using var again = CertStore.LoadOrCreate(dir);
        Assert.Equal(cert.Thumbprint, again.Thumbprint);
        CertStore.Reset(dir);
        using var fresh = CertStore.LoadOrCreate(dir);
        Assert.NotEqual(cert.Thumbprint, fresh.Thumbprint);
    }
}
