using System.Runtime.InteropServices;
using static ZobAgent.AudioControl;

namespace ZobAgent;

/// <summary>Active audio outputs (render endpoints), and switching the default one.</summary>
public interface IAudioEndpoints
{
    IReadOnlyList<(string Id, string Name)> List();
    void SetDefault(string id);
    /// <summary>The current default output's id, or null when there is none.</summary>
    string? DefaultId();
}

/// <summary>Default audio output by name, for the audioOutput macro and the settings page picker.</summary>
public class AudioOutputs(IAudioEndpoints endpoints)
{
    public AudioOutputs() : this(new CoreAudioEndpoints()) { }

    public IReadOnlyList<(string Id, string Name)> List() => endpoints.List();

    /// <summary>To [b] when [a] is the default output, else to [a]: one button flips between the two.</summary>
    public ActionResult Switch(string a, string b)
    {
        try
        {
            var current = endpoints.DefaultId();
            var isA = current != null && endpoints.List().Any(o => o.Id == current && string.Equals(o.Name, a, StringComparison.OrdinalIgnoreCase));
            return SetDefault(isA ? b : a);
        }
        catch (Exception e) when (e is COMException or InvalidCastException)
        {
            return new(false, "Could not switch the audio output");
        }
    }

    public ActionResult SetDefault(string name)
    {
        try
        {
            var match = endpoints.List().FirstOrDefault(o => string.Equals(o.Name, name, StringComparison.OrdinalIgnoreCase));
            if (match.Id == null) return new(false, "Device not found");
            endpoints.SetDefault(match.Id);
            return new(true);
        }
        catch (Exception e) when (e is COMException or InvalidCastException)
        {
            return new(false, "Could not switch the audio output");
        }
    }
}

/// <summary>Core Audio listing; switching goes through the undocumented IPolicyConfig (Windows 10/11 layout).</summary>
public class CoreAudioEndpoints : IAudioEndpoints
{
    const int ERender = 0, DeviceStateActive = 1, StgmRead = 0, VtLpwstr = 31;
    static readonly Guid ClsidPolicyConfig = new("870AF99C-171D-4F9E-AF0D-E63DF40C2BC9");

    public IReadOnlyList<(string Id, string Name)> List()
    {
        var list = new List<(string, string)>();
        var e = NewEnumerator();
        IMMDeviceCollection? devices = null;
        try
        {
            Marshal.ThrowExceptionForHR(e.EnumAudioEndpoints(ERender, DeviceStateActive, out devices));
            Marshal.ThrowExceptionForHR(devices.GetCount(out var count));
            for (uint i = 0; i < count; i++)
            {
                Marshal.ThrowExceptionForHR(devices.Item(i, out var d));
                try
                {
                    Marshal.ThrowExceptionForHR(d.GetId(out var id));
                    list.Add((id, FriendlyName(d) ?? id));
                }
                finally { Marshal.ReleaseComObject(d); }
            }
        }
        finally
        {
            if (devices != null) Marshal.ReleaseComObject(devices);
            Marshal.ReleaseComObject(e);
        }
        return list;
    }

    static string? FriendlyName(IMMDevice d)
    {
        Marshal.ThrowExceptionForHR(d.OpenPropertyStore(StgmRead, out var store));
        try
        {
            var key = new PropertyKey { Fmtid = new("A45C254E-DF1C-4EFD-8020-67D146A850E0"), Pid = 14 }; // PKEY_Device_FriendlyName
            Marshal.ThrowExceptionForHR(store.GetValue(ref key, out var v));
            try { return v.Vt == VtLpwstr ? Marshal.PtrToStringUni(v.P) : null; }
            finally { PropVariantClear(ref v); }
        }
        finally { Marshal.ReleaseComObject(store); }
    }

    public string? DefaultId()
    {
        var e = NewEnumerator();
        try
        {
            // Fails with E_NOTFOUND when there is no output at all.
            if (e.GetDefaultAudioEndpoint(ERender, 0 /* eConsole */, out var d) != 0 || d == null) return null;
            try
            {
                Marshal.ThrowExceptionForHR(d.GetId(out var id));
                return id;
            }
            finally { Marshal.ReleaseComObject(d); }
        }
        finally { Marshal.ReleaseComObject(e); }
    }

    public void SetDefault(string id)
    {
        var policy = (IPolicyConfig)Activator.CreateInstance(Type.GetTypeFromCLSID(ClsidPolicyConfig)!)!;
        try
        {
            for (var role = 0; role < 3; role++) // eConsole, eMultimedia, eCommunications
                Marshal.ThrowExceptionForHR(policy.SetDefaultEndpoint(id, role));
        }
        finally { Marshal.ReleaseComObject(policy); }
    }

    [DllImport("ole32.dll")] static extern int PropVariantClear(ref PropVariant v);

    [ComImport, Guid("F8679F50-850A-41CF-9C72-430F290290C8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IPolicyConfig
    {
        void _GetMixFormat(); void _GetDeviceFormat(); void _ResetDeviceFormat(); void _SetDeviceFormat(); void _GetProcessingPeriod();
        void _SetProcessingPeriod(); void _GetShareMode(); void _SetShareMode(); void _GetPropertyValue(); void _SetPropertyValue();
        [PreserveSig] int SetDefaultEndpoint([MarshalAs(UnmanagedType.LPWStr)] string id, int role);
    }
}
