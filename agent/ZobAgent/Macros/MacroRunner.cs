namespace ZobAgent;

/// <summary>One method per macro kind. Throw InvalidOperationException with a short message to show it on the tablet as is.</summary>
public interface IWindowsActions
{
    void Program(string path, string? args);
    void Url(string url);
    void Keys(string combo);
    void Lock();
    void Sleep();
    void Restart();
    void Shutdown();
    void ScreensOff();
    void MicToggle();
    void AudioOutput(string deviceName);
    void AudioSwitch(string deviceName, string deviceName2);
}

/// <summary>Runs a macro by id: at most one run per second, every run and refusal logged.</summary>
public class MacroRunner(MacroStore store, IWindowsActions actions, Func<DateTime> now, Action<string> log)
{
    static readonly TimeSpan MinGap = TimeSpan.FromSeconds(1);
    readonly object gate = new();
    DateTime? lastRun;

    // The id and the device name are tablet text, the macro name is typed: keep log lines short and on one line.
    static string Clean(string s) => new(s.Take(64).Select(c => char.IsControl(c) ? '?' : c).ToArray());

    public ActionResult Run(string id, string deviceName)
    {
        deviceName = Clean(deviceName);
        var m = store.List().FirstOrDefault(x => x.Id == id);
        if (m == null)
        {
            log($"{now():o} refused unknown macro id \"{Clean(id)}\" from {deviceName}");
            return new(false, "Unknown macro");
        }
        var name = Clean(m.Name ?? ""); // the file may be hand-edited
        lock (gate)
        {
            if (lastRun is { } t && now() - t < MinGap)
            {
                log($"{now():o} refused \"{name}\" from {deviceName}: too fast");
                return new(false, "Too fast");
            }
            lastRun = now();
        }
        if (MacroStore.Validate(m) is { } invalid) // the file may be hand-edited, or the program removed since
        {
            log($"{now():o} refused \"{name}\" from {deviceName}: {invalid}");
            return new(false, "Invalid macro");
        }
        log($"{now():o} run \"{name}\" ({m.Kind}) from {deviceName}");
        try
        {
            switch (m.Kind)
            {
                case "program": actions.Program(m.Path!, m.Args); break;
                case "url": actions.Url(m.Url!); break;
                case "keys": actions.Keys(m.Combo!); break;
                case "lock": actions.Lock(); break;
                case "sleep": actions.Sleep(); break;
                case "restart": actions.Restart(); break;
                case "shutdown": actions.Shutdown(); break;
                case "screensOff": actions.ScreensOff(); break;
                case "micToggle": actions.MicToggle(); break;
                case "audioOutput": actions.AudioOutput(m.DeviceName!); break;
                case "audioSwitch": actions.AudioSwitch(m.DeviceName!, m.DeviceName2!); break;
            }
            return new(true);
        }
        catch (InvalidOperationException e) { log($"{now():o} \"{name}\" failed: {e.Message}"); return new(false, e.Message); }
        catch (Exception e) { log($"{now():o} \"{name}\" failed: {e}"); return new(false, "Failed"); }
    }
}
