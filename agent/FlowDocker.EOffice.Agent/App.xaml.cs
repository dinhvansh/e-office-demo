using System.Windows;
namespace FlowDocker.EOffice.Agent;
public partial class App : Application {
  private SingleInstance? _instance;
  protected override async void OnStartup(StartupEventArgs e) {
    base.OnStartup(e);
    _instance = new SingleInstance();
    var candidate = e.Args.SingleOrDefault();
    if (!_instance.IsPrimary) { if (candidate is not null) await _instance.ForwardAsync(candidate); Shutdown(); return; }
    var window = new MainWindow(); _instance.MessageReceived += payload => Dispatcher.Invoke(() => window.AcceptLaunch(payload));
    window.Show(); if (candidate is not null) window.AcceptLaunch(candidate);
  }
  protected override void OnExit(ExitEventArgs e) { _instance?.Dispose(); base.OnExit(e); }
}
