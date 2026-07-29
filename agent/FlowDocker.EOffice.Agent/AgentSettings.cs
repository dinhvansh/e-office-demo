using System.Text.Json;
using System.IO;

namespace FlowDocker.EOffice.Agent;

public sealed record AgentSettings(Uri BaseUri, int MaxPdfBytes, IReadOnlyList<Uri> TrustedOrigins, bool StartWithWindows)
{
    private static string ConfigPath => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "FlowDocker", "EOfficeAgent", "config.json");

    public static AgentSettings Load()
    {
        var configured = Environment.GetEnvironmentVariable("EOFFICE_AGENT_BASE_URL");
        var origins = new List<Uri>();
        var startup = false;
        if (File.Exists(ConfigPath))
        {
            using var json = JsonDocument.Parse(File.ReadAllText(ConfigPath));
            if (json.RootElement.TryGetProperty("trustedOrigins", out var values))
                foreach (var value in values.EnumerateArray())
                    if (TryNormalize(value.GetString(), out var uri)) origins.Add(uri);
            if (json.RootElement.TryGetProperty("defaultOrigin", out var defaultOrigin)) configured ??= defaultOrigin.GetString();
            if (json.RootElement.TryGetProperty("startWithWindows", out var start)) startup = start.GetBoolean();
        }
        if (!TryNormalize(configured, out var baseUri))
            throw new InvalidOperationException("Agent chưa được cấu hình E-Office HTTPS base URL hợp lệ.");
        if (!origins.Any(x => x == baseUri)) origins.Add(baseUri);
        return new AgentSettings(baseUri, 25 * 1024 * 1024, origins, startup);
    }

    public static bool TryNormalize(string? value, out Uri uri)
    {
        uri = null!;
        if (!Uri.TryCreate(value?.Trim(), UriKind.Absolute, out var candidate) ||
            (candidate.Scheme != Uri.UriSchemeHttps && !(candidate.Scheme == Uri.UriSchemeHttp && candidate.IsLoopback)) ||
            !string.IsNullOrEmpty(candidate.UserInfo) || !string.IsNullOrEmpty(candidate.Query) ||
            !string.IsNullOrEmpty(candidate.Fragment) || !string.IsNullOrEmpty(candidate.AbsolutePath.Trim('/')))
            return false;
        uri = new Uri(candidate.GetLeftPart(UriPartial.Authority) + "/");
        return true;
    }

    public static void Save(Uri apiOrigin, Uri browserOrigin, bool startWithWindows)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(ConfigPath)!);
        var apiValue = apiOrigin.ToString().TrimEnd('/');
        var browserValue = browserOrigin.ToString().TrimEnd('/');
        File.WriteAllText(ConfigPath, JsonSerializer.Serialize(new
        {
            trustedOrigins = new[] { browserValue }.Distinct(StringComparer.OrdinalIgnoreCase),
            defaultOrigin = apiValue,
            startWithWindows
        }, new JsonSerializerOptions { WriteIndented = true }));
    }
}
