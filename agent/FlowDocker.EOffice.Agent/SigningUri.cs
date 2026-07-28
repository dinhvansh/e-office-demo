namespace FlowDocker.EOffice.Agent;

public sealed record SigningLaunch(string SessionId, string ActivationToken) {
  public static bool IsHealthProbe(string? raw) => string.Equals(raw, "flowdocker-eoffice-sign://health", StringComparison.OrdinalIgnoreCase);
  public static bool TryParse(string? raw, out SigningLaunch? launch) {
    launch = null;
    if (string.IsNullOrWhiteSpace(raw) || raw.Length > 2048 || !Uri.TryCreate(raw, UriKind.Absolute, out var uri) || !string.Equals(uri.Scheme, "flowdocker-eoffice-sign", StringComparison.OrdinalIgnoreCase) || !string.Equals(uri.Host, "start", StringComparison.OrdinalIgnoreCase) || uri.Port != -1 || !string.IsNullOrEmpty(uri.UserInfo) || !string.IsNullOrEmpty(uri.Fragment)) return false;
    var pairs = uri.Query.TrimStart('?').Split('&', StringSplitOptions.RemoveEmptyEntries).Select(part => part.Split('=', 2)).ToArray();
    if (pairs.Length != 2 || pairs.Any(pair => pair.Length != 2 || (pair[0] != "session" && pair[0] != "activation")) || pairs.Select(pair => pair[0]).Distinct(StringComparer.Ordinal).Count() != 2) return false;
    var values = pairs.ToDictionary(pair => pair[0], pair => Uri.UnescapeDataString(pair[1]), StringComparer.Ordinal);
    var session = values["session"]; var activation = values["activation"];
    // PR1 uses CUIDs, not UUIDs. Do not silently substitute a different id format.
    if (session is null || activation is null || !System.Text.RegularExpressions.Regex.IsMatch(session, "^[a-z0-9]{20,40}$", System.Text.RegularExpressions.RegexOptions.CultureInvariant) || !System.Text.RegularExpressions.Regex.IsMatch(activation, "^[A-Za-z0-9_-]{40,96}$", System.Text.RegularExpressions.RegexOptions.CultureInvariant)) return false;
    launch = new SigningLaunch(session, activation); return true;
  }
  public string Redacted() => $"flowdocker-eoffice-sign://start?session={SessionId}&activation=<redacted>";
}
