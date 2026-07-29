using System.Windows;

namespace FlowDocker.EOffice.Agent;

public sealed record WindowActivationPlan(bool Show, bool Restore, bool Activate);

public static class WindowActivation
{
    public static WindowActivationPlan Plan(bool isVisible, WindowState state) =>
        new(!isVisible, state == WindowState.Minimized, true);

    public static void BringToForeground(Window window)
    {
        var plan = Plan(window.IsVisible, window.WindowState);
        if (plan.Show) window.Show();
        if (plan.Restore) window.WindowState = WindowState.Normal;
        if (!plan.Activate) return;

        // A single Topmost toggle is the WPF-safe foreground nudge used when
        // Chrome owns the foreground. It is not repeated and does not leave
        // the Agent above other applications.
        window.Activate();
        window.Topmost = true;
        window.Topmost = false;
        window.Focus();
    }
}
