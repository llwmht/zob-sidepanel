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
    IReadOnlyList<DiskReading>? disks;
    DateTime disksAt = DateTime.MinValue;

    public LhmSource() => pc.Open();

    public void Dispose() => pc.Close();

    static float? Val(IHardware h, SensorType type, string name) =>
        h.Sensors.FirstOrDefault(s => s.SensorType == type && s.Name == name)?.Value;

    public StatsReading Read()
    {
        // One failing device (a storage driver, say) must not freeze every stat.
        foreach (var h in pc.Hardware) { try { h.Update(); } catch (Exception) { } }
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
            cpu == null ? null : Safe(() => Cores(cpu)), cpu == null ? null : Safe(() => Clock(cpu)),
            down, up, DisksWithRates());
    }

    static T? Safe<T>(Func<T?> read) where T : class { try { return read(); } catch (Exception) { return null; } }
    static T? Safe<T>(Func<T?> read) where T : struct { try { return read(); } catch (Exception) { return null; } }

    // Kind 0 = "CPU Core"/"Core"/"P-Core", 1 = "E-Core" (Intel hybrid), so P-cores come before E-cores.
    static readonly Regex LoadName = new(@"^(?:CPU Core|P-Core|(E)-Core) #(\d+)(?: (Thread) #(\d+))?$");
    static readonly Regex ClockName = new(@"^(?:Core|P-Core|(E)-Core) #(\d+)$");

    /// <summary>Per-thread loads on SMT CPUs ("... #n Thread #m"), else per-core loads, ordered by kind, core, thread.</summary>
    static double[]? Cores(IHardware cpu)
    {
        var loads = cpu.Sensors.Where(s => s.SensorType == SensorType.Load && s.Value != null)
            .Select(s => (M: LoadName.Match(s.Name), Value: (double)s.Value!.Value)).Where(x => x.M.Success)
            .Select(x => (Kind: x.M.Groups[1].Success ? 1 : 0, Core: int.Parse(x.M.Groups[2].Value),
                Threaded: x.M.Groups[3].Success, Thread: x.M.Groups[4].Success ? int.Parse(x.M.Groups[4].Value) : 0, x.Value))
            .ToList();
        var pick = loads.Any(x => x.Threaded) ? loads.Where(x => x.Threaded) : loads;
        var cores = pick.OrderBy(x => x.Kind).ThenBy(x => x.Core).ThenBy(x => x.Thread).Select(x => x.Value).ToArray();
        return cores.Length == 0 ? null : cores;
    }

    static double? Clock(IHardware cpu)
    {
        var mhz = cpu.Sensors.Where(s => s.SensorType == SensorType.Clock && s.Value != null && ClockName.IsMatch(s.Name))
            .Select(s => (double)s.Value!.Value).ToList();
        return mhz.Count == 0 ? null : mhz.Average() / 1000;
    }

    /// <summary>MB/s summed over the interfaces that are up, without loopback and tunnels; an interface that throws is skipped.</summary>
    (double? Down, double? Up) Net()
    {
        var nics = new Dictionary<string, (long Rx, long Tx)>();
        try
        {
            foreach (var n in NetworkInterface.GetAllNetworkInterfaces())
            {
                try
                {
                    if (n.OperationalStatus != OperationalStatus.Up
                        || n.NetworkInterfaceType is NetworkInterfaceType.Loopback or NetworkInterfaceType.Tunnel) continue;
                    var st = n.GetIPv4Statistics();
                    nics[n.Id] = (st.BytesReceived, st.BytesSent);
                }
                catch (Exception) { }
            }
        }
        catch (Exception) { return (null, null); }
        return net.Sample(nics);
    }

    /// <summary>Drive space read at most once a minute; activity from the LHM storage Throughput sensors.</summary>
    IReadOnlyList<DiskReading>? DisksWithRates()
    {
        if (DateTime.UtcNow - disksAt >= TimeSpan.FromSeconds(60))
        {
            // Keeps the last good list; null until a first read succeeds (no data, not "no drives").
            try { disks = DiskReader.Read(); } catch (Exception) { }
            disksAt = DateTime.UtcNow;
        }
        var storage = pc.Hardware.Where(h => h.HardwareType == HardwareType.Storage).ToList();
        // shortcut: a drive gets a rate only when a storage device's name contains its volume label; map by
        // physical disk (WMI partition-to-disk) if the tablet shows too many drives without activity.
        return disks?.Select(d =>
        {
            var h = d.Label == null ? null : storage.FirstOrDefault(s => s.Name.Contains(d.Label, StringComparison.OrdinalIgnoreCase));
            if (h == null) return d;
            var read = Safe(() => Val(h, SensorType.Throughput, "Read Rate"));
            var write = Safe(() => Val(h, SensorType.Throughput, "Write Rate"));
            return read == null && write == null ? d : d with { RateMBs = ((read ?? 0) + (write ?? 0)) / 1e6 };
        }).ToList();
    }
}
