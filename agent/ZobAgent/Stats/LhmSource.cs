using System.Net.NetworkInformation;
using System.Security.Principal;
using System.Text.RegularExpressions;
using LibreHardwareMonitor.Hardware;

namespace ZobAgent;

/// <summary>Reads LibreHardwareMonitor sensors from one Computer opened once. Not unit-tested (needs hardware and elevation).</summary>
public sealed class LhmSource : IStatsSource, IDisposable
{
    readonly Computer pc = new() { IsCpuEnabled = true, IsGpuEnabled = true, IsMemoryEnabled = true, IsStorageEnabled = true };
    readonly bool admin = new WindowsPrincipal(WindowsIdentity.GetCurrent()).IsInRole(WindowsBuiltInRole.Administrator);

    readonly NetCounter net = new(() => DateTime.UtcNow);
    IReadOnlyList<DiskReading> disks = [];
    DateTime disksAt = DateTime.MinValue;

    public LhmSource() => pc.Open();

    public void Dispose() => pc.Close();

    static float? Val(IHardware h, SensorType type, string name) =>
        h.Sensors.FirstOrDefault(s => s.SensorType == type && s.Name == name)?.Value;

    public StatsReading Read()
    {
        foreach (var h in pc.Hardware) h.Update();
        var cpu = pc.Hardware.FirstOrDefault(h => h.HardwareType == HardwareType.Cpu);
        // Discrete GPU first (NVIDIA/AMD), the Intel iGPU only when it is all there is.
        var gpu = pc.Hardware.FirstOrDefault(h => h.HardwareType is HardwareType.GpuNvidia or HardwareType.GpuAmd)
            ?? pc.Hardware.FirstOrDefault(h => h.HardwareType == HardwareType.GpuIntel);
        var mem = pc.Hardware.FirstOrDefault(h => h.HardwareType == HardwareType.Memory);

        var temp = cpu == null ? null : Val(cpu, SensorType.Temperature, "CPU Package");
        var power = cpu == null ? null : Val(cpu, SensorType.Power, "CPU Package");
        var used = mem == null ? null : Val(mem, SensorType.Data, "Memory Used");
        var avail = mem == null ? null : Val(mem, SensorType.Data, "Memory Available");
        var (down, up) = Net();
        // LHM has no "driver missing" flag: elevated with no package temperature means PawnIO is absent.
        return new StatsReading(
            cpu == null ? 0 : Val(cpu, SensorType.Load, "CPU Total") ?? 0,
            temp, power is > 0 ? power : null,
            gpu?.Name,
            gpu == null ? null : Val(gpu, SensorType.Load, "GPU Core"),
            gpu == null ? null : Val(gpu, SensorType.Temperature, "GPU Core"),
            used ?? 0, (used ?? 0) + (avail ?? 0),
            admin && temp == null,
            cpu == null ? null : Cores(cpu), cpu == null ? null : Clock(cpu),
            down, up, DisksWithRates());
    }

    static (int, int) CoreThread(string name)
    {
        var m = Regex.Match(name, @"^CPU Core #(\d+)(?: Thread #(\d+))?$");
        return m.Success ? (int.Parse(m.Groups[1].Value), m.Groups[2].Success ? int.Parse(m.Groups[2].Value) : 0) : (-1, -1);
    }

    /// <summary>Per-thread loads on SMT CPUs ("CPU Core #n Thread #m"), else per-core loads ("CPU Core #n").</summary>
    static double[]? Cores(IHardware cpu)
    {
        var loads = cpu.Sensors.Where(s => s.SensorType == SensorType.Load && s.Value != null)
            .Select(s => (Key: CoreThread(s.Name), Threaded: s.Name.Contains(" Thread #"), Value: (double)s.Value!.Value))
            .Where(x => x.Key.Item1 >= 0).ToList();
        var pick = loads.Any(x => x.Threaded) ? loads.Where(x => x.Threaded) : loads;
        var cores = pick.OrderBy(x => x.Key.Item1).ThenBy(x => x.Key.Item2).Select(x => x.Value).ToArray();
        return cores.Length == 0 ? null : cores;
    }

    static double? Clock(IHardware cpu)
    {
        var mhz = cpu.Sensors.Where(s => s.SensorType == SensorType.Clock && s.Value != null && Regex.IsMatch(s.Name, @"^Core #\d+$"))
            .Select(s => (double)s.Value!.Value).ToList();
        return mhz.Count == 0 ? null : mhz.Average() / 1000;
    }

    /// <summary>MB/s summed over the interfaces that are up, without loopback and tunnels; an interface that throws is skipped.</summary>
    (double? Down, double? Up) Net()
    {
        long rx = 0, tx = 0;
        try
        {
            foreach (var n in NetworkInterface.GetAllNetworkInterfaces())
            {
                try
                {
                    if (n.OperationalStatus != OperationalStatus.Up
                        || n.NetworkInterfaceType is NetworkInterfaceType.Loopback or NetworkInterfaceType.Tunnel) continue;
                    var st = n.GetIPv4Statistics();
                    rx += st.BytesReceived; tx += st.BytesSent;
                }
                catch (Exception) { }
            }
        }
        catch (Exception) { return (null, null); }
        return net.Sample(rx, tx);
    }

    /// <summary>Drive space read at most once a minute; activity from the LHM storage Throughput sensors.</summary>
    IReadOnlyList<DiskReading> DisksWithRates()
    {
        if (DateTime.UtcNow - disksAt >= TimeSpan.FromSeconds(60))
        {
            try { disks = DiskReader.Read(); } catch (Exception) { }
            disksAt = DateTime.UtcNow;
        }
        var storage = pc.Hardware.Where(h => h.HardwareType == HardwareType.Storage).ToList();
        // shortcut: a drive gets a rate only when a storage device's name contains its volume label; map by
        // physical disk (WMI partition-to-disk) if the tablet shows too many drives without activity.
        return disks.Select(d =>
        {
            var h = d.Label == null ? null : storage.FirstOrDefault(s => s.Name.Contains(d.Label, StringComparison.OrdinalIgnoreCase));
            if (h == null) return d;
            var read = Val(h, SensorType.Throughput, "Read Rate");
            var write = Val(h, SensorType.Throughput, "Write Rate");
            return read == null && write == null ? d : d with { RateMBs = ((read ?? 0) + (write ?? 0)) / 1e6 };
        }).ToList();
    }
}
