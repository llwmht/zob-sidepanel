using System.Net;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace ZobAgent;

/// <summary>HTTP on 127.0.0.1 only: `POST /hook` from `zob-agent.exe hook`; other routes and middleware come from <c>routes</c> (settings page, quit).</summary>
public sealed class LoopbackServer
{
    const int MaxBody = 64 * 1024; // default for every route but /hook
    const int MaxHookBody = 16 * 1024 * 1024; // PostToolUse carries tool_response (large Read / Bash output)

    WebApplication? app;

    public int Port { get; private set; }

    // port 0 picks a free port (tests); routes registers extra endpoints and middleware before the server starts.
    public static LoopbackServer Start(int port, string hookSecret, string secretFile, SessionTracker tracker,
        Action<WebApplication>? routes = null)
    {
        ArgumentException.ThrowIfNullOrEmpty(hookSecret); // a missing header reads as ""
        var s = new LoopbackServer();
        s.Run(port, Encoding.UTF8.GetBytes(hookSecret), tracker, routes);
        // After the bind: if 8772 is taken, a running agent's secret must not be overwritten.
        Directory.CreateDirectory(Path.GetDirectoryName(secretFile)!);
        File.WriteAllText(secretFile, hookSecret);
        return s;
    }

    void Run(int port, byte[] secret, SessionTracker tracker, Action<WebApplication>? routes)
    {
        var b = WebApplication.CreateSlimBuilder();
        b.Logging.ClearProviders();
        b.WebHost.ConfigureKestrel(k =>
        {
            k.AddServerHeader = false;
            k.Limits.MaxRequestBodySize = MaxBody;
            k.Listen(IPAddress.Loopback, port);
        });
        var a = b.Build();

        a.MapPost("/hook", async (HttpContext c) =>
        {
            var given = Encoding.UTF8.GetBytes(c.Request.Headers[HookCommand.SecretHeader].ToString());
            if (!CryptographicOperations.FixedTimeEquals(given, secret)) return Results.StatusCode(403);
            // Raised only once the caller is known to be our hook.
            if (c.Request.ContentLength > MaxHookBody) return Results.StatusCode(413);
            c.Features.Get<IHttpMaxRequestBodySizeFeature>()!.MaxRequestBodySize = MaxHookBody;
            if (await LanServer.ReadObject(c) is not { } body) return Results.Empty;
            tracker.OnEvent(body);
            return Results.NoContent();
        });
        routes?.Invoke(a);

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
