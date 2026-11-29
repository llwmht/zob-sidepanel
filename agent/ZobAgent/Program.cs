using System.Text;

namespace ZobAgent;

static class Program
{
    [STAThread]
    static int Main(string[] args)
    {
        // Fast path: Claude Code runs this on every event, so nothing else may load before it.
        if (args.Length > 0 && args[0] == "hook")
            return HookCommand.Run(new StreamReader(Console.OpenStandardInput(), Encoding.UTF8),
                () => File.ReadAllText(AgentPaths.HookSecretFile),
                HookCommand.CreateHandler());
        if (args.Length > 0 && args[0] == "--install") return 0; // Task 9
        return 0; // tray app arrives in a later task
    }
}
