using System.Net;
using System.IO;
using System.Text;
using System.Text.Json;

namespace FlowDocker.EOffice.Agent;

public enum AgentStartStatus
{
    Accepted,
    AlreadyRunning,
    NeedsUserAttention,
    InvalidSession,
    Incompatible,
    Failed
}

public sealed record AgentStartResult(AgentStartStatus Status, string? ErrorCode = null)
{
    public string WireStatus => Status switch
    {
        AgentStartStatus.Accepted => "accepted",
        AgentStartStatus.AlreadyRunning => "already_running",
        AgentStartStatus.NeedsUserAttention => "needs_user_attention",
        AgentStartStatus.InvalidSession => "invalid_session",
        AgentStartStatus.Incompatible => "incompatible",
        _ => "failed"
    };
}

public sealed class AgentLoopbackServer : IAsyncDisposable
{
    public const int DefaultPort = 17873;
    public const string ProtocolVersion = "1";
    private const int MaxBodyBytes = 1024;
    private readonly HttpListener _listener;
    private readonly CancellationTokenSource _shutdown = new();
    private readonly SemaphoreSlim _concurrency = new(4, 4);
    private readonly TrustedOriginPolicy _trustedOrigins;
    private readonly Func<string, Task<AgentStartResult>> _startSigning;
    private readonly Action<string>? _onUntrustedOrigin;
    private readonly Task _serverLoop;
    private readonly object _originNoticeSync = new();
    private string? _lastUntrustedOrigin;
    private DateTimeOffset _lastUntrustedNoticeAt;

    private AgentLoopbackServer(
        HttpListener listener,
        AgentSettings settings,
        Func<string, Task<AgentStartResult>> startSigning,
        Action<string>? onUntrustedOrigin)
    {
        _listener = listener;
        _trustedOrigins = new TrustedOriginPolicy(settings);
        _startSigning = startSigning;
        _onUntrustedOrigin = onUntrustedOrigin;
        _serverLoop = RunAsync();
    }

    public static Task<AgentLoopbackServer> StartAsync(
        AgentSettings settings,
        Func<string, Task<AgentStartResult>> startSigning,
        int port = DefaultPort,
        CancellationToken cancellationToken = default,
        Action<string>? onUntrustedOrigin = null)
    {
        cancellationToken.ThrowIfCancellationRequested();
        if (port is < 1024 or > 65535) throw new ArgumentOutOfRangeException(nameof(port));
        var listener = new HttpListener
        {
            IgnoreWriteExceptions = true
        };
        listener.Prefixes.Add($"http://127.0.0.1:{port}/");
        listener.Start();
        return Task.FromResult(new AgentLoopbackServer(listener, settings, startSigning, onUntrustedOrigin));
    }

    public void UpdateSettings(AgentSettings settings) => _trustedOrigins.Update(settings);

    private async Task RunAsync()
    {
        while (!_shutdown.IsCancellationRequested)
        {
            HttpListenerContext context;
            try
            {
                context = await _listener.GetContextAsync();
            }
            catch (Exception error) when (
                _shutdown.IsCancellationRequested &&
                error is HttpListenerException or ObjectDisposedException)
            {
                break;
            }
            await _concurrency.WaitAsync(_shutdown.Token);
            _ = HandleSafelyAsync(context);
        }
    }

    private async Task HandleSafelyAsync(HttpListenerContext context)
    {
        try
        {
            await HandleAsync(context);
        }
        catch
        {
            AgentDiagnostics.WriteError("LOOPBACK_REQUEST_FAILED");
            if (!context.Response.OutputStream.CanWrite) return;
            context.Response.StatusCode = (int)HttpStatusCode.InternalServerError;
            await WriteJson(context.Response, new { status = "failed", error_code = "LOOPBACK_REQUEST_FAILED" });
        }
        finally
        {
            try { context.Response.Close(); } catch { }
            _concurrency.Release();
        }
    }

    private async Task HandleAsync(HttpListenerContext context)
    {
        var request = context.Request;
        var response = context.Response;
        response.Headers["Cache-Control"] = "no-store";
        response.Headers["X-Content-Type-Options"] = "nosniff";
        var origin = request.Headers["Origin"] ?? "";
        if (!_trustedOrigins.Contains(origin))
        {
            var safeOrigin = SafeOriginForDisplay(origin);
            if (ShouldNotifyUntrustedOrigin(safeOrigin))
            {
                AgentDiagnostics.WriteUntrustedOrigin(safeOrigin);
                _onUntrustedOrigin?.Invoke(safeOrigin);
            }
            response.StatusCode = (int)HttpStatusCode.Forbidden;
            await WriteJson(response, new { status = "failed", error_code = "UNTRUSTED_ORIGIN" });
            return;
        }

        response.Headers["Access-Control-Allow-Origin"] = origin;
        response.Headers["Vary"] = "Origin";
        if (request.HttpMethod == "OPTIONS")
        {
            response.Headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS";
            response.Headers["Access-Control-Allow-Headers"] = "Content-Type";
            if (string.Equals(request.Headers["Access-Control-Request-Private-Network"], "true", StringComparison.OrdinalIgnoreCase))
                response.Headers["Access-Control-Allow-Private-Network"] = "true";
            response.StatusCode = (int)HttpStatusCode.NoContent;
            return;
        }

        if (request.HttpMethod == "GET" && request.Url?.AbsolutePath == "/health")
        {
            response.StatusCode = (int)HttpStatusCode.OK;
            await WriteJson(response, new { status = "ready", protocol_version = ProtocolVersion });
            return;
        }

        if (request.HttpMethod == "POST" && request.Url?.AbsolutePath == "/signing-sessions/start")
        {
            await StartSigning(context);
            return;
        }

        response.StatusCode = (int)HttpStatusCode.NotFound;
        await WriteJson(response, new { status = "failed", error_code = "NOT_FOUND" });
    }

    internal static string SafeOriginForDisplay(string? value)
    {
        if (!Uri.TryCreate(value, UriKind.Absolute, out var uri) ||
            (uri.Scheme != Uri.UriSchemeHttps && uri.Scheme != Uri.UriSchemeHttp) ||
            string.IsNullOrWhiteSpace(uri.Host))
            return "Origin không hợp lệ";
        var origin = uri.GetLeftPart(UriPartial.Authority);
        return origin[..Math.Min(origin.Length, 200)];
    }

    private bool ShouldNotifyUntrustedOrigin(string origin)
    {
        lock (_originNoticeSync)
        {
            var now = DateTimeOffset.UtcNow;
            if (string.Equals(_lastUntrustedOrigin, origin, StringComparison.OrdinalIgnoreCase) &&
                now - _lastUntrustedNoticeAt < TimeSpan.FromSeconds(10))
                return false;
            _lastUntrustedOrigin = origin;
            _lastUntrustedNoticeAt = now;
            return true;
        }
    }

    private async Task StartSigning(HttpListenerContext context)
    {
        var request = context.Request;
        var response = context.Response;
        if (request.ContentType is null ||
            !request.ContentType.StartsWith("application/json", StringComparison.OrdinalIgnoreCase) ||
            request.ContentLength64 > MaxBodyBytes)
        {
            response.StatusCode = request.ContentLength64 > MaxBodyBytes
                ? (int)HttpStatusCode.RequestEntityTooLarge
                : (int)HttpStatusCode.UnsupportedMediaType;
            await WriteJson(response, new { status = "failed", error_code = "INVALID_REQUEST" });
            return;
        }

        string? sessionId;
        try
        {
            using var document = JsonDocument.Parse(await ReadBoundedBody(request.InputStream));
            var root = document.RootElement;
            if (root.ValueKind != JsonValueKind.Object ||
                root.EnumerateObject().Count() != 1 ||
                !root.TryGetProperty("sessionId", out var sessionValue) ||
                sessionValue.ValueKind != JsonValueKind.String)
                throw new JsonException();
            sessionId = sessionValue.GetString();
        }
        catch (JsonException)
        {
            response.StatusCode = (int)HttpStatusCode.BadRequest;
            await WriteJson(response, new { status = "failed", error_code = "INVALID_REQUEST" });
            return;
        }
        catch (InvalidDataException)
        {
            response.StatusCode = (int)HttpStatusCode.RequestEntityTooLarge;
            await WriteJson(response, new { status = "failed", error_code = "INVALID_REQUEST" });
            return;
        }

        if (!SessionReference.IsValid(sessionId))
        {
            response.StatusCode = (int)HttpStatusCode.BadRequest;
            await WriteJson(response, new { status = "invalid_session", error_code = "INVALID_SESSION_REFERENCE" });
            return;
        }

        AgentStartResult result;
        try
        {
            result = await _startSigning(sessionId!);
        }
        catch
        {
            AgentDiagnostics.WriteError("LOOPBACK_START_FAILED");
            result = new AgentStartResult(AgentStartStatus.Failed, "LOOPBACK_START_FAILED");
        }
        response.StatusCode = result.Status == AgentStartStatus.InvalidSession
            ? (int)HttpStatusCode.BadRequest
            : (int)HttpStatusCode.Accepted;
        await WriteJson(response, new { status = result.WireStatus, error_code = result.ErrorCode });
    }

    private static async Task<byte[]> ReadBoundedBody(Stream input)
    {
        using var output = new MemoryStream();
        var buffer = new byte[512];
        int read;
        while ((read = await input.ReadAsync(buffer)) > 0)
        {
            if (output.Length + read > MaxBodyBytes) throw new InvalidDataException("Request body is too large.");
            output.Write(buffer, 0, read);
        }
        return output.ToArray();
    }

    private static async Task WriteJson(HttpListenerResponse response, object value)
    {
        var bytes = Encoding.UTF8.GetBytes(JsonSerializer.Serialize(value));
        response.ContentType = "application/json; charset=utf-8";
        response.ContentLength64 = bytes.Length;
        await response.OutputStream.WriteAsync(bytes);
    }

    public async ValueTask DisposeAsync()
    {
        _shutdown.Cancel();
        _listener.Close();
        try { await _serverLoop; } catch (OperationCanceledException) { }
        _concurrency.Dispose();
        _shutdown.Dispose();
    }
}

internal sealed class TrustedOriginPolicy
{
    private HashSet<string> _origins;
    public TrustedOriginPolicy(AgentSettings settings) => _origins = Origins(settings);
    public bool Contains(string origin) => Volatile.Read(ref _origins).Contains(origin);
    public void Update(AgentSettings settings) => Interlocked.Exchange(ref _origins, Origins(settings));
    private static HashSet<string> Origins(AgentSettings settings) => settings.TrustedOrigins
        .Select(value => value.GetLeftPart(UriPartial.Authority).TrimEnd('/'))
        .ToHashSet(StringComparer.OrdinalIgnoreCase);
}

public static class SessionReference
{
    public static bool IsValid(string? value) =>
        !string.IsNullOrWhiteSpace(value) &&
        System.Text.RegularExpressions.Regex.IsMatch(
            value,
            "^[a-z0-9]{20,40}$",
            System.Text.RegularExpressions.RegexOptions.CultureInvariant |
            System.Text.RegularExpressions.RegexOptions.IgnoreCase);
}
