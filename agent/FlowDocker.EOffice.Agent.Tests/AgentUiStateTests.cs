using FlowDocker.EOffice.Agent;

namespace FlowDocker.EOffice.Agent.Tests;

public class AgentUiStateTests
{
    [Theory]
    [InlineData(true, 1, false, true)]
    [InlineData(true, 0, false, false)]
    [InlineData(true, 2, false, false)]
    [InlineData(false, 1, false, false)]
    [InlineData(true, 1, true, false)]
    public void AutoSigningRequiresSigningUriAndExactlyOneCertificate(
        bool launchedFromSigningUri, int certificateCount, bool isSigning, bool expected) =>
        Assert.Equal(expected, AgentUiState.ShouldAutoStartSigning(launchedFromSigningUri, certificateCount, isSigning));

    [Fact]
    public void PollingUpdatesStatusWhenTokenIsInserted() =>
        Assert.Equal("Đã tự chọn chứng thư số hợp lệ.", AgentUiState.CertificateRefreshMessage(0, 1, false));

    [Fact]
    public void PollingUpdatesStatusWhenTokenIsRemoved() =>
        Assert.Equal("USB Token đã bị rút hoặc không còn chứng thư số hợp lệ.", AgentUiState.CertificateRefreshMessage(1, 0, false));

    [Fact]
    public void StablePollingDoesNotReplaceAnActiveStatus() =>
        Assert.Null(AgentUiState.CertificateRefreshMessage(1, 1, false));
}
