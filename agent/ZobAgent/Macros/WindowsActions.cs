using System.Diagnostics;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Principal;

namespace ZobAgent;

public class WindowsActions(AudioControl audio, AudioOutputs outputs) : IWindowsActions
{
    static bool Elevated
    {
        get
        {
            using var id = WindowsIdentity.GetCurrent();
            return new WindowsPrincipal(id).IsInRole(WindowsBuiltInRole.Administrator);
        }
    }

    public void Program(string path, string? args) =>
        RunAsUser(path, args ?? "", Directory.Exists(path) ? "" : System.IO.Path.GetDirectoryName(path) ?? "");

    public void Url(string url) => RunAsUser(url, "", ""); // a browser started by an elevated agent would be elevated too

    /// <summary>Starts through Explorer's shell so the process gets the desktop user's unelevated token.
    /// Falls back to Process.Start only when the agent itself is not elevated.</summary>
    static void RunAsUser(string file, string args, string dir)
    {
        try { ShellExecuteThroughExplorer(file, args, dir); }
        catch (Exception e) when (e is COMException or InvalidCastException or TargetInvocationException or InvalidOperationException && !Elevated)
        {
            Process.Start(new ProcessStartInfo(file, args) { UseShellExecute = true, WorkingDirectory = dir })?.Dispose();
        }
    }

    // Raymond Chen's technique: desktop window → its shell view → IShellFolderViewDual.Application (IShellDispatch2) → ShellExecute.
    public static void ShellExecuteThroughExplorer(string file, string args, string dir, int show = 1 /* SW_SHOWNORMAL */)
    {
        var windows = (IShellWindows)Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("9BA05972-F6A8-11CF-A442-00A0C90A8F39"))!)!;
        object loc = 0 /* CSIDL_DESKTOP */, root = null!;
        var desktop = windows.FindWindowSW(ref loc, ref root, 8 /* SWC_DESKTOP */, out _, 1 /* SWFO_NEEDDISPATCH */)
            ?? throw new InvalidOperationException("Explorer is not running");
        var sid = new Guid("4C96BE40-915C-11CF-99D3-00AA004AE837"); // SID_STopLevelBrowser
        var iid = typeof(IShellBrowser).GUID;
        Marshal.ThrowExceptionForHR(((IServiceProvider)desktop).QueryService(ref sid, ref iid, out var b));
        Marshal.ThrowExceptionForHR(((IShellBrowser)b).QueryActiveShellView(out var view));
        var idispatch = new Guid("00020400-0000-0000-C000-000000000046");
        Marshal.ThrowExceptionForHR(view.GetItemObject(0 /* SVGIO_BACKGROUND */, ref idispatch, out var folderView));
        var shell = folderView.GetType().InvokeMember("Application", BindingFlags.GetProperty, null, folderView, null)!;
        shell.GetType().InvokeMember("ShellExecute", BindingFlags.InvokeMethod, null, shell, [file, args, dir, "open", show]);
    }

    public void Keys(string combo)
    {
        var vks = KeyCombo.Parse(combo) ?? throw new InvalidOperationException("Unknown key combination");
        var inputs = vks.Select(vk => Key(vk, false)).Concat(vks.Reverse().Select(vk => Key(vk, true))).ToArray();
        if (SendInput((uint)inputs.Length, inputs, Marshal.SizeOf<INPUT>()) != inputs.Length) throw new InvalidOperationException("Keys blocked");
    }

    static readonly HashSet<ushort> Extended = [0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x27, 0x28, 0x2D, 0x2E, 0x5B]; // PgUp…Down, Ins, Del, LWin

    static INPUT Key(ushort vk, bool up) => new()
    {
        type = 1, // INPUT_KEYBOARD
        u = new InputUnion { ki = new KEYBDINPUT { wVk = vk, dwFlags = (up ? 2u : 0u) | (Extended.Contains(vk) ? 1u : 0u) } },
    };

    public void Lock()
    {
        if (!LockWorkStation()) throw new InvalidOperationException("Lock failed");
    }

    // SetSuspendState returns only after resume and shutdown ends the agent: run both after /action has answered.
    public void Sleep() => Later(() => SetSuspendState(false, false, false));

    public void Restart() => Later(() => ShutdownExe("/r /t 0"));

    public void Shutdown() => Later(() => ShutdownExe("/s /t 0"));

    static void Later(Action a) => Task.Run(async () => { await Task.Delay(300); a(); });

    static void ShutdownExe(string args) => Process.Start(ShutdownStartInfo(args))?.Dispose();

    // Full path: a bare name is searched in the agent's and the current folder first, where an unelevated process could plant one.
    public static ProcessStartInfo ShutdownStartInfo(string args) =>
        new(Path.Combine(Environment.SystemDirectory, "shutdown.exe"), args) { UseShellExecute = false, CreateNoWindow = true };

    public void ScreensOff() => audio.ScreensOff();

    public void MicToggle() => audio.ToggleMic();

    public void AudioOutput(string deviceName)
    {
        if (outputs.SetDefault(deviceName) is { Ok: false } r) throw new InvalidOperationException(r.Error);
    }

    public void AudioSwitch(string deviceName, string deviceName2)
    {
        if (outputs.Switch(deviceName, deviceName2) is { Ok: false } r) throw new InvalidOperationException(r.Error);
    }

    [DllImport("user32.dll", SetLastError = true)] static extern bool LockWorkStation();
    [DllImport("powrprof.dll")] static extern bool SetSuspendState(bool hibernate, bool forceCritical, bool disableWakeEvent);
    [DllImport("user32.dll", SetLastError = true)] static extern uint SendInput(uint count, INPUT[] inputs, int size);

    [StructLayout(LayoutKind.Sequential)] internal struct INPUT { public uint type; public InputUnion u; }
    [StructLayout(LayoutKind.Explicit)] internal struct InputUnion { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }
    [StructLayout(LayoutKind.Sequential)] internal struct MOUSEINPUT { public int dx, dy; public uint mouseData, dwFlags, time; public nint extra; }
    [StructLayout(LayoutKind.Sequential)] internal struct KEYBDINPUT { public ushort wVk, wScan; public uint dwFlags, time; public nint extra; }

    public static int InputSize => Marshal.SizeOf<INPUT>(); // 40 on x64; SendInput rejects any other size

    [ComImport, Guid("85CB6900-4D95-11CF-960C-0080C7F4EE85"), InterfaceType(ComInterfaceType.InterfaceIsDual)]
    interface IShellWindows
    {
        void _Count(); void _Item(); void _NewEnum(); void _Register(); void _RegisterPending(); void _Revoke(); void _OnNavigate(); void _OnActivated();
        [return: MarshalAs(UnmanagedType.IDispatch)]
        object? FindWindowSW([MarshalAs(UnmanagedType.Struct)] ref object loc, [MarshalAs(UnmanagedType.Struct)] ref object root, int swClass, out int hwnd, int options);
    }

    [ComImport, Guid("6D5140C1-7436-11CE-8034-00AA006009FA"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IServiceProvider
    {
        [PreserveSig] int QueryService(ref Guid sid, ref Guid iid, [MarshalAs(UnmanagedType.IUnknown)] out object o);
    }

    [ComImport, Guid("000214E2-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IShellBrowser
    {
        void _GetWindow(); void _ContextSensitiveHelp(); void _InsertMenusSB(); void _SetMenuSB(); void _RemoveMenusSB(); void _SetStatusTextSB();
        void _EnableModelessSB(); void _TranslateAcceleratorSB(); void _BrowseObject(); void _GetViewStateStream(); void _GetControlWindow(); void _SendControlMsg();
        [PreserveSig] int QueryActiveShellView(out IShellView view);
    }

    [ComImport, Guid("000214E3-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IShellView
    {
        void _GetWindow(); void _ContextSensitiveHelp(); void _TranslateAccelerator(); void _EnableModeless(); void _UIActivate(); void _Refresh();
        void _CreateViewWindow(); void _DestroyViewWindow(); void _GetCurrentInfo(); void _AddPropertySheetPages(); void _SaveViewState(); void _SelectItem();
        [PreserveSig] int GetItemObject(uint item, ref Guid iid, [MarshalAs(UnmanagedType.IUnknown)] out object o);
    }
}
