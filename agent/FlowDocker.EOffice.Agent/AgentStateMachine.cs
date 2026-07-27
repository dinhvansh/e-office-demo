namespace FlowDocker.EOffice.Agent;
public enum AgentState { Idle, Activating, FetchingManifest, Downloading, VerifyingSource, SelectingCertificate, WaitingForPin, Signing, VerifyingResult, Uploading, ResultReceived, Failed, Cancelled, Expired }
public sealed class AgentStateMachine {
  private static readonly IReadOnlyDictionary<AgentState, AgentState[]> Allowed = new Dictionary<AgentState, AgentState[]> {
    [AgentState.Idle]=[AgentState.Activating], [AgentState.Activating]=[AgentState.FetchingManifest,AgentState.Failed,AgentState.Cancelled,AgentState.Expired],
    [AgentState.FetchingManifest]=[AgentState.Downloading,AgentState.Failed,AgentState.Cancelled,AgentState.Expired], [AgentState.Downloading]=[AgentState.VerifyingSource,AgentState.Failed,AgentState.Cancelled,AgentState.Expired],
    [AgentState.VerifyingSource]=[AgentState.SelectingCertificate,AgentState.Failed,AgentState.Cancelled,AgentState.Expired], [AgentState.SelectingCertificate]=[AgentState.WaitingForPin,AgentState.Failed,AgentState.Cancelled,AgentState.Expired],
    [AgentState.WaitingForPin]=[AgentState.Signing,AgentState.Failed,AgentState.Cancelled,AgentState.Expired], [AgentState.Signing]=[AgentState.VerifyingResult,AgentState.Failed,AgentState.Cancelled,AgentState.Expired],
    [AgentState.VerifyingResult]=[AgentState.Uploading,AgentState.Failed,AgentState.Cancelled,AgentState.Expired], [AgentState.Uploading]=[AgentState.ResultReceived,AgentState.Failed,AgentState.Cancelled,AgentState.Expired],
    [AgentState.ResultReceived]=[], [AgentState.Failed]=[], [AgentState.Cancelled]=[], [AgentState.Expired]=[]
  };
  public AgentState State { get; private set; } = AgentState.Idle;
  public void MoveTo(AgentState next) { if (!Allowed[State].Contains(next)) throw new InvalidOperationException($"Invalid Agent transition {State} -> {next}."); State=next; }
}
