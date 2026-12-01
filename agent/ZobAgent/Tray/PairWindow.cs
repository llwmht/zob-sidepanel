using System.Drawing;
using System.Windows.Forms;

namespace ZobAgent;

/// <summary>Shows the pairing code in large type with a 2-minute countdown; closes when the pairing window does.</summary>
public sealed class PairWindow : Form
{
    readonly Label countdown;
    readonly System.Windows.Forms.Timer timer = new() { Interval = 250 };
    readonly DateTime deadline = DateTime.UtcNow.AddMinutes(2);

    public PairWindow(string code, Func<bool> stillOpen)
    {
        Text = "Pair a device";
        Icon = TrayApp.Logo;
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = MinimizeBox = false;
        StartPosition = FormStartPosition.CenterScreen;
        TopMost = true;
        BackColor = Color.FromArgb(17, 19, 23);
        ForeColor = Color.FromArgb(230, 232, 235);
        AutoScaleMode = AutoScaleMode.Dpi;
        ClientSize = new Size(560, 260);

        var help = new Label
        {
            Text = "On the tablet: Settings → Computers → pick this PC, then type this code.",
            Dock = DockStyle.Top, Height = 56, TextAlign = ContentAlignment.MiddleCenter, Font = new Font("Segoe UI", 11f),
        };
        var big = new Label
        {
            Text = code, Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleCenter,
            Font = new Font("Consolas", 44f, FontStyle.Bold), AccessibleName = "Pairing code " + code,
        };
        countdown = new Label
        {
            Dock = DockStyle.Bottom, Height = 48, TextAlign = ContentAlignment.MiddleCenter,
            Font = new Font("Segoe UI", 11f), ForeColor = Color.FromArgb(154, 161, 171),
        };
        Controls.Add(big);
        Controls.Add(help);
        Controls.Add(countdown);

        timer.Tick += (_, _) =>
        {
            var left = deadline - DateTime.UtcNow;
            if (left <= TimeSpan.Zero || !stillOpen()) { Close(); return; }
            countdown.Text = $"Valid for {(int)left.TotalMinutes}:{left.Seconds:00}";
        };
        timer.Start();
        countdown.Text = "Valid for 2:00";
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing) timer.Dispose();
        base.Dispose(disposing);
    }
}
