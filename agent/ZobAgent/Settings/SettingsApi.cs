using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;

namespace ZobAgent;

/// <summary>The settings page and its JSON API under /settings on the loopback listener. Every request needs the
/// per-run secret: `?s=` (the URL the tray opens) or the X-Zob-Settings header (the page's own calls).</summary>
public sealed class SettingsApi(string secret, MacroStore macros, DeviceStore devices,
    Func<AgentConfig> config, Action<AgentConfig> saveConfig, string claudeSettingsPath, string installPath,
    bool installed, bool admin, Func<double?> cpuTempC, Func<IReadOnlyList<string>> audioOutputs, Action<string>? log = null,
    Func<JsonObject?>? usageProbe = null)
{
    public const string SecretHeader = "X-Zob-Settings";
    static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);
    readonly byte[] expected = Encoding.UTF8.GetBytes(secret);

    bool Allowed(HttpRequest r)
    {
        var given = r.Headers[SecretHeader].ToString() is { Length: > 0 } h ? h : r.Query["s"].ToString();
        return given.Length > 0 && CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(given), expected);
    }

    static string Page()
    {
        using var s = typeof(SettingsApi).Assembly.GetManifestResourceStream("settings.html")!;
        return new StreamReader(s).ReadToEnd();
    }

    public void Map(WebApplication a)
    {
        // Middleware, not an endpoint filter: it covers every /settings path, whatever a handler binds as.
        a.Use(async (c, next) =>
        {
            if (!c.Request.Path.StartsWithSegments("/settings")) { await next(); return; }
            c.Response.Headers.CacheControl = "no-store";
            c.Response.Headers["Referrer-Policy"] = "no-referrer"; // the secret is in the page URL
            if (!Allowed(c.Request)) { c.Response.StatusCode = 403; return; }
            await next();
        });

        var g = a.MapGroup("/settings");

        g.MapGet("/", () => Results.Content(Page(), "text/html; charset=utf-8"));
        g.MapGet("/api/state", State);
        g.MapPut("/api/macros", PutMacros);
        g.MapPut("/api/config", PutConfig);
        g.MapDelete("/api/devices/{id}", (string id) =>
        {
            var name = devices.List().FirstOrDefault(d => d.Id == id)?.Name;
            devices.Revoke(id);
            if (name != null) log?.Invoke($"{DateTime.Now:o} device revoked: {LanServer.Printable(name)}");
            return Results.Json(new { ok = true });
        });
        // The hooks run the installed exe: without it every Claude Code event would run a missing file.
        g.MapPost("/api/hooks/install", () => File.Exists(installPath)
            ? Result(HooksInstaller.Install(claudeSettingsPath, installPath))
            : Result(new InstallResult(false, $"Install the agent first (tray menu, Install): the hooks run {installPath}.")));
        g.MapPost("/api/hooks/remove", () => Result(HooksInstaller.Remove(claudeSettingsPath)));
    }

    static IResult Result(InstallResult r) => Results.Json(new { ok = r.Ok, error = r.Error });

    static T? Safe<T>(Func<T> f, T? fallback = default)
    {
        try { return f(); }
        catch (Exception) { return fallback; }
    }

    IResult State()
    {
        var c = config();
        return Results.Json(new
        {
            pcName = c.PcName,
            usagePath = c.UsagePath,
            usageProbe = c.UsageProbe,
            lastProbe = Safe(() => usageProbe?.Invoke()),
            admin,
            installed,
            installPath,
            cpuTempC = Safe(cpuTempC),
            claudeSettingsPath,
            hooksInstalled = HooksInstaller.IsInstalled(claudeSettingsPath),
            devices = devices.List().Select(d => new { id = d.Id, name = d.Name, paired = d.Paired }),
            audioOutputs = Safe(audioOutputs, []),
            macros = macros.List(),
        }, Web);
    }

    static string FieldOf(Macro m, string error) => error switch
    {
        "Missing id" or "Duplicate id" => "id",
        "Unknown macro type" => "kind",
        _ when error.StartsWith("Name", StringComparison.Ordinal) => "name",
        _ => m.Kind switch
        {
            "program" => "path", "url" => "url", "keys" => "combo",
            "audioSwitch" when !string.IsNullOrWhiteSpace(m.DeviceName) => "deviceName2", _ => "deviceName",
        },
    };

    // HttpRequest, not HttpContext: a HttpContext -> Task method binds as a RequestDelegate and its IResult is dropped.
    async Task<IResult> PutMacros(HttpRequest req)
    {
        var c = req.HttpContext;
        if (await LanServer.ReadObject(c) is not { } body) return Results.Empty;
        List<Macro>? list;
        try { list = body["macros"]?.Deserialize<List<Macro>>(Web); }
        catch (JsonException) { list = null; }
        if (list == null || list.Any(m => m == null)) return Results.BadRequest();
        list = list.Select(m => m with { Icon = m.Icon ?? "" }).ToList();

        var errors = new List<object>();
        var seen = new HashSet<string>();
        for (var i = 0; i < list.Count; i++)
        {
            var m = list[i];
            var error = MacroStore.Validate(m) ?? (seen.Add(m.Id) ? null : "Duplicate id");
            if (error != null) errors.Add(new { index = i, field = FieldOf(m, error), error });
        }
        if (errors.Count > 0) return Results.Json(new { errors }, statusCode: 400);
        macros.Save(list);
        return Results.Json(new { ok = true });
    }

    async Task<IResult> PutConfig(HttpRequest req)
    {
        var c = req.HttpContext;
        if (await LanServer.ReadObject(c) is not { } body) return Results.Empty;
        string? Str(string k) => body[k] is JsonValue v && v.TryGetValue<string>(out var s) ? s.Trim() : null;
        var name = Str("pcName");
        var usage = Str("usagePath");
        bool? probe = body["usageProbe"] is null ? config().UsageProbe // older pages: keep the current value
            : body["usageProbe"] is JsonValue pv && pv.TryGetValue<bool>(out var pb) ? pb : null;
        var errors = new Dictionary<string, string>();
        // 63: one DNS label (the mDNS instance name).
        if (name is not { Length: >= 1 and <= 63 } || name.Any(char.IsControl)) errors["pcName"] = "Name must be 1 to 63 characters";
        if (usage == null || !Path.IsPathFullyQualified(usage)) errors["usagePath"] = "Must be a full path, e.g. C:\\Users\\you\\.claude\\zob-usage.json";
        if (probe == null) errors["usageProbe"] = "Must be true or false";
        if (errors.Count > 0) return Results.Json(new { errors }, statusCode: 400);
        saveConfig(config() with { PcName = name!, UsagePath = usage!, UsageProbe = probe!.Value });
        return Results.Json(new { ok = true });
    }
}
