using System.Net;
using System.Reflection;
using System.Security.Cryptography.X509Certificates;
using System.Security.Principal;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace ZobAgent;

public sealed class LanServer
{
    const int MaxBody = 4096;
    static readonly HashSet<string> Routes = ["GET /pair", "POST /pair", "GET /state", "POST /action", "GET /media/cover"];
    static readonly string Version = Assembly.GetExecutingAssembly().GetName().Version?.ToString(3) ?? "0";

    WebApplication? app;

    public int Port { get; private set; }

    // bind: production listens on every interface; tests pass loopback (and cfg.Port 0 for a free port).
    // log gets one line per pairing attempt: device name and address, never the code or the token.
    public static LanServer Start(AgentConfig cfg, X509Certificate2 cert, PairingWindow window, DeviceStore devices,
        ISnapshotSource snapshots, IActionHandler actions, ICoverSource covers, IPAddress? bind = null, Action<string>? log = null)
    {
        var s = new LanServer();
        s.Run(cfg, cert, window, devices, snapshots, actions, covers, bind ?? IPAddress.Any, log ?? (_ => { }));
        return s;
    }

    /// <summary>Control characters replaced, so a name sent over the LAN cannot forge log lines.</summary>
    internal static string Printable(string s) => string.Concat(s.Select(ch => char.IsControl(ch) ? '?' : ch));

    static bool IsAdmin
    {
        get
        {
            using var id = WindowsIdentity.GetCurrent();
            return new WindowsPrincipal(id).IsInRole(WindowsBuiltInRole.Administrator);
        }
    }

    // null means the response status is already set (400 malformed, 413 too large).
    internal static async Task<JsonObject?> ReadObject(HttpContext c)
    {
        try
        {
            if (await JsonNode.ParseAsync(c.Request.Body, documentOptions: new JsonDocumentOptions { AllowDuplicateProperties = false }) is JsonObject o) return o;
        }
        catch (BadHttpRequestException e) when (e.StatusCode == 413) { c.Response.StatusCode = 413; return null; }
        catch (Exception e) when (e is JsonException or InvalidOperationException) { }
        c.Response.StatusCode = 400;
        return null;
    }

    void Run(AgentConfig cfg, X509Certificate2 cert, PairingWindow window, DeviceStore devices,
        ISnapshotSource snapshots, IActionHandler actions, ICoverSource covers, IPAddress bind, Action<string> log)
    {
        var b = WebApplication.CreateSlimBuilder();
        b.Logging.ClearProviders();
        b.WebHost.ConfigureKestrel(k =>
        {
            k.AddServerHeader = false;
            k.Limits.MaxRequestBodySize = MaxBody;
            k.Listen(bind, cfg.Port, o => o.UseHttps(cert));
        });
        var a = b.Build();

        // Only the five routes exist; size cap first, then the bearer check (not for /pair).
        a.Use(async (c, next) =>
        {
            var path = c.Request.Path.Value ?? "";
            if (!Routes.Contains($"{c.Request.Method} {path}")) { c.Response.StatusCode = 404; return; }
            if (c.Request.ContentLength > MaxBody) { c.Response.StatusCode = 413; return; }
            c.Features.Get<IHttpMaxRequestBodySizeFeature>()!.MaxRequestBodySize = MaxBody;
            if (path != "/pair")
            {
                var h = c.Request.Headers.Authorization.ToString();
                var name = h.StartsWith("Bearer ", StringComparison.Ordinal) ? devices.NameFor(h[7..]) : null;
                if (name == null) { c.Response.StatusCode = 401; return; }
                c.Items["device"] = name;
            }
            await next();
        });

        a.MapGet("/pair", () =>
            window.Nonce is { } n ? Results.Json(new { nonce = Convert.ToBase64String(n) }) : Results.NotFound());

        a.MapPost("/pair", async (HttpContext c) =>
        {
            var ip = c.Connection.RemoteIpAddress?.ToString();
            void Log(string what) => log($"{DateTime.Now:o} pairing: {what}");
            var closed = $"attempt from {ip} while the window is closed";
            if (window.Nonce == null) { Log(closed); return Results.NotFound(); }
            if (await ReadObject(c) is not { } body) return Results.Empty;
            if (body["code"] is not JsonValue cv || !cv.TryGetValue<string>(out var code) ||
                body["deviceName"] is not JsonValue nv || !nv.TryGetValue<string>(out var dev) ||
                dev.Length is 0 or > 64) return Results.BadRequest();
            switch (window.TryPair(code))
            {
                case PairResult.Closed: Log(closed); return Results.NotFound();
                case PairResult.Wrong: Log($"wrong code from {Printable(dev)} at {ip}"); return Results.Json(new { error = "Wrong code" }, statusCode: 403);
            }
            Log($"paired {Printable(dev)} from {ip}");
            return Results.Json(new { token = devices.Add(dev), agentId = cfg.AgentId, name = cfg.PcName });
        });

        a.MapGet("/state", (HttpContext c) =>
        {
            var o = snapshots.Snapshot(c.Request.Query["claude"] == "1"); // the tablet shows a Claude Code widget
            o["agent"] = new JsonObject { ["id"] = cfg.AgentId, ["name"] = cfg.PcName, ["version"] = Version, ["admin"] = IsAdmin };
            return Results.Content(o.ToJsonString(), "application/json");
        });

        a.MapPost("/action", async (HttpContext c) =>
        {
            if (await ReadObject(c) is not { } body) return Results.Empty;
            var r = actions.Handle(body, (string)c.Items["device"]!);
            return Results.Json(r.Ok ? new JsonObject { ["ok"] = true } : new JsonObject { ["ok"] = false, ["error"] = r.Error });
        });

        a.MapGet("/media/cover", (HttpContext c) =>
            covers.Cover(c.Request.Query["v"].ToString()) is { } cv ? Results.Bytes(cv.Bytes, cv.ContentType) : Results.NotFound());

        a.Start();
        Port = new Uri(a.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()!.Addresses.First()).Port;
        app = a;
    }

    public void Stop()
    {
        app?.StopAsync().GetAwaiter().GetResult();
        app?.DisposeAsync().AsTask().GetAwaiter().GetResult();
        app = null;
    }
}
