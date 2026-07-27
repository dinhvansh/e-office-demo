using System.Diagnostics;
using System.Globalization;
using System.Text;
using System.IO;

namespace FlowDocker.EOffice.Agent;
public sealed class DssBridgeClient {
  public async Task SignAndValidateAsync(string source, string output, SessionManifest manifest, SigningCertificate certificate, SecureTempFiles temp, CancellationToken cancellationToken) {
    var app = AppContext.BaseDirectory; var jar = Path.Combine(app, "dss-bridge.jar"); if (!File.Exists(jar)) jar = Path.GetFullPath(Path.Combine(app, "..", "..", "..", "..", "dss-bridge", "target", "dss-bridge-0.1.0.jar"));
    var java = Path.Combine(app, "runtime", "bin", "java.exe"); if (!File.Exists(java)) { var javaHome = Environment.GetEnvironmentVariable("JAVA_HOME"); java = string.IsNullOrWhiteSpace(javaHome) ? "java.exe" : Path.Combine(javaHome, "bin", "java.exe"); }
    if (!File.Exists(jar)) throw new InvalidOperationException("DSS bridge chưa được cài đặt."); var box = CoordinateMapper.ToDss(manifest.Field); var appearance = BuildAppearance(manifest, certificate);
    var start = new ProcessStartInfo(java) { UseShellExecute = false, RedirectStandardOutput = true, RedirectStandardError = true, CreateNoWindow = true };
    var args = new List<string> { "-jar", jar, "sign", "--source", source, "--output", output, "--thumbprint", certificate.Certificate.Thumbprint ?? throw new InvalidOperationException("Certificate fingerprint unavailable."), "--page", box.Page.ToString(CultureInfo.InvariantCulture), "--x", box.XFromLeft.ToString(CultureInfo.InvariantCulture), "--y", box.YFromTop.ToString(CultureInfo.InvariantCulture), "--width", box.Width.ToString(CultureInfo.InvariantCulture), "--height", box.Height.ToString(CultureInfo.InvariantCulture), "--rotation", box.PageRotation.ToString(CultureInfo.InvariantCulture), "--text64", Convert.ToBase64String(Encoding.UTF8.GetBytes(appearance)) };
    if (manifest.Appearance.ValueKind == System.Text.Json.JsonValueKind.Object && manifest.Appearance.TryGetProperty("signature_image_data", out var image) && image.ValueKind == System.Text.Json.JsonValueKind.String) {
      var raw = image.GetString() ?? ""; var match = System.Text.RegularExpressions.Regex.Match(raw, "^data:image/(png|jpeg);base64,([A-Za-z0-9+/=\\r\\n]+)$", System.Text.RegularExpressions.RegexOptions.IgnoreCase); if (!match.Success || raw.Length > 5 * 1024 * 1024) throw new InvalidDataException("Signature image is invalid."); var imagePath = temp.CreatePath(match.Groups[1].Value.Equals("png", StringComparison.OrdinalIgnoreCase) ? ".png" : ".jpg"); await File.WriteAllBytesAsync(imagePath, Convert.FromBase64String(match.Groups[2].Value), cancellationToken); args.Add("--image"); args.Add(imagePath);
    }
    foreach (var value in args) start.ArgumentList.Add(value);
    using var process = Process.Start(start) ?? throw new InvalidOperationException("Không khởi động được DSS bridge."); using var registration = cancellationToken.Register(() => { try { if (!process.HasExited) process.Kill(true); } catch { } }); var stdout = process.StandardOutput.ReadToEndAsync(cancellationToken); var stderr = process.StandardError.ReadToEndAsync(cancellationToken); await process.WaitForExitAsync(cancellationToken); var outputText = await stdout; var errorText = await stderr;
    if (process.ExitCode != 0 || !outputText.StartsWith("RESULT ", StringComparison.Ordinal) || !File.Exists(output)) throw new InvalidOperationException("DSS signing/validation thất bại: " + Sanitize(errorText));
  }
  private static string BuildAppearance(SessionManifest manifest, SigningCertificate cert) { var parts = new List<string>(); if (manifest.Appearance.ValueKind == System.Text.Json.JsonValueKind.Object) { foreach (var name in new[] { "signer_name", "signer_title", "display_date", "display_text" }) if (manifest.Appearance.TryGetProperty(name, out var value) && value.ValueKind == System.Text.Json.JsonValueKind.String && !string.IsNullOrWhiteSpace(value.GetString())) parts.Add(value.GetString()!); } parts.Add(cert.Certificate.GetNameInfo(System.Security.Cryptography.X509Certificates.X509NameType.SimpleName, false)); return string.Join(Environment.NewLine, parts).Substring(0, Math.Min(1000, string.Join(Environment.NewLine, parts).Length)); }
  private static string Sanitize(string text) { var safe = text.Replace('\r', ' ').Replace('\n', ' ').Trim(); return safe.Length > 300 ? safe[..300] : safe; }
}
