using System.Windows;

namespace FlowDocker.EOffice.Agent;

public partial class SettingsWindow : Window
{
    public SettingsWindow(string? suggestedBrowserOrigin = null)
    {
        InitializeComponent();
        try
        {
            var settings = AgentSettings.Load();
            ApiOrigin.Text = settings.BaseUri.ToString().TrimEnd('/');
            BrowserOrigin.Text = settings.TrustedOrigins.FirstOrDefault()?.ToString().TrimEnd('/') ?? ApiOrigin.Text;
            Startup.IsChecked = settings.StartWithWindows;
        }
        catch { ApiOrigin.Text = "https://"; BrowserOrigin.Text = "https://"; }
        if (AgentSettings.TryNormalize(suggestedBrowserOrigin, out var suggestedOrigin))
        {
            BrowserOrigin.Text = suggestedOrigin.ToString().TrimEnd('/');
            OriginHelp.Text = "Origin vừa bị từ chối đã được điền sẵn. Hãy kiểm tra rồi lưu để cấp quyền kết nối.";
            OriginHelp.Foreground = new System.Windows.Media.SolidColorBrush(
                (System.Windows.Media.Color)System.Windows.Media.ColorConverter.ConvertFromString("#B45309"));
        }
    }

    private void Cancel_Click(object sender, RoutedEventArgs e) => DialogResult = false;

    private void Save_Click(object sender, RoutedEventArgs e)
    {
        if (!AgentSettings.TryNormalize(ApiOrigin.Text, out var apiOrigin) ||
            !AgentSettings.TryNormalize(BrowserOrigin.Text, out var browserOrigin))
        {
            System.Windows.MessageBox.Show("API URL và Web Origin phải là HTTPS hợp lệ; HTTP chỉ được dùng với localhost.", "Cấu hình không hợp lệ", MessageBoxButton.OK, MessageBoxImage.Warning);
            return;
        }
        AgentSettings.Save(apiOrigin, browserOrigin, Startup.IsChecked == true);
        StartupRegistration.Set(Startup.IsChecked == true);
        DialogResult = true;
    }
}
