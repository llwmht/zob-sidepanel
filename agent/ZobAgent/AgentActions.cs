using System.Text.Json.Nodes;

namespace ZobAgent;

/// <summary>POST /action: {type: "macro", id} | {type: "media", action} | {type: "volume", percent}. Never throws.</summary>
public class AgentActions(MacroRunner macros, MediaSource media, AudioControl audio) : IActionHandler
{
    static readonly TimeSpan MediaWait = TimeSpan.FromSeconds(2);

    static string? Str(JsonNode? n) => n is JsonValue v && v.TryGetValue<string>(out var s) ? s : null;

    public ActionResult Handle(JsonObject action, string deviceName)
    {
        try
        {
            switch (Str(action["type"]))
            {
                case "macro":
                    return Str(action["id"]) is { } id ? macros.Run(id, deviceName) : new(false, "Unknown macro");
                case "media":
                    var a = Str(action["action"]);
                    if (a is not ("play" or "pause" or "next" or "previous")) return new(false, "Unknown media action");
                    return media.Command(a).Wait(MediaWait) ? new(true) : new(false, "The player did not answer");
                case "volume":
                    if (action["percent"] is not JsonValue p || !p.TryGetValue<double>(out var pct) || !double.IsFinite(pct))
                        return new(false, "Bad volume");
                    audio.SetVolume((int)Math.Round(Math.Clamp(pct, 0, 100)));
                    return new(true);
                default:
                    return new(false, "Unknown action");
            }
        }
        catch (AggregateException e) when (e.InnerException is InvalidOperationException ie) { return new(false, ie.Message); }
        catch (InvalidOperationException e) { return new(false, e.Message); }
        catch (Exception) { return new(false, "Failed"); }
    }
}
