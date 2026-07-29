using System.Net;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using FlowDocker.EOffice.Agent;

namespace FlowDocker.EOffice.Agent.Tests;

public class EOfficeAgentClientTests
{
    [Fact]
    public async Task BackgroundActivationSendsOnlyAnEmptyBodyForTheSessionReference()
    {
        var probe = new TcpListener(IPAddress.Loopback, 0);
        probe.Start();
        var port = ((IPEndPoint)probe.LocalEndpoint).Port;
        probe.Stop();
        using var listener = new HttpListener();
        listener.Prefixes.Add($"http://127.0.0.1:{port}/");
        listener.Start();
        string? path = null;
        string? body = null;
        var server = Task.Run(async () =>
        {
            var context = await listener.GetContextAsync();
            path = context.Request.RawUrl;
            using var reader = new StreamReader(context.Request.InputStream, Encoding.UTF8);
            body = await reader.ReadToEndAsync();
            var token = Encoding.UTF8.GetBytes("""{"data":{"agent_token":"test-agent-token"}}""");
            context.Response.ContentType = "application/json";
            context.Response.ContentLength64 = token.Length;
            await context.Response.OutputStream.WriteAsync(token);
            context.Response.Close();
        });
        var origin = new Uri($"http://127.0.0.1:{port}/");
        using var client = new EOfficeAgentClient(new AgentSettings(origin, 1024, new[] { origin }, false));
        await client.ActivateByReferenceAsync("cm12345678901234567890", CancellationToken.None);
        await server;
        Assert.Equal("/api/v1/usb-token-sessions/cm12345678901234567890/activate-background", path);
        Assert.Equal("{}", body);
    }

    [Fact]
    public async Task DownloadSourceFlushesAndVerifiesWithoutLockingItsOwnFile()
    {
        var bytes = Encoding.ASCII.GetBytes("%PDF-1.7\nacceptance");
        var hash = Convert.ToHexString(SHA256.HashData(bytes)).ToLowerInvariant();
        var probe = new TcpListener(IPAddress.Loopback, 0);
        probe.Start();
        var port = ((IPEndPoint)probe.LocalEndpoint).Port;
        probe.Stop();
        using var listener = new HttpListener();
        listener.Prefixes.Add($"http://127.0.0.1:{port}/");
        listener.Start();
        var server = Task.Run(async () =>
        {
            var activate = await listener.GetContextAsync();
            var token = Encoding.UTF8.GetBytes("""{"data":{"agent_token":"test-agent-token"}}""");
            activate.Response.ContentType = "application/json";
            activate.Response.ContentLength64 = token.Length;
            await activate.Response.OutputStream.WriteAsync(token);
            activate.Response.Close();
            var source = await listener.GetContextAsync();
            source.Response.ContentType = "application/pdf";
            source.Response.ContentLength64 = bytes.Length;
            source.Response.Headers["X-Content-SHA256"] = hash;
            await source.Response.OutputStream.WriteAsync(bytes);
            source.Response.Close();
        });
        var origin = new Uri($"http://127.0.0.1:{port}/");
        using var client = new EOfficeAgentClient(new AgentSettings(origin, 1024, new[] { origin }, false));
        await client.ActivateAsync(new SigningLaunch("cm12345678901234567890", "activation"), CancellationToken.None);
        using var appearance = JsonDocument.Parse("{}");
        var manifest = new SessionManifest("cm12345678901234567890", "test.pdf", hash, bytes.Length,
            DateTimeOffset.UtcNow.AddMinutes(5), new SignatureField(1, 1, .1, .1, .2, .1, 612, 792, 0, "normalized_top_left_v1"),
            appearance.RootElement.Clone());
        var path = Path.Combine(Path.GetTempPath(), $"{Guid.NewGuid():N}.pdf");
        try
        {
            await client.DownloadSourceAsync(manifest, path, CancellationToken.None);
            Assert.Equal(bytes, await File.ReadAllBytesAsync(path));
            await server;
        }
        finally
        {
            File.Delete(path);
        }
    }
}
