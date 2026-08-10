using System.Net;
using System.Net.Http.Json;
using System.Net.Sockets;
using System.Text.Json;
using System.Text.RegularExpressions;
using FlowDocker.EOffice.Agent;

namespace FlowDocker.EOffice.Agent.Tests;

public class AgentLoopbackServerTests
{
    private const string TrustedOrigin = "https://eoffice.example.vn";
    private const string Session = "cm12345678901234567890";

    [Fact]
    public async Task TrustedOriginCanProbeAndStartWithSessionReferenceOnly()
    {
        var port = FreePort();
        string? received = null;
        await using var server = await AgentLoopbackServer.StartAsync(
            Settings(),
            session =>
            {
                received = session;
                return Task.FromResult(new AgentStartResult(AgentStartStatus.Accepted));
            },
            port);
        using var client = Client(port, TrustedOrigin);

        using var health = await client.GetAsync("health");
        Assert.Equal(HttpStatusCode.OK, health.StatusCode);
        using var response = await client.PostAsJsonAsync("signing-sessions/start", new { sessionId = Session });
        Assert.Equal(HttpStatusCode.Accepted, response.StatusCode);
        var json = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("accepted", json.GetProperty("status").GetString());
        Assert.Equal(Session, received);
    }

    [Fact]
    public async Task RejectsUntrustedOriginAndExpandedRequest()
    {
        var port = FreePort();
        var rejectedOrigins = new List<string>();
        await using var server = await AgentLoopbackServer.StartAsync(
            Settings(),
            _ => Task.FromResult(new AgentStartResult(AgentStartStatus.Accepted)),
            port,
            onUntrustedOrigin: origin => rejectedOrigins.Add(origin));
        using var untrusted = Client(port, "https://attacker.example");
        using var forbidden = await untrusted.GetAsync("health");
        Assert.Equal(HttpStatusCode.Forbidden, forbidden.StatusCode);
        using var repeated = await untrusted.GetAsync("health");
        Assert.Equal(HttpStatusCode.Forbidden, repeated.StatusCode);
        Assert.Equal(["https://attacker.example"], rejectedOrigins);

        using var trusted = Client(port, TrustedOrigin);
        using var expanded = await trusted.PostAsJsonAsync("signing-sessions/start", new { sessionId = Session, jwt = "secret" });
        Assert.Equal(HttpStatusCode.BadRequest, expanded.StatusCode);
    }

    [Fact]
    public void UntrustedOriginWarningOpensSettingsWithoutAutomaticallyGrantingAccess()
    {
        var app = File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "..", "..", "..", "..", "FlowDocker.EOffice.Agent", "App.xaml.cs"));
        var window = File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "..", "..", "..", "..", "FlowDocker.EOffice.Agent", "MainWindow.xaml.cs"));
        var settings = File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "..", "..", "..", "..", "FlowDocker.EOffice.Agent", "SettingsWindow.xaml.cs"));
        Assert.Contains("ShowUntrustedOrigin(origin)", app);
        Assert.Contains("new SettingsWindow(_blockedOrigin)", window);
        Assert.Contains("Origin vừa bị từ chối đã được điền sẵn", settings);
        Assert.DoesNotContain("AgentSettings.Save(apiOrigin, suggestedOrigin", settings);
    }

    [Fact]
    public async Task ConcurrentDuplicateCanReturnAlreadyRunningWithoutSecondOperation()
    {
        var port = FreePort();
        var operations = 0;
        await using var server = await AgentLoopbackServer.StartAsync(
            Settings(),
            _ => Task.FromResult(Interlocked.Increment(ref operations) == 1
                ? new AgentStartResult(AgentStartStatus.Accepted)
                : new AgentStartResult(AgentStartStatus.AlreadyRunning)),
            port);
        using var client = Client(port, TrustedOrigin);
        using var first = await client.PostAsJsonAsync("signing-sessions/start", new { sessionId = Session });
        using var second = await client.PostAsJsonAsync("signing-sessions/start", new { sessionId = Session });
        Assert.Contains("accepted", await first.Content.ReadAsStringAsync());
        Assert.Contains("already_running", await second.Content.ReadAsStringAsync());
    }

    [Fact]
    public void BackgroundHappyPathHidesMainWindowAndAttentionStillShowsIt()
    {
        var source = File.ReadAllText(Path.Combine(
            AppContext.BaseDirectory, "..", "..", "..", "..",
            "FlowDocker.EOffice.Agent", "App.xaml.cs"));

        Assert.Matches(
            new Regex(@"NeedsUserAttention\)[\s\S]*Dispatcher\.Invoke\(ShowAgent\)", RegexOptions.CultureInvariant),
            source);
        Assert.Matches(
            new Regex(@"Accepted or AgentStartStatus\.AlreadyRunning\)[\s\S]*_window\.Hide\(\)", RegexOptions.CultureInvariant),
            source);
    }

    [Fact]
    public void CertificateInventoryScrollsWithoutMovingTheActionButtons()
    {
        var source = File.ReadAllText(Path.Combine(
            AppContext.BaseDirectory, "..", "..", "..", "..",
            "FlowDocker.EOffice.Agent", "MainWindow.xaml"));

        Assert.Contains("x:Name=\"CertificateScrollViewer\"", source);
        Assert.Contains("VerticalScrollBarVisibility=\"Auto\"", source);
        Assert.Matches(
            new Regex(
                @"CertificateScrollViewer[\s\S]*x:Name=""Certificates""[\s\S]*x:Name=""RejectedSection""[\s\S]*</ScrollViewer>",
                RegexOptions.CultureInvariant),
            source);
        Assert.Matches(
            new Regex(
                @"</ScrollViewer>[\s\S]*</Border>\s*</Grid>\s*<Border Grid.Row=""4""",
                RegexOptions.CultureInvariant),
            source);
    }

    private static AgentSettings Settings()
    {
        var origin = new Uri(TrustedOrigin + "/");
        return new AgentSettings(origin, 1024, new[] { origin }, false);
    }

    private static HttpClient Client(int port, string origin)
    {
        var client = new HttpClient { BaseAddress = new Uri($"http://127.0.0.1:{port}/") };
        client.DefaultRequestHeaders.Add("Origin", origin);
        return client;
    }

    private static int FreePort()
    {
        var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        var port = ((IPEndPoint)listener.LocalEndpoint).Port;
        listener.Stop();
        return port;
    }
}
