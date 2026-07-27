using System.Security.Cryptography;
using System.IO;

namespace FlowDocker.EOffice.Agent;
public sealed class SecureTempFiles : IDisposable {
  private readonly string _root; private readonly List<string> _files = new();
  public SecureTempFiles() { _root = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "FlowDocker", "EOfficeAgent", "temp"); Directory.CreateDirectory(_root); CleanupStale(_root); }
  public string CreatePdfPath() { var path = Path.Combine(_root, Convert.ToHexString(RandomNumberGenerator.GetBytes(20)).ToLowerInvariant() + ".pdf"); _files.Add(path); return path; }
  public string CreatePath(string extension) { if (string.IsNullOrWhiteSpace(extension) || !extension.StartsWith('.') || extension.Length > 5 || extension.Any(char.IsWhiteSpace)) throw new ArgumentException("Invalid temp extension."); var path = Path.Combine(_root, Convert.ToHexString(RandomNumberGenerator.GetBytes(20)).ToLowerInvariant() + extension.ToLowerInvariant()); _files.Add(path); return path; }
  public void Dispose() { foreach (var path in _files) TryDelete(path); }
  public static void TryDelete(string path) { try { if (File.Exists(path)) File.Delete(path); } catch { } }
  private static void CleanupStale(string root) { foreach (var path in Directory.EnumerateFiles(root, "*.pdf")) { try { if (File.GetLastWriteTimeUtc(path) < DateTime.UtcNow.AddHours(-2)) File.Delete(path); } catch { } } }
}
