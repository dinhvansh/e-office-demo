using System.IO.Pipes;
using System.Text;

namespace FlowDocker.EOffice.Agent;
public sealed class SingleInstance : IDisposable {
  private const string Name = "FlowDocker.EOffice.Agent.v1"; private readonly Mutex _mutex; private readonly CancellationTokenSource _stop = new();
  public bool IsPrimary { get; } public event Action<string>? MessageReceived;
  public SingleInstance() { _mutex = new Mutex(true, Name, out var created); IsPrimary = created; if (IsPrimary) _ = ListenAsync(); }
  public async Task ForwardAsync(string uri) { if (uri.Length > 2048) return; using var pipe = new NamedPipeClientStream(".", Name, PipeDirection.Out, PipeOptions.Asynchronous); using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(2)); await pipe.ConnectAsync(timeout.Token); var data = Encoding.UTF8.GetBytes(uri); await pipe.WriteAsync(BitConverter.GetBytes(data.Length), timeout.Token); await pipe.WriteAsync(data, timeout.Token); }
  private async Task ListenAsync() { while (!_stop.IsCancellationRequested) { try { using var pipe = new NamedPipeServerStream(Name, PipeDirection.In, 1, PipeTransmissionMode.Byte, PipeOptions.Asynchronous); await pipe.WaitForConnectionAsync(_stop.Token); var sizeBytes = new byte[4]; if (await pipe.ReadAsync(sizeBytes, _stop.Token) != 4) continue; var size = BitConverter.ToInt32(sizeBytes); if (size is < 1 or > 2048) continue; var buffer = new byte[size]; var read = 0; while (read < size) { var n = await pipe.ReadAsync(buffer.AsMemory(read), _stop.Token); if (n == 0) break; read += n; } if (read == size) MessageReceived?.Invoke(Encoding.UTF8.GetString(buffer)); } catch (OperationCanceledException) { } catch { /* IPC input is intentionally not logged. */ } } }
  public void Dispose() { _stop.Cancel(); _mutex.Dispose(); _stop.Dispose(); }
}
