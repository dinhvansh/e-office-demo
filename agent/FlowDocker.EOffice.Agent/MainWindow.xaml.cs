using System.Diagnostics;
using System.Security.Cryptography.X509Certificates;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Threading;

namespace FlowDocker.EOffice.Agent;

public partial class MainWindow : Window
{
    public bool AllowExit { get; set; }
    public event Action? UserAttentionRequired;
    public event Action? SettingsChanged;

    private readonly CertificateStore _store = new();
    private readonly CertificateInventoryLoader _inventoryLoader;
    private readonly DispatcherTimer _tokenPollTimer;
    private PendingSigningRequest? _pending;
    private CancellationTokenSource? _activeCancellation;
    private IReadOnlyList<SigningCertificate> _certificates = [];
    private CertificateInventory _inventory = new([], [], 0);
    private bool _isSigning;
    private string? _activeSessionId;
    private string? _blockedOrigin;

    public MainWindow()
    {
        InitializeComponent();
        _inventoryLoader = new CertificateInventoryLoader(_store.GetInventory);
        _tokenPollTimer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(3) };
        _tokenPollTimer.Tick += async (_, _) =>
        {
            if (!_isSigning && !_inventoryLoader.IsLoading)
                await RefreshCertificatesAsync(false);
        };
        _tokenPollTimer.Start();
        SetTrayStatus();
        ClearSession();
        Loaded += async (_, _) => await RefreshCertificatesAsync(true);
    }

    private async void Refresh_Click(object sender, RoutedEventArgs e) =>
        await RefreshCertificatesAsync(true);

    private void Certificates_SelectionChanged(object sender, System.Windows.Controls.SelectionChangedEventArgs e)
    {
        UpdateSignButton();
    }

    private void CertificateRow_Click(object sender, MouseButtonEventArgs e)
    {
        if (sender is FrameworkElement { DataContext: SigningCertificate certificate })
            Certificates.SelectedItem = certificate;
    }

    private void CopyCertificateValue_Click(object sender, RoutedEventArgs e)
    {
        if (sender is System.Windows.Controls.Button { Tag: string value } && !string.IsNullOrWhiteSpace(value))
            System.Windows.Clipboard.SetText(value);
        e.Handled = true;
    }

    public async void RefreshFromTray() => await RefreshCertificatesAsync(true);

    public void SetTrayStatus()
    {
        try
        {
            var settings = AgentSettings.Load();
            Connection.Text = $"E-Office: {settings.BaseUri.Host}";
            SetChip(ConnectionChip, Connection, "#ECFDF5", "#047857");
        }
        catch
        {
            Connection.Text = "Chưa cấu hình E-Office";
            SetChip(ConnectionChip, Connection, "#FEF2F2", "#B91C1C");
        }
    }

    public void ShowSettings()
    {
        var dialog = new SettingsWindow(_blockedOrigin);
        if (dialog.ShowDialog() == true)
        {
            ClearOriginWarning();
            SetTrayStatus();
            SettingsChanged?.Invoke();
        }
    }

    public void ShowUntrustedOrigin(string origin)
    {
        _blockedOrigin = origin;
        Status.Text = $"Website {origin} chưa được phép kết nối. Mở cấu hình và đặt đúng Web Origin được phép.";
        StatusBanner.Background = Brush("#FEF2F2");
        StatusBanner.BorderBrush = Brush("#FCA5A5");
        Status.Foreground = Brush("#991B1B");
        OriginSettingsButton.Visibility = Visibility.Visible;
        Connection.Text = $"Chưa cấp quyền: {(Uri.TryCreate(origin, UriKind.Absolute, out var uri) ? uri.Host : origin)}";
        SetChip(ConnectionChip, Connection, "#FEF2F2", "#B91C1C");
    }

    private void OriginSettings_Click(object sender, RoutedEventArgs e) => ShowSettings();

    private void ClearOriginWarning()
    {
        _blockedOrigin = null;
        StatusBanner.Background = Brush("#EFF6FF");
        StatusBanner.BorderBrush = Brush("#BFDBFE");
        Status.Foreground = Brush("#1E3A8A");
        OriginSettingsButton.Visibility = Visibility.Collapsed;
    }

    private void Window_Closing(object? sender, System.ComponentModel.CancelEventArgs e)
    {
        if (!AllowExit)
        {
            e.Cancel = true;
            Hide();
        }
    }

    private void Cancel_Click(object sender, RoutedEventArgs e)
    {
        if (_activeCancellation is not null)
        {
            _activeCancellation.Cancel();
            return;
        }
        if (_pending is null)
        {
            Hide();
            return;
        }
        ClearSession();
        SetStatus("Đã hủy yêu cầu ký chưa kích hoạt.");
    }

    private async Task RefreshCertificatesAsync(
        bool userInitiated,
        bool measure = false,
        bool resumePending = true)
    {
        var stopwatch = Stopwatch.StartNew();
        if (userInitiated)
        {
            ShowCertificateList();
            TokenStatus.Text = "Đang kiểm tra thiết bị…";
            SetChip(TokenChip, TokenStatus, "#EFF6FF", "#1D4ED8");
            SetStatus("Đang kiểm tra USB Token và chứng thư số…");
        }
        try
        {
            var previousCount = _certificates.Count;
            _inventory = await _inventoryLoader.LoadAsync(TimeSpan.FromSeconds(8));
            _certificates = _inventory.Valid;
            Certificates.ItemsSource = _certificates;
            RejectedCertificates.ItemsSource = _inventory.Rejected;
            RejectedSection.Visibility = _inventory.Rejected.Count > 0 ? Visibility.Visible : Visibility.Collapsed;
            RejectedHeader.Text = $"Không sử dụng được ({_inventory.Rejected.Count})";

            if (_certificates.Count == 1)
                Certificates.SelectedItem = _certificates[0];
            else if (Certificates.SelectedItem is not SigningCertificate selected ||
                     !_certificates.Any(item => item.Thumbprint == selected.Thumbprint))
                Certificates.SelectedItem = null;

            if (_inventory.EnumeratedCount == 0)
            {
                TokenStatus.Text = previousCount > 0 ? "USB Token đã bị rút" : "Không tìm thấy USB Token";
                SetChip(TokenChip, TokenStatus, "#FFF7ED", "#B45309");
            }
            else if (_certificates.Count == 0)
            {
                TokenStatus.Text = $"{_inventory.EnumeratedCount} chứng thư · 0 hợp lệ";
                SetChip(TokenChip, TokenStatus, "#FEF2F2", "#B91C1C");
            }
            else
            {
                TokenStatus.Text = $"{_certificates.Count} chứng thư hợp lệ";
                SetChip(TokenChip, TokenStatus, "#ECFDF5", "#047857");
            }

            var refreshMessage = AgentUiState.CertificateRefreshMessage(previousCount, _certificates.Count, userInitiated);
            if (!_isSigning && refreshMessage is not null) SetStatus(refreshMessage);
        }
        catch (TimeoutException)
        {
            TokenStatus.Text = "Middleware không phản hồi";
            SetChip(TokenChip, TokenStatus, "#FEF2F2", "#B91C1C");
            if (!_isSigning)
                SetStatus("Phần mềm USB Token không phản hồi. Agent vẫn đang chạy; hãy kiểm tra middleware rồi thử lại.");
            AgentDiagnostics.WriteError("MIDDLEWARE_TIMEOUT");
        }
        catch
        {
            _inventory = new CertificateInventory([], [], 0);
            _certificates = [];
            Certificates.ItemsSource = _certificates;
            RejectedCertificates.ItemsSource = _inventory.Rejected;
            RejectedSection.Visibility = Visibility.Collapsed;
            TokenStatus.Text = "Lỗi kiểm tra USB Token";
            SetChip(TokenChip, TokenStatus, "#FEF2F2", "#B91C1C");
            if (!_isSigning) SetStatus("Không thể đọc USB Token hoặc middleware nhà cung cấp.");
        }
        finally
        {
            stopwatch.Stop();
            if (userInitiated || measure) AgentDiagnostics.WriteDuration("certificate_enumeration", stopwatch.Elapsed);
        }

        UpdateSignButton();
        if (resumePending && _pending?.Background == true && !_isSigning &&
            _certificates.Count == 1 && Certificates.SelectedItem is SigningCertificate only)
        {
            SetStatus("Đã tìm thấy chứng thư số hợp lệ. Đang yêu cầu mã PIN…");
            _ = BeginSigningAsync(only);
        }
    }

    public void AcceptProbe()
    {
        ClearOriginWarning();
        SetTrayStatus();
        SetStatus("Agent sẵn sàng nhận yêu cầu ký từ E-Office.");
    }

    // Returns true when the legacy URI can continue without showing the main window.
    public bool AcceptLaunch(string uri)
    {
        if (!SigningLaunch.TryParse(uri, out var launch))
        {
            SetStatus("Liên kết ký số không hợp lệ hoặc đã bị từ chối.");
            return false;
        }
        if (_isSigning)
        {
            SetStatus("Agent đang ký tài liệu. Yêu cầu mở lặp lại đã được bỏ qua.");
            return _activeSessionId == launch!.SessionId;
        }
        if (_pending is not null && _pending.SessionId != launch!.SessionId)
        {
            SetStatus("Một phiên ký khác đang mở. Hoàn tất hoặc hủy phiên hiện tại trước.");
            return false;
        }

        _pending = new PendingSigningRequest(launch!.SessionId, launch, false);
        PrepareSessionDisplay(launch.SessionId);
        _ = RefreshLaunchCertificatesAsync();
        return false;
    }

    private async Task RefreshLaunchCertificatesAsync()
    {
        await RefreshCertificatesAsync(false, true, false);
        if (_pending is null || _isSigning) return;

        if (BackgroundSigningPolicy.Decide(_inventory.EnumeratedCount, _certificates.Count) ==
                BackgroundCertificateDecision.AutoStart &&
            Certificates.SelectedItem is SigningCertificate selected)
        {
            SetStatus("Đã tìm thấy chứng thư số hợp lệ. Đang tự động bắt đầu ký…");
            await BeginSigningAsync(selected);
            return;
        }

        SetAttentionStatus();
        UpdateSignButton();
    }

    public async Task<AgentStartResult> AcceptBackgroundStartAsync(string sessionId)
    {
        if (!SessionReference.IsValid(sessionId))
            return new AgentStartResult(AgentStartStatus.InvalidSession, "INVALID_SESSION_REFERENCE");
        if (_isSigning)
            return new AgentStartResult(
                _activeSessionId == sessionId ? AgentStartStatus.AlreadyRunning : AgentStartStatus.NeedsUserAttention,
                _activeSessionId == sessionId ? null : "ANOTHER_SESSION_RUNNING");
        if (_pending is not null && _pending.SessionId != sessionId)
            return new AgentStartResult(AgentStartStatus.NeedsUserAttention, "ANOTHER_SESSION_PENDING");
        if (_pending?.SessionId == sessionId)
            return new AgentStartResult(AgentStartStatus.AlreadyRunning);

        _pending = new PendingSigningRequest(sessionId, null, true);
        PrepareSessionDisplay(sessionId);
        await RefreshCertificatesAsync(false, true, false);
        if (BackgroundSigningPolicy.Decide(_inventory.EnumeratedCount, _certificates.Count) == BackgroundCertificateDecision.AutoStart &&
            Certificates.SelectedItem is SigningCertificate selected)
        {
            SetStatus("Đã tìm thấy chứng thư số hợp lệ. Đang yêu cầu mã PIN…");
            _ = BeginSigningAsync(selected);
            return new AgentStartResult(AgentStartStatus.Accepted);
        }

        SetAttentionStatus();
        UpdateSignButton();
        return new AgentStartResult(
            AgentStartStatus.NeedsUserAttention,
            _inventory.EnumeratedCount == 0
                ? "CERTIFICATE_NOT_FOUND"
                : _certificates.Count == 0
                    ? "CERTIFICATE_INVALID"
                    : "CERTIFICATE_SELECTION_REQUIRED");
    }

    private void PrepareSessionDisplay(string sessionId)
    {
        ShowCertificateList();
        DocumentName.Text = "Đang tải thông tin tài liệu từ E-Office…";
        SessionIdText.Text = $"Mã phiên: {ShortSessionId(sessionId)}";
        SessionExpiryText.Text = "Hết hạn: sẽ kiểm tra khi kích hoạt";
        SessionStateText.Text = "Đang chuẩn bị";
        Cancel.Content = "Hủy";
        Cancel.IsEnabled = true;
        SetStatus("Đang kiểm tra USB Token…");
    }

    private void SetAttentionStatus()
    {
        if (_inventory.EnumeratedCount == 0)
            SetStatus("Không tìm thấy USB Token hoặc chứng thư số.");
        else if (_certificates.Count == 0)
            SetStatus("Đã tìm thấy USB Token nhưng không có chứng thư số hợp lệ để ký.");
        else
            SetStatus("Đã tìm thấy nhiều chứng thư số hợp lệ. Hãy chọn chứng thư cần dùng.");
    }

    private async void Sign_Click(object sender, RoutedEventArgs e)
    {
        if (Certificates.SelectedItem is SigningCertificate selected) await BeginSigningAsync(selected);
        else UpdateSignButton();
    }

    private async Task BeginSigningAsync(SigningCertificate selected)
    {
        if (_pending is null || _isSigning)
        {
            UpdateSignButton();
            return;
        }

        var pending = _pending;
        var sessionId = pending.SessionId;
        _pending = null;
        _activeSessionId = sessionId;
        _isSigning = true;
        ShowSigningProgress(
            "Đang chuẩn bị tài liệu",
            "Agent đang kích hoạt phiên ký an toàn với E-Office.");
        SessionStateText.Text = "Đang xử lý";
        UpdateSignButton();
        Cancel.IsEnabled = true;
        using var cancellation = new CancellationTokenSource();
        _activeCancellation = cancellation;
        using var temp = new SecureTempFiles();
        EOfficeAgentClient? client = null;
        var activated = false;
        var received = false;
        var state = new AgentStateMachine();
        try
        {
            state.MoveTo(AgentState.Activating);
            SetStatus("Đang kết nối FlowDocker Agent…");
            ShowSigningProgress("Đang kết nối E-Office", "Đang kích hoạt phiên ký và kiểm tra quyền truy cập.");
            client = new EOfficeAgentClient(AgentSettings.Load());
            await AgentDiagnostics.MeasureAsync("session_activation", () => pending.Launch is not null
                ? client.ActivateAsync(pending.Launch, cancellation.Token)
                : client.ActivateByReferenceAsync(sessionId, cancellation.Token));
            activated = true;

            state.MoveTo(AgentState.FetchingManifest);
            SetStatus("Đang tải phiên ký…");
            ShowSigningProgress("Đang tải yêu cầu ký", "Đang nhận thông tin tài liệu và thời hạn phiên.");
            var manifest = await AgentDiagnostics.MeasureAsync("manifest_fetch", () => client.GetManifestAsync(sessionId, cancellation.Token));
            if (manifest.ExpiresAt <= DateTimeOffset.UtcNow)
            {
                state.MoveTo(AgentState.Expired);
                throw new InvalidOperationException("SESSION_EXPIRED");
            }
            DocumentName.Text = manifest.DocumentName;
            SessionIdText.Text = $"Mã phiên: {ShortSessionId(sessionId)}";
            SessionExpiryText.Text = $"Hết hạn: {manifest.ExpiresAt.LocalDateTime:HH:mm:ss dd/MM/yyyy}";

            state.MoveTo(AgentState.Downloading);
            SetStatus("Đang tải PDF để ký…");
            ShowSigningProgress("Đang chuẩn bị tài liệu", "Đang tải PDF nguồn từ E-Office.");
            var source = temp.CreatePdfPath();
            await AgentDiagnostics.MeasureAsync("source_fetch", () => client.DownloadSourceAsync(manifest, source, cancellation.Token));
            state.MoveTo(AgentState.VerifyingSource);
            SetStatus("Đang kiểm tra SHA-256 và PDF…");
            ShowSigningProgress("Đang xác minh tài liệu", "Đang kiểm tra SHA-256 và cấu trúc PDF trước khi ký.");
            if (!_certificates.Any(item => item.Thumbprint == selected.Thumbprint))
                throw new InvalidOperationException("TOKEN_REMOVED");

            state.MoveTo(AgentState.SelectingCertificate);
            state.MoveTo(AgentState.WaitingForPin);
            SetStatus("Đang yêu cầu mã PIN từ phần mềm USB Token…");
            ShowSigningProgress(
                "Đang chờ xác nhận USB Token",
                "Vui lòng nhập PIN trong cửa sổ bảo mật của Viettel-CA. Không rút USB Token.",
                waitingForPin: true);
            await Dispatcher.Yield(DispatcherPriority.Render);
            SetStatus("Vui lòng nhập mã PIN trong cửa sổ bảo mật của nhà cung cấp.");

            var signed = temp.CreatePdfPath();
            state.MoveTo(AgentState.Signing);
            ShowSigningProgress("Đang tạo chữ ký số", "USB Token đang ký tài liệu. Không rút thiết bị.");
            await AgentDiagnostics.MeasureAsync("local_signing", () =>
                new DssBridgeClient().SignAndValidateAsync(source, signed, manifest, selected, temp, cancellation.Token));
            state.MoveTo(AgentState.VerifyingResult);
            SetStatus("Đang kiểm tra chữ ký PDF…");
            ShowSigningProgress("Đang xác minh chữ ký", "Đang kiểm tra tính toàn vẹn của PDF đã ký.");
            state.MoveTo(AgentState.Uploading);
            SetStatus("Đang gửi kết quả về E-Office…");
            ShowSigningProgress("Đang gửi về E-Office", "Đang chuyển PDF đã ký và chờ backend xác nhận.");
            await AgentDiagnostics.MeasureAsync("result_upload", () =>
                client.UploadResultAsync(manifest, signed, selected, cancellation.Token));
            received = true;
            state.MoveTo(AgentState.ResultReceived);
            SetStatus("Ký số thành công");
            SessionStateText.Text = "Hoàn tất";
            ShowCompletion();
            await Task.Delay(TimeSpan.FromMilliseconds(1500));
            ClearSession(false);
            Hide();
        }
        catch (OperationCanceledException)
        {
            if (state.State is not (AgentState.ResultReceived or AgentState.Cancelled or AgentState.Expired))
                state.MoveTo(AgentState.Cancelled);
            if (activated && !received && client is not null)
                await client.FailAsync(sessionId, "USER_CANCELLED", "Người dùng đã hủy thao tác.", CancellationToken.None);
            AgentDiagnostics.WriteError("USER_CANCELLED");
            ShowCertificateList();
            SetStatus("Người dùng đã hủy thao tác ký số.");
            SessionStateText.Text = "Đã hủy";
            UserAttentionRequired?.Invoke();
            ClearSession(false);
        }
        catch (Exception error)
        {
            if (state.State is not (AgentState.ResultReceived or AgentState.Failed or AgentState.Expired))
                state.MoveTo(AgentState.Failed);
            var code = AgentFailure.CodeFor(error);
            if (activated && !received && client is not null)
                await client.FailAsync(sessionId, code, "Không thể hoàn tất ký số trên máy người dùng.", CancellationToken.None);
            AgentDiagnostics.WriteError(code);
            AgentDiagnostics.WriteFailureDetail(error.Message);
            ShowCertificateList();
            SetStatus(AgentFailure.UserMessage(code));
            SessionStateText.Text = "Cần xử lý";
            UserAttentionRequired?.Invoke();
            ClearSession(false);
        }
        finally
        {
            client?.Dispose();
            _activeCancellation = null;
            _activeSessionId = null;
            _isSigning = false;
            _ = RefreshCertificatesAsync(false);
            UpdateSignButton();
        }
    }

    private void ClearSession(bool resetStatus = true)
    {
        _pending = null;
        DocumentName.Text = "Chưa có yêu cầu ký";
        SessionIdText.Text = "Mã phiên: —";
        SessionExpiryText.Text = "Hết hạn: —";
        SessionStateText.Text = "Chờ yêu cầu";
        if (resetStatus)
        {
            ShowCertificateList();
            SetStatus("Hãy thực hiện thao tác ký từ E-Office.");
        }
        UpdateSignButton();
    }

    private void UpdateSignButton()
    {
        Sign.IsEnabled = !_isSigning && _pending is not null && Certificates.SelectedItem is SigningCertificate;
        Refresh.IsEnabled = !_isSigning;
        Cancel.Content = _isSigning || _pending is not null ? "Hủy" : "Đóng";
        Cancel.IsEnabled = true;
    }

    private void SetStatus(string message)
    {
        if (_blockedOrigin is null) Status.Text = message;
    }

    private void ShowCertificateList()
    {
        CertificatePanel.Visibility = Visibility.Visible;
        SigningProgressPanel.Visibility = Visibility.Collapsed;
        CompletionPanel.Visibility = Visibility.Collapsed;
    }

    private void ShowSigningProgress(string title, string detail, bool waitingForPin = false)
    {
        CertificatePanel.Visibility = Visibility.Collapsed;
        SigningProgressPanel.Visibility = Visibility.Visible;
        CompletionPanel.Visibility = Visibility.Collapsed;
        ProgressTitle.Text = title;
        ProgressDetail.Text = detail;
        ProgressGlyph.Text = waitingForPin ? "🔐" : "◌";
        PinNotice.Visibility = waitingForPin ? Visibility.Visible : Visibility.Collapsed;
    }

    private void ShowCompletion()
    {
        CertificatePanel.Visibility = Visibility.Collapsed;
        SigningProgressPanel.Visibility = Visibility.Collapsed;
        CompletionPanel.Visibility = Visibility.Visible;
    }

    private static void SetChip(Border border, TextBlock text, string background, string foreground)
    {
        border.Background = new SolidColorBrush(
            (System.Windows.Media.Color)System.Windows.Media.ColorConverter.ConvertFromString(background));
        text.Foreground = new SolidColorBrush(
            (System.Windows.Media.Color)System.Windows.Media.ColorConverter.ConvertFromString(foreground));
    }

    private static SolidColorBrush Brush(string value) => new(
        (System.Windows.Media.Color)System.Windows.Media.ColorConverter.ConvertFromString(value));

    private static string ShortSessionId(string id) => id.Length <= 12 ? id : $"{id[..8]}…{id[^4..]}";
}

public sealed record PendingSigningRequest(string SessionId, SigningLaunch? Launch, bool Background);

public sealed record SigningCertificate(X509Certificate2 Certificate, string Provider, string Algorithm)
{
    public string Subject => Certificate.GetNameInfo(X509NameType.SimpleName, false);
    public string Organization => Certificate.Subject.Split(',')
        .Select(value => value.Trim())
        .FirstOrDefault(value => value.StartsWith("O=", StringComparison.OrdinalIgnoreCase))?[2..] ?? "—";
    public string Issuer => Certificate.Issuer;
    public string IssuerName => Certificate.GetNameInfo(X509NameType.SimpleName, true);
    public string DisplayName => Organization == "—" ? Subject : Organization;
    public string Validity => $"{Certificate.NotBefore:dd/MM/yyyy} – {Certificate.NotAfter:dd/MM/yyyy}";
    public string ExpiryDate => Certificate.NotAfter.ToString("dd/MM/yyyy");
    public string Serial => Certificate.SerialNumber;
    public string Thumbprint => Certificate.Thumbprint ?? "—";
    public string ShortSerial => Compact(Serial);
    public string ShortThumbprint => Compact(Thumbprint);
    public bool IsDevelopment =>
        Subject.Contains("localhost", StringComparison.OrdinalIgnoreCase) ||
        Issuer.Contains("localhost", StringComparison.OrdinalIgnoreCase);

    private static string Compact(string value) =>
        value.Length <= 12 ? value : $"{value[..4]}…{value[^5..]}";
}
