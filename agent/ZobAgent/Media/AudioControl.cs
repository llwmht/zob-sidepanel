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
        var e = (IMMDeviceEnumerator)Activator.CreateInstance(Type.GetTypeFromCLSID(ClsidEnumerator)!)!;
        // Fails with E_NOTFOUND when there is no such device.
        if (e.GetDefaultAudioEndpoint(flow, EConsole, out var device) != 0 || device == null) return null;
        var iid = IidEndpointVolume;
        Marshal.ThrowExceptionForHR(device.Activate(ref iid, ClsctxAll, IntPtr.Zero, out var o));
        return (IAudioEndpointVolume)o;
    }

    [DllImport("user32.dll")]
    static extern bool PostMessage(nint hWnd, uint msg, nint wParam, nint lParam);

    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDeviceEnumerator
    {
        [PreserveSig] int EnumAudioEndpoints(int dataFlow, int stateMask, out nint devices);
        [PreserveSig] int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice? device);
    }

    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDevice
    {
        [PreserveSig] int Activate(ref Guid iid, int clsCtx, nint activationParams, [MarshalAs(UnmanagedType.IUnknown)] out object o);
    }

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
