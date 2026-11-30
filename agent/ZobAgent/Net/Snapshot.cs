using System.Text.Json.Nodes;

namespace ZobAgent;

public record ActionResult(bool Ok, string? Error = null);

public interface ISnapshotSource { JsonObject Snapshot(bool claudeShown); }

public interface IActionHandler { ActionResult Handle(JsonObject action, string deviceName); }

public interface ICoverSource { (byte[] Bytes, string ContentType)? Cover(string version); }
