using System.Windows;

namespace FlowDocker.EOffice.Agent;

public partial class SettingsWindow : Window
{
    public SettingsWindow()
    {
        InitializeComponent();
        try
        {
            var settings = AgentSettings.Load();
            Origin.Text = settings.BaseUri.ToString().TrimEnd('/');
            Startup.IsChecked = settings.StartWithWindows;
        }
        catch { Origin.Text = "https://"; }
    }

    private void Cancel_Click(object sender, RoutedEventArgs e) => DialogResult = false;

    private void Save_Click(object sender, RoutedEventArgs e)
    {
        if (!AgentSettings.TryNormalize(Origin.Text, out var origin))
        {
            System.Windows.MessageBox.Show("Origin phải là HTTPS hợp lệ; HTTP chỉ được dùng với localhost.", "Cấu hình không hợp lệ", MessageBoxButton.OK, MessageBoxImage.Warning);
            return;
        }
        AgentSettings.Save(origin, Startup.IsChecked == true);
        StartupRegistration.Set(Startup.IsChecked == true);
        DialogResult = true;
    }
}
