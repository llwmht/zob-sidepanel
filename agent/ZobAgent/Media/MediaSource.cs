using System.Security.Cryptography;
using System.Text.Json.Nodes;
using Windows.Media.Control;

namespace ZobAgent;

/// <summary>What Windows' media panel shows (WinRT GSMTC). Each Json() starts one refresh and waits for it at most
/// 200 ms, otherwise it answers with the last result. The cover is read only when the track changes.</summary>
public class MediaSource : ICoverSource
{
    static readonly TimeSpan Wait = TimeSpan.FromMilliseconds(200);
    const int MaxCover = 4 << 20;
    readonly object gate = new();
    Task<GlobalSystemMediaTransportControlsSessionManager>? manager;
    Task? refreshing;
    JsonObject? cached;
    string? trackKey, coverVersion, coverType;
    byte[]? coverBytes;

    Task<GlobalSystemMediaTransportControlsSessionManager> Manager()
    {
        lock (gate)
        {
            if (manager is not { IsFaulted: false, IsCanceled: false }) manager = GlobalSystemMediaTransportControlsSessionManager.RequestAsync().AsTask();
            return manager;
        }
    }

    public virtual JsonObject? Json()
    {
        Task t;
        lock (gate)
        {
            if (refreshing is not { IsCompleted: false }) refreshing = Task.Run(Refresh);
            t = refreshing;
        }
        try { t.Wait(Wait); } catch (AggregateException) { }
        lock (gate) return (JsonObject?)cached?.DeepClone();
    }

    async Task Refresh()
    {
        JsonObject? json = null;
        try
        {
            if ((await Manager()).GetCurrentSession() is { } s)
            {
                var props = await s.TryGetMediaPropertiesAsync();
                var play = s.GetPlaybackInfo();
                var tl = s.GetTimelineProperties();
                var playing = play.PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing;
                var duration = tl.EndTime - tl.StartTime;
                var pos = Position(tl.Position - tl.StartTime, duration, playing, DateTimeOffset.Now - tl.LastUpdatedTime);
                var app = AppName(s.SourceAppUserModelId);
                await UpdateCover($"{app}\n{props.Title}\n{props.Artist}\n{props.AlbumTitle}", props);
                json = new JsonObject
                {
                    ["app"] = app,
                    ["title"] = props.Title,
                    ["artist"] = props.Artist,
                    ["album"] = props.AlbumTitle,
                    ["playing"] = playing,
                    ["positionMs"] = (long)pos.TotalMilliseconds,
                    ["durationMs"] = (long)duration.TotalMilliseconds,
                    ["coverVersion"] = coverVersion,
                    ["canPrevious"] = play.Controls.IsPreviousEnabled,
                    ["canNext"] = play.Controls.IsNextEnabled,
                };
            }
        }
        catch (Exception) { } // no media API (or the session vanished mid-read): no media
        lock (gate) cached = json;
    }

    /// <summary>Timeline events are sparse: extrapolate while playing, but only with a known duration (no timeline = 0).</summary>
    public static TimeSpan Position(TimeSpan reported, TimeSpan duration, bool playing, TimeSpan sinceUpdate)
    {
        if (duration <= TimeSpan.Zero) return TimeSpan.Zero;
        var pos = playing ? reported + sinceUpdate : reported;
        return pos < TimeSpan.Zero ? TimeSpan.Zero : pos > duration ? duration : pos;
    }

    // shortcut: "Spotify.exe" → "Spotify", "pkg_hash!App" → "App"; a real display name needs the package or exe metadata.
    static string AppName(string aumid)
    {
        var a = aumid[(aumid.LastIndexOf('!') + 1)..];
        return a.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) ? a[..^4] : a;
    }

    async Task UpdateCover(string key, GlobalSystemMediaTransportControlsSessionMediaProperties props)
    {
        if (key == trackKey) return;
        byte[]? bytes = null; string? type = null;
        try
        {
            if (props.Thumbnail != null)
            {
                var read = props.Thumbnail.OpenReadAsync().AsTask();
                if (await Task.WhenAny(read, Task.Delay(1000)) == read)
                {
                    using var s = read.Result;
                    if (s.Size is > 0 and <= MaxCover)
                    {
                        using var ms = new MemoryStream();
                        await s.AsStreamForRead().CopyToAsync(ms).WaitAsync(TimeSpan.FromSeconds(1));
                        bytes = ms.ToArray();
                        type = string.IsNullOrEmpty(s.ContentType) ? "image/png" : s.ContentType;
                    }
                }
            }
        }
        catch (Exception) { bytes = null; }
        lock (gate)
        {
            trackKey = bytes == null ? null : key; // players often publish the thumbnail after the title: retry until one is read
            coverBytes = bytes;
            coverType = type;
            coverVersion = bytes == null ? null : Convert.ToHexString(SHA256.HashData(bytes))[..12].ToLowerInvariant();
        }
    }

    public (byte[] Bytes, string ContentType)? Cover(string version)
    {
        lock (gate) return coverBytes != null && version == coverVersion ? (coverBytes, coverType!) : null;
    }

    /// <summary>play | pause | next | previous on the current session; InvalidOperationException with a short message otherwise.</summary>
    public virtual async Task Command(string action)
    {
        var s = (await Manager()).GetCurrentSession() ?? throw new InvalidOperationException("Nothing playing");
        var done = action switch
        {
            "play" => await s.TryPlayAsync(),
            "pause" => await s.TryPauseAsync(),
            "next" => await s.TrySkipNextAsync(),
            "previous" => await s.TrySkipPreviousAsync(),
            _ => throw new InvalidOperationException("Unknown media action"),
        };
        if (!done) throw new InvalidOperationException("Not supported by the player");
    }
}
