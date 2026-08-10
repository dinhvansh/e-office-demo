using System.Windows;

namespace FlowDocker.EOffice.Agent;

public partial class App : System.Windows.Application
{
    private SingleInstance? _instance;
    private System.Windows.Forms.NotifyIcon? _tray;
    private MainWindow? _window;
    private AgentLoopbackServer? _loopback;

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
        _window.UserAttentionRequired += ShowAgent;
        _window.SettingsChanged += () =>
        {
            try { _loopback?.UpdateSettings(AgentSettings.Load()); }
            catch { AgentDiagnostics.WriteError("LOOPBACK_CONFIG_RELOAD_FAILED"); }
        };
        _window.Closed += (_, _) => { if (!_window.AllowExit) _window.Hide(); };
        _tray = new System.Windows.Forms.NotifyIcon
        {
            Icon = LoadApplicationIcon(),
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
            if (SigningLaunch.IsHealthProbe(payload)) _window.AcceptProbe();
            else if (!_window.AcceptLaunch(payload)) ShowAgent();
        });
        if (candidate is not null)
        {
            if (SigningLaunch.IsHealthProbe(candidate)) _window.AcceptProbe();
            else if (!_window.AcceptLaunch(candidate)) ShowAgent();
        }
        try
        {
            _loopback = await AgentLoopbackServer.StartAsync(AgentSettings.Load(), async sessionId =>
            {
                var operation = await Dispatcher.InvokeAsync(() => _window.AcceptBackgroundStartAsync(sessionId));
                var result = await operation;
                if (result.Status == AgentStartStatus.NeedsUserAttention)
                    Dispatcher.Invoke(ShowAgent);
                else if (result.Status is AgentStartStatus.Accepted or AgentStartStatus.AlreadyRunning)
                    Dispatcher.Invoke(() => _window.Hide());
                return result;
            }, onUntrustedOrigin: origin => Dispatcher.Invoke(() =>
            {
                _window.ShowUntrustedOrigin(origin);
                ShowAgent();
            }));
        }
        catch
        {
            AgentDiagnostics.WriteError("LOOPBACK_STARTUP_FAILED");
        }
    }

    private void ShowAgent()
    {
        if (_window is not null) WindowActivation.BringToForeground(_window);
    }

    private static System.Drawing.Icon LoadApplicationIcon()
    {
        var resource = GetResourceStream(
            new Uri("pack://application:,,,/Assets/flowdocker-agent.ico"));
        if (resource is null)
            throw new InvalidOperationException("Không tìm thấy icon FlowDocker Agent.");

        using var icon = new System.Drawing.Icon(resource.Stream);
        return (System.Drawing.Icon)icon.Clone();
    }

    protected override void OnExit(ExitEventArgs e)
    {
        if (_tray is not null)
        {
            _tray.Visible = false;
            _tray.Dispose();
        }
        if (_loopback is not null)
            _loopback.DisposeAsync().AsTask().GetAwaiter().GetResult();
        _instance?.Dispose();
        base.OnExit(e);
    }
}
