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

        var temp = cpu == null ? null : SafeVal(cpu, SensorType.Temperature, "CPU Package");
        var power = cpu == null ? null : SafeVal(cpu, SensorType.Power, "CPU Package");
        var used = mem == null ? null : SafeVal(mem, SensorType.Data, "Memory Used");
        var avail = mem == null ? null : SafeVal(mem, SensorType.Data, "Memory Available");
        var (down, up) = Net();
        // LHM has no "driver missing" flag: elevated with no package temperature means PawnIO is absent.
        return new StatsReading(
            cpu == null ? 0 : SafeVal(cpu, SensorType.Load, "CPU Total") ?? 0,
            temp, power is > 0 ? power : null,
            gpu?.Name,
            gpu == null ? null : SafeVal(gpu, SensorType.Load, "GPU Core"),
            gpu == null ? null : SafeVal(gpu, SensorType.Temperature, "GPU Core"),
            used ?? 0, (used ?? 0) + (avail ?? 0),
            admin && temp == null,
            cpu == null ? null : Safe(() => CoreLoads(Named(cpu, SensorType.Load))), cpu == null ? null : Safe(() => ClockGHz(Named(cpu, SensorType.Clock))),
            down, up, DisksWithRates());
    }

    static float? SafeVal(IHardware h, SensorType type, string name) => Safe(() => Val(h, type, name));
    static T? Safe<T>(Func<T?> read) where T : class { try { return read(); } catch (Exception) { return null; } }
    static T? Safe<T>(Func<T?> read) where T : struct { try { return read(); } catch (Exception) { return null; } }

    // Kind 0 = "CPU Core"/"Core"/"P-Core", 1 = "E-Core" (Intel hybrid), so P-cores come before E-cores.
    static readonly Regex LoadName = new(@"^(?:CPU Core|P-Core|(E)-Core) #(\d+)(?: (Thread) #(\d+))?$");
    static readonly Regex ClockName = new(@"^(?:Core|P-Core|(E)-Core) #(\d+)$");

    static IEnumerable<(string, float?)> Named(IHardware h, SensorType type) =>
        h.Sensors.Where(x => x.SensorType == type).Select(x => (x.Name, x.Value));

    /// <summary>Load % per logical core: a core's thread sensors ("... #n Thread #m") when it has any, else its own
    /// sensor, ordered by kind (P before E), core, thread. Null when no core sensor has a value.</summary>
    public static double[]? CoreLoads(IEnumerable<(string Name, float? Value)> loadSensors)
    {
        var cores = loadSensors.Where(x => x.Value != null)
            .Select(x => (M: LoadName.Match(x.Name), Value: (double)x.Value!.Value)).Where(x => x.M.Success)
            .Select(x => (Kind: x.M.Groups[1].Success ? 1 : 0, Core: int.Parse(x.M.Groups[2].Value),
                Threaded: x.M.Groups[3].Success, Thread: x.M.Groups[4].Success ? int.Parse(x.M.Groups[4].Value) : 0, x.Value))
            .GroupBy(x => (x.Kind, x.Core)).OrderBy(g => g.Key.Kind).ThenBy(g => g.Key.Core)
            .SelectMany(g => g.Any(x => x.Threaded) ? g.Where(x => x.Threaded).OrderBy(x => x.Thread) : g.Take(1))
            .Select(x => x.Value).ToArray();
        return cores.Length == 0 ? null : cores;
    }

    /// <summary>Average of the per-core clock sensors, MHz to GHz; null when there are none.</summary>
    public static double? ClockGHz(IEnumerable<(string Name, float? Value)> clockSensors)
    {
        var mhz = clockSensors.Where(x => x.Value != null && ClockName.IsMatch(x.Name)).Select(x => (double)x.Value!.Value).ToList();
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

    /// <summary>True when a storage device name holds the volume label as a whole word (any case). Labels under
    /// 4 characters never match: "OS" or "C" would attach another disk's activity.</summary>
    public static bool LabelMatches(string deviceName, string? label)
    {
        label = label?.Trim();
        return label is { Length: >= 4 }
            && Regex.IsMatch(deviceName, $@"(?<!\w){Regex.Escape(label)}(?!\w)", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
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
        // shortcut: a drive gets a rate only when a storage device's name contains its volume label as a word; map by
        // physical disk (WMI partition-to-disk) if the tablet shows too many drives without activity.
        return disks?.Select(d =>
        {
            var h = storage.FirstOrDefault(s => LabelMatches(s.Name, d.Label));
            if (h == null) return d;
            var read = SafeVal(h, SensorType.Throughput, "Read Rate");
            var write = SafeVal(h, SensorType.Throughput, "Write Rate");
            return read == null && write == null ? d : d with { RateMBs = ((read ?? 0) + (write ?? 0)) / 1e6 };
        }).ToList();
    }
}
