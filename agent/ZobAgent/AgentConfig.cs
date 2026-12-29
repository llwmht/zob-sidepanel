using System.Security.Cryptography;
using System.Text.Json;

namespace ZobAgent;

public static class AgentPaths
{
    public static string DataDir => Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "zob-sidepanel-agent");

    public static string HookSecretFile => Path.Combine(DataDir, "hook.secret");

    // Program Files: the elevated logon task runs this exe, so only an elevated process may replace it.
    public static string InstallPath => Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "zob-sidepanel-agent", "zob-agent.exe");
}

public record AgentConfig(string AgentId, string PcName, int Port = 8771, string UsagePath = "", bool UsageProbe = true)
{
    static string FileIn(string dir) => Path.Combine(dir, "config.json");

    static string DefaultUsagePath() => Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".claude", "zob-usage.json");

    static AgentConfig Defaults() => new(
        Convert.ToHexString(RandomNumberGenerator.GetBytes(16)).ToLowerInvariant(),
        Environment.MachineName, 8771, DefaultUsagePath());

    public static AgentConfig LoadOrCreate(string dir)
    {
        var file = FileIn(dir);
        if (File.Exists(file))
        {
            try
            {
                var c = JsonSerializer.Deserialize<AgentConfig>(File.ReadAllText(file));
                if (c is { AgentId.Length: 32, PcName: not null }) return c.UsagePath == "" ? c with { UsagePath = DefaultUsagePath() } : c;
            }
            catch (JsonException) { }
            File.Move(file, file + ".bad", true);
        }
        var d = Defaults();
        d.Save(dir);
        return d;
    }

    public void Save(string dir)
    {
        Directory.CreateDirectory(dir);
        // On disk under another name first: a power cut leaves the old file or the new one, never half of one.
        var tmp = FileIn(dir) + ".tmp";
        using (var f = File.Create(tmp))
        {
            JsonSerializer.Serialize(f, this, new JsonSerializerOptions { WriteIndented = true });
            f.Flush(true);
        }
        File.Move(tmp, FileIn(dir), true);
    }
}
