using System.Diagnostics;
using System.Security.Cryptography.X509Certificates;
using System.Windows;
using System.Windows.Threading;

namespace FlowDocker.EOffice.Agent;

public partial class MainWindow : Window
{
    public bool AllowExit { get; set; }
    public event Action? UserAttentionRequired;
    public event Action? SettingsChanged;

    private readonly CertificateStore _store = new();
    private readonly DispatcherTimer _tokenPollTimer;
    private PendingSigningRequest? _pending;
    private CancellationTokenSource? _activeCancellation;
    private IReadOnlyList<SigningCertificate> _certificates = [];
    private CertificateInventory _inventory = new([], [], 0);
    private bool _isSigning;
    private string? _activeSessionId;

    public MainWindow()
    {
        InitializeComponent();
        _tokenPollTimer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(3) };
        _tokenPollTimer.Tick += (_, _) => { if (!_isSigning) RefreshCertificates(false); };
        _tokenPollTimer.Start();
        SetTrayStatus();
        ClearSession();
        RefreshCertificates(true);
    }

    private void Refresh_Click(object sender, RoutedEventArgs e) => RefreshCertificates(true);

    private void Certificates_SelectionChanged(object sender, System.Windows.Controls.SelectionChangedEventArgs e)
    {
        UpdateSignButton();
        if (_pending?.Background == true && !_isSigning && _certificates.Count > 1 &&
            Certificates.SelectedItem is SigningCertificate selected)
            _ = BeginSigningAsync(selected);
    }

    public void RefreshFromTray() => RefreshCertificates(true);

    public void SetTrayStatus()
    {
        try
        {
            var settings = AgentSettings.Load();
            Connection.Text = $"Kết nối E-Office: {settings.BaseUri.Host}";
        }
        catch
        {
            Connection.Text = "Chưa cấu hình E-Office trusted origin";
        }
    }

    public void ShowSettings()
    {
        var dialog = new SettingsWindow();
        if (dialog.ShowDialog() == true)
        {
            SetTrayStatus();
            SettingsChanged?.Invoke();
        }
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
        if (_pending is null) return;
        ClearSession();
        SetStatus("Đã hủy yêu cầu ký chưa kích hoạt.");
    }

    private void RefreshCertificates(bool userInitiated, bool measure = false, bool resumePending = true)
    {
        var stopwatch = Stopwatch.StartNew();
        if (userInitiated) SetStatus("Đang kiểm tra USB Token và chứng thư số…");
        try
        {
            var previousCount = _certificates.Count;
            _inventory = _store.GetInventory();
            _certificates = _inventory.Valid;
            Certificates.ItemsSource = _certificates;
            RejectedCertificates.ItemsSource = _inventory.Rejected;
            RejectedSection.Visibility = _inventory.Rejected.Count > 0 ? Visibility.Visible : Visibility.Collapsed;

            if (_certificates.Count == 1)
                Certificates.SelectedItem = _certificates[0];
            else if (Certificates.SelectedItem is not SigningCertificate selected ||
                     !_certificates.Any(item => item.Thumbprint == selected.Thumbprint))
                Certificates.SelectedItem = null;

            if (_inventory.EnumeratedCount == 0)
            {
                TokenStatus.Text = previousCount > 0 ? "USB Token đã bị rút" : "Không tìm thấy USB Token";
                TokenStatus.Foreground = System.Windows.Media.Brushes.DarkOrange;
            }
            else if (_certificates.Count == 0)
            {
                TokenStatus.Text = $"Đã tìm thấy {_inventory.EnumeratedCount} chứng thư số nhưng không chứng thư nào hợp lệ";
                TokenStatus.Foreground = System.Windows.Media.Brushes.Firebrick;
            }
            else
            {
                TokenStatus.Text = $"Đã tìm thấy {_certificates.Count} chứng thư số hợp lệ";
                TokenStatus.Foreground = System.Windows.Media.Brushes.ForestGreen;
            }

            var refreshMessage = AgentUiState.CertificateRefreshMessage(previousCount, _certificates.Count, userInitiated);
            if (!_isSigning && refreshMessage is not null) SetStatus(refreshMessage);
        }
        catch
        {
            _inventory = new CertificateInventory([], [], 0);
            _certificates = [];
            Certificates.ItemsSource = _certificates;
            RejectedCertificates.ItemsSource = _inventory.Rejected;
            RejectedSection.Visibility = Visibility.Collapsed;
            TokenStatus.Text = "Lỗi kiểm tra USB Token";
            TokenStatus.Foreground = System.Windows.Media.Brushes.Firebrick;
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

    public void AcceptProbe() => SetStatus("Agent sẵn sàng nhận yêu cầu ký từ E-Office.");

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
        RefreshCertificates(false, true, false);
        if (BackgroundSigningPolicy.Decide(_inventory.EnumeratedCount, _certificates.Count) == BackgroundCertificateDecision.AutoStart &&
            Certificates.SelectedItem is SigningCertificate selected)
        {
            SetStatus("Đã tìm thấy chứng thư số hợp lệ. Đang tự động bắt đầu ký…");
            _ = BeginSigningAsync(selected);
            return true;
        }

        SetAttentionStatus();
        UpdateSignButton();
        return false;
    }

    public Task<AgentStartResult> AcceptBackgroundStartAsync(string sessionId)
    {
        if (!SessionReference.IsValid(sessionId))
            return Task.FromResult(new AgentStartResult(AgentStartStatus.InvalidSession, "INVALID_SESSION_REFERENCE"));
        if (_isSigning)
            return Task.FromResult(new AgentStartResult(
                _activeSessionId == sessionId ? AgentStartStatus.AlreadyRunning : AgentStartStatus.NeedsUserAttention,
                _activeSessionId == sessionId ? null : "ANOTHER_SESSION_RUNNING"));
        if (_pending is not null && _pending.SessionId != sessionId)
            return Task.FromResult(new AgentStartResult(AgentStartStatus.NeedsUserAttention, "ANOTHER_SESSION_PENDING"));
        if (_pending?.SessionId == sessionId)
            return Task.FromResult(new AgentStartResult(AgentStartStatus.AlreadyRunning));

        _pending = new PendingSigningRequest(sessionId, null, true);
        PrepareSessionDisplay(sessionId);
        RefreshCertificates(false, true, false);
        if (BackgroundSigningPolicy.Decide(_inventory.EnumeratedCount, _certificates.Count) == BackgroundCertificateDecision.AutoStart &&
            Certificates.SelectedItem is SigningCertificate selected)
        {
            SetStatus("Đã tìm thấy chứng thư số hợp lệ. Đang yêu cầu mã PIN…");
            _ = BeginSigningAsync(selected);
            return Task.FromResult(new AgentStartResult(AgentStartStatus.Accepted));
        }

        SetAttentionStatus();
        UpdateSignButton();
        return Task.FromResult(new AgentStartResult(
            AgentStartStatus.NeedsUserAttention,
            _inventory.EnumeratedCount == 0
                ? "CERTIFICATE_NOT_FOUND"
                : _certificates.Count == 0
                    ? "CERTIFICATE_INVALID"
                    : "CERTIFICATE_SELECTION_REQUIRED"));
    }

    private void PrepareSessionDisplay(string sessionId)
    {
        DocumentName.Text = "Đang tải thông tin tài liệu từ E-Office…";
        SessionIdText.Text = $"Mã phiên: {ShortSessionId(sessionId)}";
        SessionExpiryText.Text = "Hết hạn: sẽ kiểm tra khi kích hoạt";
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
            client = new EOfficeAgentClient(AgentSettings.Load());
            await AgentDiagnostics.MeasureAsync("session_activation", () => pending.Launch is not null
                ? client.ActivateAsync(pending.Launch, cancellation.Token)
                : client.ActivateByReferenceAsync(sessionId, cancellation.Token));
            activated = true;

            state.MoveTo(AgentState.FetchingManifest);
            SetStatus("Đang tải phiên ký…");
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
            var source = temp.CreatePdfPath();
            await AgentDiagnostics.MeasureAsync("source_fetch", () => client.DownloadSourceAsync(manifest, source, cancellation.Token));
            state.MoveTo(AgentState.VerifyingSource);
            SetStatus("Đang kiểm tra SHA-256 và PDF…");
            if (!_certificates.Any(item => item.Thumbprint == selected.Thumbprint))
                throw new InvalidOperationException("TOKEN_REMOVED");

            state.MoveTo(AgentState.SelectingCertificate);
            state.MoveTo(AgentState.WaitingForPin);
            SetStatus("Đang yêu cầu mã PIN từ phần mềm USB Token…");
            await Dispatcher.Yield(DispatcherPriority.Render);
            SetStatus("Vui lòng nhập mã PIN trong cửa sổ bảo mật của nhà cung cấp.");

            var signed = temp.CreatePdfPath();
            state.MoveTo(AgentState.Signing);
            await AgentDiagnostics.MeasureAsync("local_signing", () =>
                new DssBridgeClient().SignAndValidateAsync(source, signed, manifest, selected, temp, cancellation.Token));
            state.MoveTo(AgentState.VerifyingResult);
            SetStatus("Đang kiểm tra chữ ký PDF…");
            state.MoveTo(AgentState.Uploading);
            SetStatus("Đang gửi kết quả về E-Office…");
            await AgentDiagnostics.MeasureAsync("result_upload", () =>
                client.UploadResultAsync(manifest, signed, selected, cancellation.Token));
            received = true;
            state.MoveTo(AgentState.ResultReceived);
            SetStatus("Ký số thành công");
            ClearSession(false);
        }
        catch (OperationCanceledException)
        {
            if (state.State is not (AgentState.ResultReceived or AgentState.Cancelled or AgentState.Expired))
                state.MoveTo(AgentState.Cancelled);
            if (activated && !received && client is not null)
                await client.FailAsync(sessionId, "USER_CANCELLED", "Người dùng đã hủy thao tác.", CancellationToken.None);
            AgentDiagnostics.WriteError("USER_CANCELLED");
            SetStatus("Người dùng đã hủy thao tác ký số.");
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
            SetStatus(AgentFailure.UserMessage(code));
            UserAttentionRequired?.Invoke();
            ClearSession(false);
        }
        finally
        {
            client?.Dispose();
            _activeCancellation = null;
            _activeSessionId = null;
            _isSigning = false;
            Cancel.IsEnabled = false;
            RefreshCertificates(false);
            UpdateSignButton();
        }
    }

    private void ClearSession(bool resetStatus = true)
    {
        _pending = null;
        DocumentName.Text = "Chưa có yêu cầu ký từ E-Office.";
        SessionIdText.Text = "Mã phiên: —";
        SessionExpiryText.Text = "Hết hạn: —";
        Cancel.IsEnabled = false;
        if (resetStatus) SetStatus("Chưa có yêu cầu ký từ E-Office.");
        UpdateSignButton();
    }

    private void UpdateSignButton() =>
        Sign.IsEnabled = !_isSigning && _pending is not null && Certificates.SelectedItem is SigningCertificate;

    private void SetStatus(string message) => Status.Text = message;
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
    public string Validity => $"{Certificate.NotBefore:dd/MM/yyyy} – {Certificate.NotAfter:dd/MM/yyyy}";
    public string Serial => Certificate.SerialNumber;
    public string Thumbprint => Certificate.Thumbprint ?? "—";
    public bool IsDevelopment =>
        Subject.Contains("localhost", StringComparison.OrdinalIgnoreCase) ||
        Issuer.Contains("localhost", StringComparison.OrdinalIgnoreCase);
}
