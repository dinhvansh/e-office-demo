using System.Net.Http.Headers;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.IO;

namespace FlowDocker.EOffice.Agent;
public sealed class EOfficeAgentClient : IDisposable {
  private readonly HttpClient _http; private readonly AgentSettings _settings; private string? _token;
  public EOfficeAgentClient(AgentSettings settings) { _settings = settings; _http = new HttpClient { BaseAddress = settings.BaseUri, Timeout = TimeSpan.FromSeconds(45) }; _http.DefaultRequestHeaders.Add("X-Correlation-ID", Guid.NewGuid().ToString("N")); }
  public async Task ActivateAsync(SigningLaunch launch, CancellationToken cancellationToken) {
    using var body = new StringContent(JsonSerializer.Serialize(new { activation_token = launch.ActivationToken }), Encoding.UTF8, "application/json");
    using var response = await _http.PostAsync($"api/v1/usb-token-sessions/{launch.SessionId}/activate", body, cancellationToken); var json = await Read(response);
    if (!response.IsSuccessStatusCode) throw new InvalidOperationException("Không thể kích hoạt phiên ký: " + Status(response.StatusCode));
    _token = json.RootElement.GetProperty("data").GetProperty("agent_token").GetString(); if (string.IsNullOrWhiteSpace(_token)) throw new InvalidDataException("Server không trả Agent token.");
  }
  public async Task ActivateByReferenceAsync(string sessionId, CancellationToken cancellationToken) {
    using var body = new StringContent("{}", Encoding.UTF8, "application/json");
    using var response = await _http.PostAsync($"api/v1/usb-token-sessions/{sessionId}/activate-background", body, cancellationToken); using var json = await Read(response);
    if (!response.IsSuccessStatusCode) throw new InvalidOperationException(response.StatusCode == System.Net.HttpStatusCode.Unauthorized ? "INVALID_SESSION" : "Không thể kích hoạt phiên ký: " + Status(response.StatusCode));
    _token = json.RootElement.GetProperty("data").GetProperty("agent_token").GetString(); if (string.IsNullOrWhiteSpace(_token)) throw new InvalidDataException("Server không trả Agent token.");
  }
  public async Task<SessionManifest> GetManifestAsync(string sessionId, CancellationToken cancellationToken) { using var request = Authorized(HttpMethod.Get, $"api/v1/usb-token-sessions/{sessionId}/manifest"); using var response = await _http.SendAsync(request, cancellationToken); using var json = await Read(response); if (!response.IsSuccessStatusCode) throw new InvalidOperationException("Không tải được manifest: " + Status(response.StatusCode)); return ManifestParser.Parse(json.RootElement.GetProperty("data"), sessionId, _settings.MaxPdfBytes); }
  public async Task DownloadSourceAsync(SessionManifest manifest, string output, CancellationToken cancellationToken) {
    using var request = Authorized(HttpMethod.Get, $"api/v1/usb-token-sessions/{manifest.SessionId}/source"); using var response = await _http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, cancellationToken);
    response.Headers.TryGetValues("X-Content-SHA256", out var headerValues); if (!response.IsSuccessStatusCode || response.Content.Headers.ContentType?.MediaType != "application/pdf" || response.Content.Headers.ContentLength != manifest.SourceSizeBytes || headerValues?.SingleOrDefault()?.ToLowerInvariant() != manifest.SourceSha256) throw new InvalidDataException("Source PDF header không hợp lệ.");
    await using var input = await response.Content.ReadAsStreamAsync(cancellationToken); using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256); var buffer = new byte[65536]; long total = 0; int count;
    await using (var file = new FileStream(output, FileMode.CreateNew, FileAccess.Write, FileShare.None, 65536, FileOptions.Asynchronous | FileOptions.SequentialScan)) {
      while ((count = await input.ReadAsync(buffer, cancellationToken)) > 0) { total += count; if (total > _settings.MaxPdfBytes) throw new InvalidDataException("Source PDF vượt giới hạn."); hash.AppendData(buffer, 0, count); await file.WriteAsync(buffer.AsMemory(0, count), cancellationToken); }
      await file.FlushAsync(cancellationToken);
    }
    var actual = Convert.ToHexString(hash.GetHashAndReset()).ToLowerInvariant(); var header = new byte[5]; await using var verify = File.OpenRead(output); if (await verify.ReadAsync(header, cancellationToken) != 5 || Encoding.ASCII.GetString(header) != "%PDF-" || total != manifest.SourceSizeBytes || actual != manifest.SourceSha256) throw new InvalidDataException("Source PDF hash, size hoặc định dạng không khớp.");
  }
  public async Task UploadResultAsync(SessionManifest manifest, string path, SigningCertificate certificate, CancellationToken cancellationToken) {
    var info = new FileInfo(path); if (!info.Exists || info.Length <= 0 || info.Length > _settings.MaxPdfBytes) throw new InvalidDataException("Signed PDF size không hợp lệ.");
    string resultHash; await using (var stream = File.OpenRead(path)) { resultHash = Convert.ToHexString(await SHA256.HashDataAsync(stream, cancellationToken)).ToLowerInvariant(); }
    using var request = Authorized(HttpMethod.Post, $"api/v1/usb-token-sessions/{manifest.SessionId}/result"); request.Headers.Add("X-Source-SHA256", manifest.SourceSha256); request.Headers.Add("X-Result-SHA256", resultHash); request.Headers.Add("X-Result-Size", info.Length.ToString(System.Globalization.CultureInfo.InvariantCulture)); request.Headers.Add("X-Protocol-Version", "1"); request.Headers.Add("X-Certificate-Fingerprint", certificate.Certificate.Thumbprint);
    request.Headers.Add("X-Certificate-Subject-B64", Convert.ToBase64String(Encoding.UTF8.GetBytes(certificate.Certificate.Subject))); request.Headers.Add("X-Certificate-Issuer-B64", Convert.ToBase64String(Encoding.UTF8.GetBytes(certificate.Certificate.Issuer))); request.Headers.Add("X-Certificate-Serial", certificate.Certificate.SerialNumber);
    var multipart = new MultipartFormDataContent("flowdocker-" + Guid.NewGuid().ToString("N")); var file = new StreamContent(new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read, 65536, FileOptions.Asynchronous | FileOptions.SequentialScan)); file.Headers.ContentType = new MediaTypeHeaderValue("application/pdf"); multipart.Add(file, "signedPdf", "signed.pdf"); request.Content = multipart;
    using var response = await _http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, cancellationToken); if (!response.IsSuccessStatusCode) throw new InvalidOperationException("Upload kết quả thất bại: " + Status(response.StatusCode)); using var json = await Read(response); if (json.RootElement.GetProperty("data").GetProperty("status").GetString() != "result_received") throw new InvalidDataException("Backend không xác nhận result_received.");
  }
  public async Task FailAsync(string sessionId, string code, string message, CancellationToken cancellationToken) { try { var safe = message.Replace("\r", " ").Replace("\n", " "); if (safe.Length > 300) safe = safe[..300]; using var req = Authorized(HttpMethod.Post, $"api/v1/usb-token-sessions/{sessionId}/fail"); req.Content = new StringContent(JsonSerializer.Serialize(new { code, message = safe }), Encoding.UTF8, "application/json"); using var response = await _http.SendAsync(req, cancellationToken); } catch { } }
  private HttpRequestMessage Authorized(HttpMethod method, string url) { if (string.IsNullOrWhiteSpace(_token)) throw new InvalidOperationException("Agent chưa được kích hoạt."); var request = new HttpRequestMessage(method, url); request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _token); return request; }
  private static async Task<JsonDocument> Read(HttpResponseMessage response) { var text = await response.Content.ReadAsStringAsync(); return JsonDocument.Parse(string.IsNullOrWhiteSpace(text) ? "{}" : text); }
  private static string Status(System.Net.HttpStatusCode status) => ((int)status).ToString(); public void Dispose() { _token = null; _http.Dispose(); }
}
