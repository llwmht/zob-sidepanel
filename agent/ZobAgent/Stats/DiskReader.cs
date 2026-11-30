namespace ZobAgent;

public record DiskReading(string Name, string? Label, double SizeGB, double UsedGB, double? RateMBs);

public static class DiskReader
{
    // GB as Windows Explorer and the RAM figures count them (2^30 bytes).
    const double GiB = 1 << 30;

    /// <summary>Fixed, ready drives sorted by name, at most 8; a drive that throws is skipped. RateMBs is left null.</summary>
    public static IReadOnlyList<DiskReading> Read()
    {
        var list = new List<DiskReading>();
        foreach (var d in DriveInfo.GetDrives().OrderBy(d => d.Name, StringComparer.OrdinalIgnoreCase))
        {
            if (list.Count == 8) break;
            try
            {
                if (d.DriveType != DriveType.Fixed || !d.IsReady) continue;
                list.Add(new DiskReading(d.Name.TrimEnd('\\'), string.IsNullOrEmpty(d.VolumeLabel) ? null : d.VolumeLabel,
                    d.TotalSize / GiB, (d.TotalSize - d.TotalFreeSpace) / GiB, null));
            }
            catch (Exception) { }
        }
        return list;
    }
}
