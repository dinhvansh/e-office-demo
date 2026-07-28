using System.Security.Cryptography.X509Certificates;
using System.Security.Cryptography;
using System.IO;
using System.Windows;

namespace FlowDocker.EOffice.Agent;

public partial class MainWindow : Window {
  public bool AllowExit { get; set; }
  private readonly CertificateStore _store = new();
  private SigningLaunch? _launch;
  private CancellationTokenSource? _activeCancellation;
  public MainWindow() { InitializeComponent(); RefreshCertificates(); Status.Text = "Sẵn sàng. Ứng dụng chỉ nhận phiên qua custom URI đã đăng ký."; }
  private void Refresh_Click(object sender, RoutedEventArgs e) => RefreshCertificates();
  public void RefreshFromTray() => RefreshCertificates();
  public void SetTrayStatus() {
    try { var settings = AgentSettings.Load(); Connection.Text = $"E-Office: {settings.BaseUri.Host}"; }
    catch { Connection.Text = "Chua cau hinh trusted origin E-Office"; }
  }
  public void ShowSettings() {
    var dialog = new SettingsWindow();
    if (dialog.ShowDialog() == true) SetTrayStatus();
  }
  private void Window_Closing(object? sender, System.ComponentModel.CancelEventArgs e) {
    if (!AllowExit) { e.Cancel = true; Hide(); }
  }
  private void Cancel_Click(object sender, RoutedEventArgs e) {
    if (_activeCancellation is not null) { _activeCancellation.Cancel(); return; }
    if (_launch is null) return;
    _launch = null;
    Cancel.IsEnabled = false;
    Status.Text = "CANCELLED — phiên ký chưa kích hoạt đã được hủy.";
  }
  private void RefreshCertificates() { var certificates = _store.GetSigningCertificates(); Certificates.ItemsSource = certificates; var available = certificates.Count > 0; Sign.IsEnabled = available; TokenStatus.Text = available ? $"Tìm thấy {certificates.Count} chứng thư số" : "Không tìm thấy USB Token/chứng thư số"; TokenStatus.Foreground = available ? System.Windows.Media.Brushes.ForestGreen : System.Windows.Media.Brushes.DarkOrange; Status.Text = available ? "Chọn chứng thư trên USB Token/CSP Windows rồi bấm Ký." : "Không tìm thấy USB Token hoặc chứng thư số hợp lệ. Hãy cắm token, mở middleware của nhà cung cấp rồi làm mới."; }
  public void AcceptProbe() { Status.Text = "Agent sẵn sàng. Hãy quay lại E-Office để tiếp tục ký số USB Token."; RefreshCertificates(); }
  public void AcceptLaunch(string uri) {
    if (!SigningLaunch.TryParse(uri, out var launch)) { Status.Text = "Liên kết ký số không hợp lệ hoặc đã bị từ chối."; return; }
    if (_launch is not null) { Status.Text = "Một phiên ký khác đang mở. Hoàn tất hoặc hủy phiên hiện tại trước."; return; }
    _launch = launch; Cancel.IsEnabled = true; Status.Text = $"Phiên {launch!.SessionId[..Math.Min(10, launch.SessionId.Length)]}… đã nhận. Chưa kích hoạt cho đến khi bạn bấm Ký.";
  }
  private async void Sign_Click(object sender, RoutedEventArgs e) {
    if (_launch is null) { Status.Text = "Hãy mở Agent từ E-Office để nhận phiên ký."; return; } if (Certificates.SelectedItem is not SigningCertificate selected) { Status.Text = "Hãy chọn một chứng thư hợp lệ."; return; }
    var launch = _launch; var sessionId = launch.SessionId; _launch = null; Sign.IsEnabled = false; Cancel.IsEnabled = true; using var cancellation = new CancellationTokenSource(); _activeCancellation = cancellation; using var temp = new SecureTempFiles(); EOfficeAgentClient? client = null; var activated = false; var received = false; var state = new AgentStateMachine();
    try { state.MoveTo(AgentState.Activating); Status.Text = "ACTIVATING — đang kích hoạt phiên ký…"; client = new EOfficeAgentClient(AgentSettings.Load()); await client.ActivateAsync(launch, cancellation.Token); activated = true; launch = new SigningLaunch(sessionId, string.Empty); state.MoveTo(AgentState.FetchingManifest); Status.Text = "FETCHING_MANIFEST — đang tải manifest…"; var manifest = await client.GetManifestAsync(sessionId, cancellation.Token); if (manifest.ExpiresAt <= DateTimeOffset.UtcNow) { state.MoveTo(AgentState.Expired); throw new InvalidOperationException("Phiên ký đã hết hạn."); } Details.Text = $"{manifest.DocumentName} | hết hạn {manifest.ExpiresAt.LocalDateTime:HH:mm:ss} | trang {manifest.Field.PageNumber} | field {manifest.Field.FieldId} ({manifest.Field.X * 100:0.##}%, {manifest.Field.Y * 100:0.##}%, {manifest.Field.Width * 100:0.##}% × {manifest.Field.Height * 100:0.##}%)"; state.MoveTo(AgentState.Downloading); Status.Text = "DOWNLOADING — đang tải PDF…"; var source = temp.CreatePdfPath(); await client.DownloadSourceAsync(manifest, source, cancellation.Token); state.MoveTo(AgentState.VerifyingSource); Status.Text = "VERIFYING_SOURCE — SHA-256, kích thước và PDF header hợp lệ."; state.MoveTo(AgentState.SelectingCertificate); state.MoveTo(AgentState.WaitingForPin); Status.Text = "WAITING_FOR_PIN — middleware USB Token có thể yêu cầu PIN. Không rút token."; var signed = temp.CreatePdfPath(); state.MoveTo(AgentState.Signing); await new DssBridgeClient().SignAndValidateAsync(source, signed, manifest, selected, temp, cancellation.Token); state.MoveTo(AgentState.VerifyingResult); state.MoveTo(AgentState.Uploading); Status.Text = "UPLOADING — chữ ký hợp lệ, đang gửi PDF…"; await client.UploadResultAsync(manifest, signed, selected, cancellation.Token); received = true; state.MoveTo(AgentState.ResultReceived); Status.Text = "RESULT_RECEIVED — E-Office đã nhận PDF ký số. Workflow chưa được finalize trong PR2."; }
    catch (OperationCanceledException) { if (state.State is not (AgentState.ResultReceived or AgentState.Cancelled or AgentState.Expired)) state.MoveTo(AgentState.Cancelled); if (activated && !received && client is not null) await client.FailAsync(sessionId, "USER_CANCELLED", "Người dùng đã hủy thao tác.", CancellationToken.None); Status.Text = "CANCELLED — thao tác đã hủy."; }
    catch (Exception ex) { if (state.State is not (AgentState.ResultReceived or AgentState.Failed or AgentState.Expired)) state.MoveTo(AgentState.Failed); if (activated && !received && client is not null) await client.FailAsync(sessionId, MapFailure(ex), "Không thể hoàn tất ký số trên máy người dùng.", CancellationToken.None); Status.Text = "FAILED — " + ex.Message; }
    finally { client?.Dispose(); _activeCancellation = null; Cancel.IsEnabled = false; Sign.IsEnabled = true; }
  }
  private static string MapFailure(Exception error) => error switch { InvalidDataException => "LOCAL_VALIDATION_FAILED", System.ComponentModel.Win32Exception => "MIDDLEWARE_NOT_FOUND", CryptographicException => "PROVIDER_ERROR", _ => "SIGNING_FAILED" };
}

public sealed record SigningCertificate(X509Certificate2 Certificate, string Provider, string Algorithm, string Display) {
  public string CommonName => Certificate.GetNameInfo(X509NameType.SimpleName, false);
  public string Organization => Certificate.Subject.Split(',').Select(x => x.Trim()).FirstOrDefault(x => x.StartsWith("O=", StringComparison.OrdinalIgnoreCase))?.Substring(2) ?? "";
  public string IssuerName => Certificate.GetNameInfo(X509NameType.SimpleName, true);
  public string Validity => $"{Certificate.NotBefore:dd/MM/yyyy} - {Certificate.NotAfter:dd/MM/yyyy}";
  public string SerialShort => Certificate.SerialNumber.Length > 8 ? $"****{Certificate.SerialNumber[^8..]}" : Certificate.SerialNumber;
  public string ThumbprintShort => (Certificate.Thumbprint ?? "").Length > 8 ? $"****{Certificate.Thumbprint![^8..]}" : Certificate.Thumbprint ?? "";
  public bool IsDevelopment => CommonName.Contains("localhost", StringComparison.OrdinalIgnoreCase) || IssuerName.Contains("localhost", StringComparison.OrdinalIgnoreCase);
}
public sealed class CertificateStore {
  public IReadOnlyList<SigningCertificate> GetSigningCertificates() {
    using var store = new X509Store(StoreName.My, StoreLocation.CurrentUser); store.Open(OpenFlags.ReadOnly | OpenFlags.OpenExistingOnly);
    var allowDevelopment = string.Equals(Environment.GetEnvironmentVariable("EOFFICE_AGENT_ALLOW_DEVELOPMENT_CERTIFICATES"), "true", StringComparison.OrdinalIgnoreCase);
    return store.Certificates.Cast<X509Certificate2>().Where(c => c.HasPrivateKey && c.NotBefore <= DateTime.Now && c.NotAfter >= DateTime.Now && HasDigitalSignature(c)).Select(Describe).Where(c => c is not null).Cast<SigningCertificate>().Where(c => allowDevelopment || !c.IsDevelopment).ToList();
  }
  private static bool HasDigitalSignature(X509Certificate2 cert) => cert.Extensions.OfType<X509KeyUsageExtension>().Any(e => e.KeyUsages.HasFlag(X509KeyUsageFlags.DigitalSignature));
  private static SigningCertificate? Describe(X509Certificate2 c) { try { string provider; string algorithm; using var rsa = c.GetRSAPrivateKey(); if (rsa is RSACng rc) { provider = "CNG: " + (rc.Key.Provider?.Provider ?? "unknown"); algorithm = $"RSA {rsa.KeySize}"; } else if (rsa is RSACryptoServiceProvider rp) { provider = "CSP: " + (rp.CspKeyContainerInfo.ProviderName ?? "unknown"); algorithm = $"RSA {rsa.KeySize}"; } else { using var ec = c.GetECDsaPrivateKey(); if (ec is ECDsaCng ecng) { provider = "CNG: " + (ecng.Key.Provider?.Provider ?? "unknown"); algorithm = $"ECDSA {ec.KeySize}"; } else return null; } var cn=c.GetNameInfo(X509NameType.SimpleName,false); var serial=c.SerialNumber; if(serial.Length>12)serial=serial[..12]+"…"; var thumb=c.Thumbprint ?? ""; if(thumb.Length>12)thumb=thumb[..12]+"…"; return new SigningCertificate(c,provider,algorithm,$"{cn} | {algorithm} | {provider} | {c.Issuer} | serial {serial} | {c.NotBefore:yyyy-MM-dd}–{c.NotAfter:yyyy-MM-dd} | {thumb}"); } catch (CryptographicException) { return null; } }
}
