using Makaretu.Dns;
using ZobAgent;

namespace ZobAgent.Tests;

public class MdnsManualTests
{
    // Needs multicast on the LAN: set ZOB_MANUAL=1 and run with --filter Category=Manual; otherwise it returns at once.
    [Fact, Trait("Category", "Manual")]
    public async Task AdvertisedServiceIsBrowsable()
    {
        if (Environment.GetEnvironmentVariable("ZOB_MANUAL") != "1") return;
        var cfg = new AgentConfig(new string('b', 32), "MDNS-TEST", 8771);
        var found = new TaskCompletionSource<string>();
        using var mdns = new MulticastService();
        using var sd = new ServiceDiscovery(mdns);
        mdns.NetworkInterfaceDiscovered += (_, _) => sd.QueryServiceInstances("_zobsidepanel._tcp");
        sd.ServiceInstanceDiscovered += (_, e) => { if (e.ServiceInstanceName.ToString().Contains("MDNS-TEST")) found.TrySetResult(e.ServiceInstanceName.ToString()); };
        mdns.Start();
        using var adv = MdnsAdvertiser.Start(cfg);
        await Task.Delay(1500); // the advertiser starts after the first query went out
        sd.QueryServiceInstances("_zobsidepanel._tcp");
        var winner = await Task.WhenAny(found.Task, Task.Delay(8000));
        Assert.Same(found.Task, winner);
        Assert.Contains("MDNS-TEST", await found.Task);
    }
}
