namespace ZobAgent;

static class Program
{
    [STAThread]
    static int Main(string[] args)
    {
        if (args.Length > 0 && args[0] == "hook") return 0; // Task 7
        if (args.Length > 0 && args[0] == "--install") return 0; // Task 9
        return 0; // tray app arrives in a later task
    }
}
