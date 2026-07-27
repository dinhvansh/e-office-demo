using System.Text.Json;
using System.IO;

namespace FlowDocker.EOffice.Agent;
public sealed record AgentSettings(Uri BaseUri, int MaxPdfBytes) {
  public static AgentSettings Load() {
    var configured = Environment.GetEnvironmentVariable("EOFFICE_AGENT_BASE_URL");
    var path = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "FlowDocker", "EOfficeAgent", "agentsettings.json");
    if (string.IsNullOrWhiteSpace(configured) && File.Exists(path)) configured = JsonDocument.Parse(File.ReadAllText(path)).RootElement.GetProperty("baseUrl").GetString();
    if (!Uri.TryCreate(configured, UriKind.Absolute, out var uri) || (uri.Scheme != Uri.UriSchemeHttps && !(uri.Scheme == Uri.UriSchemeHttp && uri.IsLoopback)) || !string.IsNullOrEmpty(uri.UserInfo) || !string.IsNullOrEmpty(uri.Query) || !string.IsNullOrEmpty(uri.Fragment)) throw new InvalidOperationException("Agent chưa được cấu hình E-Office HTTPS base URL hợp lệ.");
    return new AgentSettings(new Uri(uri.GetLeftPart(UriPartial.Authority) + "/"), 25 * 1024 * 1024);
  }
}
