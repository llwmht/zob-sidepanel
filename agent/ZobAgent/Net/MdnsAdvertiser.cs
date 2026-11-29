using Makaretu.Dns;

namespace ZobAgent;

public sealed class MdnsAdvertiser : IDisposable
{
    readonly MulticastService mdns = new();
    readonly ServiceDiscovery sd;

    MdnsAdvertiser(AgentConfig cfg)
    {
        sd = new ServiceDiscovery(mdns);
        var profile = new ServiceProfile(cfg.PcName, "_zobsidepanel._tcp", (ushort)cfg.Port);
        profile.AddProperty("name", cfg.PcName);
        profile.AddProperty("id", cfg.AgentId);
        profile.AddProperty("v", "1");
        sd.Advertise(profile);
        mdns.Start();
    }

    public static MdnsAdvertiser Start(AgentConfig cfg) => new(cfg);

    public void Dispose() { sd.Dispose(); mdns.Stop(); mdns.Dispose(); }
}
