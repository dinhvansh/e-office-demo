using FlowDocker.EOffice.Agent;
namespace FlowDocker.EOffice.Agent.Tests;
public class StateMachineTests {
  [Fact] public void HappyPathIsTerminal(){var s=new AgentStateMachine();foreach(var n in new[]{AgentState.Activating,AgentState.FetchingManifest,AgentState.Downloading,AgentState.VerifyingSource,AgentState.SelectingCertificate,AgentState.WaitingForPin,AgentState.Signing,AgentState.VerifyingResult,AgentState.Uploading,AgentState.ResultReceived})s.MoveTo(n);Assert.Equal(AgentState.ResultReceived,s.State);Assert.Throws<InvalidOperationException>(()=>s.MoveTo(AgentState.Signing));}
  [Fact] public void FailureAndCancellationAreTerminal(){var failed=new AgentStateMachine();failed.MoveTo(AgentState.Activating);failed.MoveTo(AgentState.Failed);Assert.Throws<InvalidOperationException>(()=>failed.MoveTo(AgentState.Activating));var cancelled=new AgentStateMachine();cancelled.MoveTo(AgentState.Activating);cancelled.MoveTo(AgentState.Cancelled);Assert.Throws<InvalidOperationException>(()=>cancelled.MoveTo(AgentState.Activating));}
}
