using System.Runtime.InteropServices;

namespace ZobAgent;

/// <summary>Master volume and microphone mute of the default devices (Core Audio), plus screens off.
/// Every call looks the default device up again (it can change); nothing is touched in the constructor.</summary>
public class AudioControl
{
    const int ERender = 0, ECapture = 1, EConsole = 0, ClsctxAll = 0x17;
    static readonly Guid ClsidEnumerator = new("BCDE0395-E52F-467C-8E3D-C4579291692E");
    static readonly Guid IidEndpointVolume = new("5CDF2C82-841E-4546-9722-0CF74078229A");

    /// <summary>Output volume 0–100; throws when there is no output device.</summary>
    public virtual int Volume
    {
        get
        {
            var ep = Endpoint(ERender) ?? throw new InvalidOperationException("No audio output");
            Marshal.ThrowExceptionForHR(ep.GetMasterVolumeLevelScalar(out var v));
            return (int)Math.Round(v * 100);
        }
    }

    public void SetVolume(int percent) => ApplyVolume(Math.Clamp(percent, 0, 100));

    protected virtual void ApplyVolume(int percent)
    {
        var ep = Endpoint(ERender) ?? throw new InvalidOperationException("No audio output");
        var ctx = Guid.Empty;
        Marshal.ThrowExceptionForHR(ep.SetMasterVolumeLevelScalar(percent / 100f, ref ctx));
    }

    /// <summary>Null when there is no microphone.</summary>
    public virtual bool? MicMuted
    {
        get
        {
            if (Endpoint(ECapture) is not { } ep) return null;
            Marshal.ThrowExceptionForHR(ep.GetMute(out var muted));
            return muted;
        }
    }

    public void ToggleMic()
    {
        if (Endpoint(ECapture) is not { } ep) throw new InvalidOperationException("No microphone");
        Marshal.ThrowExceptionForHR(ep.GetMute(out var muted));
        var ctx = Guid.Empty;
        Marshal.ThrowExceptionForHR(ep.SetMute(!muted, ref ctx));
    }

    public void ScreensOff() => // PostMessage: a broadcast SendMessage can hang on a stuck window
        PostMessage(0xFFFF, 0x0112 /* WM_SYSCOMMAND */, 0xF170 /* SC_MONITORPOWER */, 2);

    static IAudioEndpointVolume? Endpoint(int flow)
    {
        var e = NewEnumerator();
        // Fails with E_NOTFOUND when there is no such device.
        if (e.GetDefaultAudioEndpoint(flow, EConsole, out var device) != 0 || device == null) return null;
        var iid = IidEndpointVolume;
        Marshal.ThrowExceptionForHR(device.Activate(ref iid, ClsctxAll, IntPtr.Zero, out var o));
        return (IAudioEndpointVolume)o;
    }

    [DllImport("user32.dll")]
    static extern bool PostMessage(nint hWnd, uint msg, nint wParam, nint lParam);

    internal static IMMDeviceEnumerator NewEnumerator() =>
        (IMMDeviceEnumerator)Activator.CreateInstance(Type.GetTypeFromCLSID(ClsidEnumerator)!)!;

    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IMMDeviceEnumerator
    {
        [PreserveSig] int EnumAudioEndpoints(int dataFlow, int stateMask, out IMMDeviceCollection devices);
        [PreserveSig] int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice? device);
    }

    [ComImport, Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IMMDeviceCollection
    {
        [PreserveSig] int GetCount(out uint count);
        [PreserveSig] int Item(uint index, out IMMDevice device);
    }

    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IMMDevice
    {
        [PreserveSig] int Activate(ref Guid iid, int clsCtx, nint activationParams, [MarshalAs(UnmanagedType.IUnknown)] out object o);
        [PreserveSig] int OpenPropertyStore(int access, out IPropertyStore store);
        [PreserveSig] int GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
    }

    [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IPropertyStore
    {
        [PreserveSig] int GetCount(out uint count);
        [PreserveSig] int GetAt(uint index, out PropertyKey key);
        [PreserveSig] int GetValue(ref PropertyKey key, out PropVariant value);
    }

    [StructLayout(LayoutKind.Sequential)] internal struct PropertyKey { public Guid Fmtid; public uint Pid; }

    // Only the string case is read; the union is two pointers wide on x64 (24 bytes in all).
    [StructLayout(LayoutKind.Sequential)] internal struct PropVariant { public ushort Vt, R1, R2, R3; public nint P, P2; }

    [ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioEndpointVolume
    {
        [PreserveSig] int RegisterControlChangeNotify(nint notify);
        [PreserveSig] int UnregisterControlChangeNotify(nint notify);
        [PreserveSig] int GetChannelCount(out uint count);
        [PreserveSig] int SetMasterVolumeLevel(float levelDb, ref Guid ctx);
        [PreserveSig] int SetMasterVolumeLevelScalar(float level, ref Guid ctx);
        [PreserveSig] int GetMasterVolumeLevel(out float levelDb);
        [PreserveSig] int GetMasterVolumeLevelScalar(out float level);
        [PreserveSig] int SetChannelVolumeLevel(uint channel, float levelDb, ref Guid ctx);
        [PreserveSig] int SetChannelVolumeLevelScalar(uint channel, float level, ref Guid ctx);
        [PreserveSig] int GetChannelVolumeLevel(uint channel, out float levelDb);
        [PreserveSig] int GetChannelVolumeLevelScalar(uint channel, out float level);
        [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, ref Guid ctx);
        [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
    }
}
