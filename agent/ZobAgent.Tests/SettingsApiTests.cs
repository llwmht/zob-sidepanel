using System.Net;
using System.Text;
using System.Text.Json.Nodes;
using ZobAgent;

namespace ZobAgent.Tests;

public class SettingsApiTests : IDisposable
{
    const string Secret = "settings-secret";
    readonly string dir = Directory.CreateTempSubdirectory("zob-settings-").FullName;
    readonly MacroStore macros;
    readonly DeviceStore devices;
    readonly LoopbackServer server;
    readonly HttpClient http;
    readonly List<string> logged = [];
    AgentConfig config = new(new string('a', 32), "TEST-PC", 8771, @"C:\x\zob-usage.json");

    public SettingsApiTests()
    {
        macros = new MacroStore(Path.Combine(dir, "macros.json"));
        devices = new DeviceStore(Path.Combine(dir, "devices.json"));
        var api = new SettingsApi(Secret, macros, devices, () => config, c => config = c,
            claudeSettingsPath: Path.Combine(dir, "claude-settings.json"), installPath: Path.Combine(dir, "zob-agent.exe"),
            installed: false, admin: false, cpuTempC: () => null, audioOutputs: () => ["Speakers"], log: logged.Add);
        server = LoopbackServer.Start(0, "hook-secret", Path.Combine(dir, "hook.secret"), new SessionTracker(() => DateTime.UtcNow), api.Map);
        http = new HttpClient { BaseAddress = new Uri($"http://127.0.0.1:{server.Port}") };
    }

    public void Dispose()
    {
        http.Dispose();
        server.Stop();
        try { Directory.Delete(dir, true); } catch (IOException) { }
    }

    Task<HttpResponseMessage> Send(HttpMethod m, string path, string? secret, string? body = null)
    {
        var r = new HttpRequestMessage(m, path) { Content = body == null ? null : new StringContent(body, Encoding.UTF8, "application/json") };
        if (secret != null) r.Headers.Add(SettingsApi.SecretHeader, secret);
        return http.SendAsync(r);
    }

    [Fact]
    public async Task SettingsWithoutSecretIs403()
    {
        Assert.Equal(HttpStatusCode.Forbidden, (await http.GetAsync("/settings/")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await http.GetAsync("/settings/?s=wrong")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await Send(HttpMethod.Get, "/settings/api/state", null)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await Send(HttpMethod.Get, "/settings/api/state", "wrong")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await Send(HttpMethod.Get, "/settings/nothing-here", null)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await Send(HttpMethod.Post, "/settings/api/hooks/install", null)).StatusCode);
        Assert.False(File.Exists(Path.Combine(dir, "claude-settings.json")));

        var page = await http.GetAsync("/settings/?s=" + Secret);
        Assert.Equal(HttpStatusCode.OK, page.StatusCode);
        Assert.Contains("externalUsageWritePath", await page.Content.ReadAsStringAsync());
        Assert.Equal("no-referrer", page.Headers.GetValues("Referrer-Policy").Single());

        var state = await Send(HttpMethod.Get, "/settings/api/state", Secret);
        Assert.Equal(HttpStatusCode.OK, state.StatusCode);
        var o = JsonNode.Parse(await state.Content.ReadAsStringAsync())!;
        Assert.Equal("TEST-PC", (string)o["pcName"]!);
        Assert.Equal("Speakers", (string)o["audioOutputs"]![0]!);
    }

    [Fact]
    public async Task EverySettingsRouteWithoutSecretIs403()
    {
        devices.Add("tablet");
        var id = devices.List()[0].Id;
        const string macrosBody = """{"macros":[{"id":"x","name":"A","icon":"lock","kind":"lock"}]}""";
        const string configBody = """{"pcName":"OTHER","usagePath":"C:\\y.json"}""";
        (HttpMethod, string, string?)[] routes =
        [
            (HttpMethod.Get, "/settings/", null), (HttpMethod.Get, "/settings", null), (HttpMethod.Get, "/settings/api/state", null),
            (HttpMethod.Put, "/settings/api/macros", macrosBody), (HttpMethod.Put, "/settings/api/config", configBody),
            (HttpMethod.Delete, "/settings/api/devices/" + id, null),
            (HttpMethod.Post, "/settings/api/hooks/install", null), (HttpMethod.Post, "/settings/api/hooks/remove", null),
            (HttpMethod.Get, "/settings/nothing-here", null),
        ];
        foreach (var (m, path, body) in routes)
            foreach (var secret in new[] { null, "wrong" })
            {
                var r = await Send(m, path, secret, body);
                Assert.True(r.StatusCode == HttpStatusCode.Forbidden, $"{m} {path} with {secret ?? "no secret"}: {r.StatusCode}");
            }
        Assert.Empty(macros.List());
        Assert.Equal("TEST-PC", config.PcName);
        Assert.Single(devices.List());
        Assert.False(File.Exists(Path.Combine(dir, "claude-settings.json")));
    }

    [Fact]
    public async Task SettingsPutMacrosRejectsInvalid()
    {
        var exe = typeof(SettingsApiTests).Assembly.Location;
        macros.Save([new Macro("keep", "Keep", "app", "lock")]);
        var body = new JsonObject
        {
            ["macros"] = new JsonArray(
                new JsonObject { ["id"] = "a", ["name"] = "Ok", ["icon"] = "app", ["kind"] = "program", ["path"] = exe },
                new JsonObject { ["id"] = "b", ["name"] = "Site", ["icon"] = "web", ["kind"] = "url", ["url"] = "file:///C:/x" },
                new JsonObject { ["id"] = "c", ["name"] = "", ["icon"] = "keys", ["kind"] = "lock" },
                new JsonObject { ["id"] = "d", ["name"] = "Keys", ["icon"] = "keys", ["kind"] = "keys", ["combo"] = "Ctrl+Nope" }),
        }.ToJsonString();
        var r = await Send(HttpMethod.Put, "/settings/api/macros", Secret, body);
        Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
        var errors = JsonNode.Parse(await r.Content.ReadAsStringAsync())!["errors"]!.AsArray()
            .Select(e => ((int)e!["index"]!, (string)e["field"]!)).ToList();
        Assert.Equal([(1, "url"), (2, "name"), (3, "combo")], errors);
        Assert.Equal("keep", Assert.Single(macros.List()).Id);

        // Duplicate ids are refused too.
        body = """{"macros":[{"id":"x","name":"A","icon":"lock","kind":"lock"},{"id":"x","name":"B","icon":"lock","kind":"lock"}]}""";
        r = await Send(HttpMethod.Put, "/settings/api/macros", Secret, body);
        Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
        Assert.Equal("keep", Assert.Single(macros.List()).Id);

        body = """{"macros":[{"id":"x","name":"A","icon":"lock","kind":"lock"}]}""";
        r = await Send(HttpMethod.Put, "/settings/api/macros", Secret, body);
        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        Assert.Equal("x", Assert.Single(macros.List()).Id);
    }

    [Fact]
    public async Task SettingsPutConfigUsageProbe()
    {
        var r = await Send(HttpMethod.Put, "/settings/api/config", Secret, """{"pcName":"PC","usagePath":"C:\\u.json","usageProbe":"no"}""");
        Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
        Assert.NotNull(JsonNode.Parse(await r.Content.ReadAsStringAsync())!["errors"]!["usageProbe"]);
        Assert.True(config.UsageProbe);

        r = await Send(HttpMethod.Put, "/settings/api/config", Secret, """{"pcName":"PC","usagePath":"C:\\u.json","usageProbe":false}""");
        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        Assert.False(config.UsageProbe);
        var state = JsonNode.Parse(await (await Send(HttpMethod.Get, "/settings/api/state", Secret)).Content.ReadAsStringAsync())!;
        Assert.False((bool)state["usageProbe"]!);
    }

    [Fact]
    public async Task RevokeDeviceRemovesIt()
    {
        devices.Add("tablet A");
        var keepToken = devices.Add("tablet B");
        var a = devices.List().Single(d => d.Name == "tablet A");
        Assert.Equal(HttpStatusCode.Forbidden, (await Send(HttpMethod.Delete, "/settings/api/devices/" + a.Id, null)).StatusCode);
        Assert.Equal(2, devices.List().Count);

        var r = await Send(HttpMethod.Delete, "/settings/api/devices/" + a.Id, Secret);
        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        Assert.Equal("tablet B", Assert.Single(devices.List()).Name);
        Assert.Equal("tablet B", devices.NameFor(keepToken));

        var state = JsonNode.Parse(await (await Send(HttpMethod.Get, "/settings/api/state", Secret)).Content.ReadAsStringAsync())!;
        Assert.Equal("tablet B", (string)Assert.Single(state["devices"]!.AsArray())!["name"]!);
        Assert.Contains(logged, l => l.EndsWith("device revoked: tablet A"));
    }

    [Fact]
    public async Task HooksInstallRefusedUntilTheAgentIsInstalled()
    {
        var claude = Path.Combine(dir, "claude-settings.json");
        var r = JsonNode.Parse(await (await Send(HttpMethod.Post, "/settings/api/hooks/install", Secret)).Content.ReadAsStringAsync())!;
        Assert.False((bool)r["ok"]!);
        Assert.Contains("Install the agent first", (string)r["error"]!);
        Assert.False(File.Exists(claude));

        File.WriteAllText(Path.Combine(dir, "zob-agent.exe"), "");
        r = JsonNode.Parse(await (await Send(HttpMethod.Post, "/settings/api/hooks/install", Secret)).Content.ReadAsStringAsync())!;
        Assert.True((bool)r["ok"]!);
        Assert.True(HooksInstaller.IsInstalled(claude));
    }
}
