using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.IO;
using System.Diagnostics;
using System.Windows;
using System.Windows.Threading;

namespace FlowDocker.EOffice.Agent;

public partial class MainWindow : Window {
  public bool AllowExit { get; set; }
  private readonly CertificateStore _store = new();
  private readonly DispatcherTimer _tokenPollTimer;
  private SigningLaunch? _launch;
  private CancellationTokenSource? _activeCancellation;
  private IReadOnlyList<SigningCertificate> _certificates = [];
  private bool _isSigning;

  public MainWindow() {
    InitializeComponent();
    _tokenPollTimer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(3) };
    _tokenPollTimer.Tick += (_, _) => { if (!_isSigning) RefreshCertificates(false); };
    _tokenPollTimer.Start();
    SetTrayStatus();
    ClearSession();
    RefreshCertificates(true);
  }

  private void Refresh_Click(object sender, RoutedEventArgs e) => RefreshCertificates(true);
  private void Certificates_SelectionChanged(object sender, System.Windows.Controls.SelectionChangedEventArgs e) => UpdateSignButton();
  public void RefreshFromTray() => RefreshCertificates(true);

  public void SetTrayStatus() {
    try { var settings = AgentSettings.Load(); Connection.Text = $"Kết nối E-Office: {settings.BaseUri.Host}"; }
    catch { Connection.Text = "Chưa cấu hình E-Office trusted origin"; }
  }

  public void ShowSettings() { var dialog = new SettingsWindow(); if (dialog.ShowDialog() == true) SetTrayStatus(); }
  private void Window_Closing(object? sender, System.ComponentModel.CancelEventArgs e) { if (!AllowExit) { e.Cancel = true; Hide(); } }

  private void Cancel_Click(object sender, RoutedEventArgs e) {
    if (_activeCancellation is not null) { _activeCancellation.Cancel(); return; }
    if (_launch is null) return;
    ClearSession();
    SetStatus("Đã hủy yêu cầu ký chưa kích hoạt.");
  }

  private void RefreshCertificates(bool userInitiated, bool measure = false) {
    var stopwatch = Stopwatch.StartNew();
    if (userInitiated) SetStatus("Đang kiểm tra USB Token và chứng thư số…");
    try {
      var previousThumbprints = _certificates.Select(x => x.Thumbprint).ToArray();
      _certificates = _store.GetSigningCertificates();
      Certificates.ItemsSource = _certificates;
      if (_certificates.Count == 1) Certificates.SelectedItem = _certificates[0];
      else if (Certificates.SelectedItem is not SigningCertificate selected || !_certificates.Any(item => item.Thumbprint == selected.Thumbprint)) Certificates.SelectedItem = null;

      if (_certificates.Count == 0) {
        TokenStatus.Text = previousThumbprints.Length > 0 ? "USB Token đã bị rút" : "Không tìm thấy USB Token";
        TokenStatus.Foreground = System.Windows.Media.Brushes.DarkOrange;
      } else {
        TokenStatus.Text = $"Đã tìm thấy {_certificates.Count} chứng thư số";
        TokenStatus.Foreground = System.Windows.Media.Brushes.ForestGreen;
      }
      var refreshMessage = AgentUiState.CertificateRefreshMessage(previousThumbprints.Length, _certificates.Count, userInitiated);
      if (!_isSigning && refreshMessage is not null) SetStatus(refreshMessage);
    } catch (Exception) {
      _certificates = [];
      Certificates.ItemsSource = _certificates;
      TokenStatus.Text = "Lỗi kiểm tra USB Token";
      TokenStatus.Foreground = System.Windows.Media.Brushes.Firebrick;
      if (!_isSigning) SetStatus("Không thể đọc USB Token hoặc middleware nhà cung cấp.");
    }
    finally {
      stopwatch.Stop();
      if (userInitiated || measure) AgentDiagnostics.WriteDuration("certificate_enumeration", stopwatch.Elapsed);
    }
    UpdateSignButton();
  }

  public void AcceptProbe() { RefreshCertificates(true); SetStatus("Agent sẵn sàng. Hãy quay lại E-Office để tiếp tục ký số USB Token."); }

  public void AcceptLaunch(string uri) {
    if (!SigningLaunch.TryParse(uri, out var launch)) { SetStatus("Liên kết ký số không hợp lệ hoặc đã bị từ chối."); return; }
    if (_isSigning) { SetStatus("Agent đang ký tài liệu. Yêu cầu mở lặp lại đã được bỏ qua."); return; }
    if (_launch is not null && _launch.SessionId != launch!.SessionId) { SetStatus("Một phiên ký khác đang mở. Hoàn tất hoặc hủy phiên hiện tại trước."); return; }
    _launch = launch;
    DocumentName.Text = "Đang chờ tải thông tin tài liệu từ E-Office…";
    SessionIdText.Text = $"Mã phiên: {ShortSessionId(launch!.SessionId)}";
    SessionExpiryText.Text = "Hết hạn: sẽ kiểm tra khi kích hoạt";
    Cancel.IsEnabled = true;
    SetStatus("Đang kiểm tra USB Token…");
    RefreshCertificates(false, true);
    if (AgentUiState.ShouldAutoStartSigning(true, _certificates.Count, _isSigning) && Certificates.SelectedItem is SigningCertificate selected) {
      SetStatus("Đã tìm thấy chứng thư số. Đang tự động bắt đầu ký…");
      _ = BeginSigningAsync(selected);
      return;
    }
    SetStatus(_certificates.Count == 0
      ? "Không tìm thấy USB Token hoặc chứng thư số hợp lệ. Cắm token rồi bấm Làm mới thiết bị."
      : "Đã tìm thấy nhiều chứng thư số. Chọn chứng thư cần dùng rồi bấm Ký số.");
    UpdateSignButton();
  }

  private async void Sign_Click(object sender, RoutedEventArgs e) {
    if (Certificates.SelectedItem is SigningCertificate selected) await BeginSigningAsync(selected);
    else UpdateSignButton();
  }

  private async Task BeginSigningAsync(SigningCertificate selected) {
    if (_launch is null || _isSigning) { UpdateSignButton(); return; }
    var launch = _launch; var sessionId = launch.SessionId;
    _launch = null; _isSigning = true; UpdateSignButton(); Cancel.IsEnabled = true;
    using var cancellation = new CancellationTokenSource(); _activeCancellation = cancellation;
    using var temp = new SecureTempFiles(); EOfficeAgentClient? client = null;
    var activated = false; var received = false; var state = new AgentStateMachine();
    try {
      state.MoveTo(AgentState.Activating); SetStatus("Đang kết nối FlowDocker Agent…");
      client = new EOfficeAgentClient(AgentSettings.Load());
      await AgentDiagnostics.MeasureAsync("session_activation", () => client.ActivateAsync(launch, cancellation.Token));
      activated = true;
      state.MoveTo(AgentState.FetchingManifest); SetStatus("Đang tải phiên ký…");
      var manifest = await AgentDiagnostics.MeasureAsync("manifest_fetch", () => client.GetManifestAsync(sessionId, cancellation.Token));
      if (manifest.ExpiresAt <= DateTimeOffset.UtcNow) { state.MoveTo(AgentState.Expired); throw new InvalidOperationException("SESSION_EXPIRED"); }
      DocumentName.Text = manifest.DocumentName;
      SessionIdText.Text = $"Mã phiên: {ShortSessionId(sessionId)}";
      SessionExpiryText.Text = $"Hết hạn: {manifest.ExpiresAt.LocalDateTime:HH:mm:ss dd/MM/yyyy}";
      state.MoveTo(AgentState.Downloading); SetStatus("Đang tải PDF để ký…");
      var source = temp.CreatePdfPath();
      await AgentDiagnostics.MeasureAsync("source_fetch", () => client.DownloadSourceAsync(manifest, source, cancellation.Token));
      state.MoveTo(AgentState.VerifyingSource); SetStatus("Đang kiểm tra SHA-256 và PDF…");
      if (!_certificates.Any(item => item.Thumbprint == selected.Thumbprint)) throw new InvalidOperationException("TOKEN_NOT_FOUND");
      state.MoveTo(AgentState.SelectingCertificate); state.MoveTo(AgentState.WaitingForPin);
      SetStatus("Đang yêu cầu mã PIN từ phần mềm USB Token…");
      await Dispatcher.Yield(DispatcherPriority.Render);
      SetStatus("Vui lòng nhập mã PIN trong cửa sổ bảo mật của nhà cung cấp.");
      var signed = temp.CreatePdfPath(); state.MoveTo(AgentState.Signing);
      await AgentDiagnostics.MeasureAsync("local_signing", () => new DssBridgeClient().SignAndValidateAsync(source, signed, manifest, selected, temp, cancellation.Token));
      state.MoveTo(AgentState.VerifyingResult); SetStatus("Đang kiểm tra chữ ký PDF…");
      state.MoveTo(AgentState.Uploading); SetStatus("Đang gửi kết quả về E-Office…");
      await AgentDiagnostics.MeasureAsync("result_upload", () => client.UploadResultAsync(manifest, signed, selected, cancellation.Token));
      received = true;
      state.MoveTo(AgentState.ResultReceived); SetStatus("Ký số thành công");
      ClearSession(false);
    } catch (OperationCanceledException) {
      if (state.State is not (AgentState.ResultReceived or AgentState.Cancelled or AgentState.Expired)) state.MoveTo(AgentState.Cancelled);
      if (activated && !received && client is not null) await client.FailAsync(sessionId, "USER_CANCELLED", "Người dùng đã hủy thao tác.", CancellationToken.None);
      AgentDiagnostics.WriteError("USER_CANCELLED");
      SetStatus("Người dùng đã hủy thao tác ký số.");
      ClearSession(false);
    } catch (Exception error) {
      if (state.State is not (AgentState.ResultReceived or AgentState.Failed or AgentState.Expired)) state.MoveTo(AgentState.Failed);
      var code = AgentFailure.CodeFor(error);
      if (activated && !received && client is not null) await client.FailAsync(sessionId, code, "Không thể hoàn tất ký số trên máy người dùng.", CancellationToken.None);
      AgentDiagnostics.WriteError(code);
      SetStatus(AgentFailure.UserMessage(code));
      ClearSession(false);
    } finally {
      client?.Dispose(); _activeCancellation = null; _isSigning = false; Cancel.IsEnabled = false; RefreshCertificates(false); UpdateSignButton();
    }
  }

  private void ClearSession(bool resetStatus = true) { _launch = null; DocumentName.Text = "Chưa có yêu cầu ký từ E-Office."; SessionIdText.Text = "Mã phiên: —"; SessionExpiryText.Text = "Hết hạn: —"; Cancel.IsEnabled = false; if (resetStatus) SetStatus("Chưa có yêu cầu ký từ E-Office."); UpdateSignButton(); }
  private void UpdateSignButton() => Sign.IsEnabled = !_isSigning && _launch is not null && Certificates.SelectedItem is SigningCertificate;
  private void SetStatus(string message) => Status.Text = message;
  private static string ShortSessionId(string id) => id.Length <= 12 ? id : $"{id[..8]}…{id[^4..]}";
}

public sealed record SigningCertificate(X509Certificate2 Certificate, string Provider, string Algorithm) {
  public string Subject => Certificate.GetNameInfo(X509NameType.SimpleName, false);
  public string Organization => Certificate.Subject.Split(',').Select(x => x.Trim()).FirstOrDefault(x => x.StartsWith("O=", StringComparison.OrdinalIgnoreCase))?.Substring(2) ?? "—";
  public string Issuer => Certificate.Issuer;
  public string Validity => $"{Certificate.NotBefore:dd/MM/yyyy} – {Certificate.NotAfter:dd/MM/yyyy}";
  public string Serial => Certificate.SerialNumber;
  public string Thumbprint => Certificate.Thumbprint ?? "—";
  public bool IsDevelopment => Subject.Contains("localhost", StringComparison.OrdinalIgnoreCase) || Issuer.Contains("localhost", StringComparison.OrdinalIgnoreCase);
}

public sealed class CertificateStore {
  public IReadOnlyList<SigningCertificate> GetSigningCertificates() {
    using var store = new X509Store(StoreName.My, StoreLocation.CurrentUser); store.Open(OpenFlags.ReadOnly | OpenFlags.OpenExistingOnly);
    var allowDevelopment = string.Equals(Environment.GetEnvironmentVariable("EOFFICE_AGENT_ALLOW_DEVELOPMENT_CERTIFICATES"), "true", StringComparison.OrdinalIgnoreCase);
    return store.Certificates.Cast<X509Certificate2>().Where(IsEligible).Select(Describe).Where(c => c is not null).Cast<SigningCertificate>().Where(c => allowDevelopment || !c.IsDevelopment).ToList();
  }
  private static bool IsEligible(X509Certificate2 certificate) => certificate.HasPrivateKey && certificate.NotBefore <= DateTime.Now && certificate.NotAfter >= DateTime.Now && certificate.Extensions.OfType<X509KeyUsageExtension>().Any(extension => extension.KeyUsages.HasFlag(X509KeyUsageFlags.DigitalSignature));
  private static SigningCertificate? Describe(X509Certificate2 certificate) {
    try {
      string provider; string algorithm;
      using var rsa = certificate.GetRSAPrivateKey();
      if (rsa is RSACng rsaCng) { provider = "CNG: " + (rsaCng.Key.Provider?.Provider ?? "unknown"); algorithm = $"RSA {rsa.KeySize}"; }
      else if (rsa is RSACryptoServiceProvider rsaCsp) { provider = "CSP: " + (rsaCsp.CspKeyContainerInfo.ProviderName ?? "unknown"); algorithm = $"RSA {rsa.KeySize}"; }
      else { using var ecdsa = certificate.GetECDsaPrivateKey(); if (ecdsa is not ECDsaCng ecdsaCng) return null; provider = "CNG: " + (ecdsaCng.Key.Provider?.Provider ?? "unknown"); algorithm = $"ECDSA {ecdsa.KeySize}"; }
      return new SigningCertificate(certificate, provider, algorithm);
    } catch (CryptographicException) { return null; }
  }
}
