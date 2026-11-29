using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace ZobAgent;

public record PairedDevice(string Id, string Name, DateTime Paired);

public class DeviceStore(string path)
{
    record Entry(string Id, string Name, DateTime Paired, string Hash);

    readonly object gate = new();

    static string Hash(string token) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token))).ToLowerInvariant();

    List<Entry> Load()
    {
        if (!File.Exists(path)) return [];
        try { return JsonSerializer.Deserialize<List<Entry>>(File.ReadAllText(path)) ?? []; }
        catch (JsonException)
        {
            File.Move(path, path + ".bad", overwrite: true); // keep the original bytes
            return [];
        }
    }

    void Save(List<Entry> entries)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(path))!);
        var tmp = path + ".tmp";
        File.WriteAllText(tmp, JsonSerializer.Serialize(entries));
        File.Move(tmp, path, overwrite: true);
    }

    public string Add(string deviceName)
    {
        var token = Convert.ToHexString(RandomNumberGenerator.GetBytes(32)).ToLowerInvariant();
        var id = Convert.ToHexString(RandomNumberGenerator.GetBytes(8)).ToLowerInvariant();
        lock (gate)
        {
            var all = Load();
            all.Add(new Entry(id, deviceName, DateTime.UtcNow, Hash(token)));
            Save(all);
        }
        return token;
    }

    public string? NameFor(string? bearer)
    {
        if (string.IsNullOrEmpty(bearer)) return null;
        var given = Encoding.ASCII.GetBytes(Hash(bearer));
        lock (gate)
        {
            string? name = null;
            foreach (var e in Load()) // no early exit: keep timing independent of which entry matches
                if (CryptographicOperations.FixedTimeEquals(given, Encoding.ASCII.GetBytes(e.Hash))) name = e.Name;
            return name;
        }
    }

    public IReadOnlyList<PairedDevice> List()
    {
        lock (gate) return Load().Select(e => new PairedDevice(e.Id, e.Name, e.Paired)).ToList();
    }

    public void Revoke(string deviceId)
    {
        lock (gate) Save(Load().Where(e => e.Id != deviceId).ToList());
    }

    public void Clear()
    {
        lock (gate) Save([]);
    }
}
