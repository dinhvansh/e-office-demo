using System.Windows;

namespace FlowDocker.EOffice.Agent;

public partial class App : System.Windows.Application
{
    private SingleInstance? _instance;
    private System.Windows.Forms.NotifyIcon? _tray;
    private MainWindow? _window;

    protected override async void OnStartup(StartupEventArgs e)
    {
        base.OnStartup(e);
        _instance = new SingleInstance();
        var candidate = e.Args.SingleOrDefault();
        if (!_instance.IsPrimary)
        {
            if (candidate is not null) await _instance.ForwardAsync(candidate);
            Shutdown();
            return;
        }

        _window = new MainWindow();
        _window.Closed += (_, _) => { if (!_window.AllowExit) _window.Hide(); };
        _tray = new System.Windows.Forms.NotifyIcon
        {
            Icon = System.Drawing.SystemIcons.Application,
            Visible = true,
            Text = "FlowDocker E-Office Agent"
        };
        var menu = new System.Windows.Forms.ContextMenuStrip();
        menu.Items.Add("Mở FlowDocker Agent", null, (_, _) => ShowAgent());
        menu.Items.Add("Trạng thái", null, (_, _) => { ShowAgent(); _window.SetTrayStatus(); });
        menu.Items.Add("Cấu hình E-Office", null, (_, _) => { ShowAgent(); _window.ShowSettings(); });
        menu.Items.Add("Kiểm tra USB Token", null, (_, _) => { ShowAgent(); _window.RefreshFromTray(); });
        menu.Items.Add("Thoát hoàn toàn", null, (_, _) => { _window.AllowExit = true; Shutdown(); });
        _tray.ContextMenuStrip = menu;
        _tray.DoubleClick += (_, _) => ShowAgent();
        _instance.MessageReceived += payload => Dispatcher.Invoke(() =>
        {
            ShowAgent();
            if (SigningLaunch.IsHealthProbe(payload)) _window.AcceptProbe(); else _window.AcceptLaunch(payload);
        });
        if (candidate is not null)
        {
            ShowAgent();
            if (SigningLaunch.IsHealthProbe(candidate)) _window.AcceptProbe(); else _window.AcceptLaunch(candidate);
        }
    }

    private void ShowAgent()
    {
        _window?.Show();
        _window?.Activate();
        if (_window is not null) _window.WindowState = WindowState.Normal;
    }

    protected override void OnExit(ExitEventArgs e)
    {
        if (_tray is not null)
        {
            _tray.Visible = false;
            _tray.Dispose();
        }
        _instance?.Dispose();
        base.OnExit(e);
    }
}
