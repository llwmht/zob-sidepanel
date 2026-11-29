using System.Diagnostics;
using System.Runtime.InteropServices;
using ZobAgent;

namespace ZobAgent.Tests;

// Manual checks on the real PC: set ZOB_MANUAL=1 and run one with --filter FullyQualifiedName~<name>. Results go to %TEMP%.
public class MediaAudioManualTests
{
    static bool Manual => Environment.GetEnvironmentVariable("ZOB_MANUAL") == "1";

    // Read only: media JSON, volume, microphone.
    [Fact, Trait("Category", "Manual")]
    public void ReadsMediaAndAudio()
    {
        if (!Manual) return;
        var media = new MediaSource();
        var audio = new AudioControl();
        string Try(Func<object?> f) { try { return f()?.ToString() ?? "null"; } catch (Exception e) { return e.GetType().Name + ": " + e.Message; } }
        media.Json(); Thread.Sleep(1500); // first call starts the WinRT session manager
        var m = media.Json();
        var cover = m?["coverVersion"] is { } v ? media.Cover((string)v!) : null;
        File.WriteAllText(Path.Combine(Path.GetTempPath(), "zob-media.txt"),
            $"media: {m?.ToJsonString() ?? "null"}\ncover: {cover?.Bytes.Length} bytes {cover?.ContentType}\nvolume: {Try(() => audio.Volume)}\nmicMuted: {Try(() => audio.MicMuted)}\n");
    }

    // Starts Notepad through Explorer's shell (what a program macro does), reports whether the new Notepad is elevated, then closes it.
    [Fact, Trait("Category", "Manual")]
    public void ProgramMacroStartsNotepadUnelevated()
    {
        if (!Manual) return;
        var notepad = Path.Combine(Environment.SystemDirectory, "notepad.exe");
        var before = Process.GetProcessesByName("notepad").Select(p => p.Id).ToHashSet();
        string r = "ok"; // the Explorer path itself (no Process.Start fallback), as an elevated agent runs it
        try { WindowsActions.ShellExecuteThroughExplorer(notepad, "", Environment.SystemDirectory); }
        catch (Exception e) { r = e.ToString(); }
        Thread.Sleep(2000);
        var started = Process.GetProcessesByName("notepad").Where(p => !before.Contains(p.Id)).ToList();
        var lines = started.Select(p => $"pid {p.Id} elevated {Elevated(p)}").ToList();
        foreach (var p in started) { p.CloseMainWindow(); if (!p.WaitForExit(2000)) p.Kill(); }
        File.WriteAllText(Path.Combine(Path.GetTempPath(), "zob-notepad.txt"),
            $"result: {r}\nnew notepad processes: {(lines.Count == 0 ? "none (handed to an existing one?)" : string.Join("; ", lines))}\n");
    }

    static string Elevated(Process p)
    {
        nint token;
        try { if (!OpenProcessToken(p.Handle, 8 /* TOKEN_QUERY */, out token)) return "unknown"; }
        catch (System.ComponentModel.Win32Exception) { return "unknown (access denied)"; }
        try { return GetTokenInformation(token, 20 /* TokenElevation */, out var e, 4, out _) ? (e != 0).ToString() : "unknown"; }
        finally { CloseHandle(token); }
    }

    [DllImport("advapi32.dll", SetLastError = true)] static extern bool OpenProcessToken(nint process, uint access, out nint token);
    [DllImport("advapi32.dll", SetLastError = true)] static extern bool GetTokenInformation(nint token, int cls, out int info, int len, out int ret);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(nint h);
}
