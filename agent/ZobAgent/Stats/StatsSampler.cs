using System.Security.Principal;
using System.Text.Json.Nodes;

namespace ZobAgent;

public record StatsReading(double CpuLoad, double? CpuTempC, double? CpuPowerW, string? GpuName, double? GpuLoad, double? GpuTempC,
    double RamUsedGB, double RamTotalGB, bool CpuDriverMissing,
    double[]? Cores = null, double? ClockGHz = null, double? NetDown = null, double? NetUp = null, IReadOnlyList<DiskReading>? Disks = null);

public interface IStatsSource { StatsReading Read(); }

/// <summary>Samples only while a tablet asked for state in the last 2 minutes; keeps 60 points (one per 5 s).</summary>
public class StatsSampler(IStatsSource source, Func<DateTime> now, bool? isAdmin = null)
{
    const int Points = 60;
    static readonly TimeSpan Window = TimeSpan.FromMinutes(2);
    readonly object gate = new();
    readonly bool admin = isAdmin ?? IsElevated();
    readonly List<double?> cpuLoad = [], cpuTemp = [], gpuLoad = [], gpuTemp = [], netDown = [], netUp = [];
    DateTime? touched;
    StatsReading? last;

    static bool IsElevated() => new WindowsPrincipal(WindowsIdentity.GetCurrent()).IsInRole(WindowsBuiltInRole.Administrator);

    public void Touch() { lock (gate) touched = now(); }

    public void Tick()
    {
        lock (gate)
        {
            if (touched is not { } t || now() - t > Window) return;
            var r = source.Read();
            last = r;
            Add(cpuLoad, r.CpuLoad); Add(cpuTemp, r.CpuTempC); Add(gpuLoad, r.GpuLoad); Add(gpuTemp, r.GpuTempC);
            Add(netDown, r.NetDown); Add(netUp, r.NetUp);
        }
    }

    static void Add(List<double?> list, double? v)
    {
        list.Add(v);
        if (list.Count > Points) list.RemoveAt(0);
    }

    // A sensor can read NaN or infinity, which JSON cannot carry: unknown, like a missing one.
    static JsonNode? Num(double? v) => v is { } d && double.IsFinite(d) ? JsonValue.Create(Math.Round(d, 1)) : null;
    static JsonArray Arr(List<double?> l) => new(l.Select(Num).ToArray());

    public JsonObject Json()
    {
        lock (gate)
        {
            var r = last;
            var cpu = new JsonObject { ["load"] = Num(r?.CpuLoad), ["tempC"] = Num(r?.CpuTempC), ["powerW"] = Num(r?.CpuPowerW) };
            if (r != null && r.CpuTempC == null)
                cpu["note"] = !admin ? "Run the agent as administrator for CPU temperature"
                    : r.CpuDriverMissing ? "Install PawnIO for CPU temperature" : null;
            if (r?.Cores is { } cores) cpu["cores"] = new JsonArray(cores.Select(c => Num(c)).ToArray());
            if (r?.ClockGHz is { } clock) cpu["clockGHz"] = Num(clock);
            var json = new JsonObject
            {
                ["cpu"] = cpu,
                ["gpu"] = r?.GpuName == null ? null
                    : new JsonObject { ["name"] = r.GpuName, ["load"] = Num(r.GpuLoad), ["tempC"] = Num(r.GpuTempC) },
                ["ram"] = new JsonObject { ["usedGB"] = Num(r?.RamUsedGB ?? 0), ["totalGB"] = Num(r?.RamTotalGB ?? 0) },
                ["history"] = new JsonObject { ["cpuLoad"] = Arr(cpuLoad), ["cpuTemp"] = Arr(cpuTemp), ["gpuLoad"] = Arr(gpuLoad), ["gpuTemp"] = Arr(gpuTemp),
                    ["netDown"] = Arr(netDown), ["netUp"] = Arr(netUp) },
            };
            if (r?.NetDown != null || r?.NetUp != null) json["net"] = new JsonObject { ["down"] = Num(r.NetDown), ["up"] = Num(r.NetUp) };
            if (r?.Disks is { } disks)
                json["disks"] = new JsonArray(disks.Select(d => (JsonNode)new JsonObject
                {
                    ["name"] = d.Name, ["label"] = d.Label, ["sizeGB"] = Num(d.SizeGB), ["usedGB"] = Num(d.UsedGB), ["rateMBs"] = Num(d.RateMBs),
                }).ToArray());
            return json;
        }
    }
}
