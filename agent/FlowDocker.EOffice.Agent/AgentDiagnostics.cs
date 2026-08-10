using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Text;

namespace FlowDocker.EOffice.Agent;

public static class AgentDiagnostics
{
    private const long MaxLogBytes = 1024 * 1024;
    private static readonly object Sync = new();
    private static readonly string LogPath = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "FlowDocker", "EOfficeAgent", "agent-diagnostics.log");

    public static async Task<T> MeasureAsync<T>(string stage, Func<Task<T>> action)
    {
        var stopwatch = Stopwatch.StartNew();
        try { return await action(); }
        finally { WriteDuration(stage, stopwatch.Elapsed); }
    }

    public static async Task MeasureAsync(string stage, Func<Task> action)
    {
        var stopwatch = Stopwatch.StartNew();
        try { await action(); }
        finally { WriteDuration(stage, stopwatch.Elapsed); }
    }

    public static void WriteDuration(string stage, TimeSpan elapsed) =>
        Write($"duration stage={SafeStage(stage)} elapsed_ms={elapsed.TotalMilliseconds.ToString("F0", CultureInfo.InvariantCulture)}");

    public static void WriteError(string code) => Write($"error code={SafeStage(code)}");

    public static void WriteUntrustedOrigin(string origin)
    {
        var safe = new string(origin.Where(character => char.IsAsciiLetterOrDigit(character) || character is ':' or '/' or '.' or '-').ToArray());
        Write($"error code=UNTRUSTED_ORIGIN origin={safe[..Math.Min(safe.Length, 200)]}");
    }

    public static void WriteFailureDetail(string detail)
    {
        var safe = new string(detail.Where(character => char.IsLetterOrDigit(character) || character is ' ' or '_' or '-' or '.' or ':' or ',' or '(' or ')').ToArray());
        if (string.IsNullOrWhiteSpace(safe)) safe = "unavailable";
        Write($"failure_detail value={safe[..Math.Min(safe.Length, 300)]}");
    }

    private static string SafeStage(string value)
    {
        var safe = new string(value.Where(character => char.IsAsciiLetterOrDigit(character) || character is '_' or '-').ToArray());
        return string.IsNullOrEmpty(safe) ? "UNKNOWN" : safe[..Math.Min(safe.Length, 64)];
    }

    private static void Write(string message)
    {
        lock (Sync)
        {
            try
            {
                Directory.CreateDirectory(Path.GetDirectoryName(LogPath)!);
                if (File.Exists(LogPath) && new FileInfo(LogPath).Length >= MaxLogBytes)
                    File.Move(LogPath, LogPath + ".previous", true);
                File.AppendAllText(LogPath, $"{DateTimeOffset.UtcNow:O} {message}{Environment.NewLine}", Encoding.UTF8);
            }
            catch
            {
                // Diagnostics must never interrupt signing.
            }
        }
    }
}
