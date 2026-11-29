using System.Security.Principal;
using LibreHardwareMonitor.Hardware;

namespace ZobAgent;

/// <summary>Reads LibreHardwareMonitor sensors from one Computer opened once. Not unit-tested (needs hardware and elevation).</summary>
public sealed class LhmSource : IStatsSource, IDisposable
{
    readonly Computer pc = new() { IsCpuEnabled = true, IsGpuEnabled = true, IsMemoryEnabled = true };
    readonly bool admin = new WindowsPrincipal(WindowsIdentity.GetCurrent()).IsInRole(WindowsBuiltInRole.Administrator);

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
        // LHM has no "driver missing" flag: elevated with no package temperature means PawnIO is absent.
        return new StatsReading(
            cpu == null ? 0 : Val(cpu, SensorType.Load, "CPU Total") ?? 0,
            temp, power is > 0 ? power : null,
            gpu?.Name,
            gpu == null ? null : Val(gpu, SensorType.Load, "GPU Core"),
            gpu == null ? null : Val(gpu, SensorType.Temperature, "GPU Core"),
            used ?? 0, (used ?? 0) + (avail ?? 0),
            admin && temp == null);
    }
}
