using System.ComponentModel;
using System.Security.Cryptography;
using FlowDocker.EOffice.Agent;

namespace FlowDocker.EOffice.Agent.Tests;

public class AgentFailureTests
{
    [Theory]
    [InlineData("token_not_found", "TOKEN_NOT_FOUND")]
    [InlineData("The smart card has been removed", "TOKEN_REMOVED")]
    [InlineData("PIN dialog cancelled", "PIN_CANCELLED")]
    [InlineData("The operation was canceled", "PIN_CANCELLED")]
    [InlineData("PIN is invalid", "PIN_INVALID")]
    [InlineData("Token is locked", "TOKEN_LOCKED")]
    [InlineData("Provider timed out", "MIDDLEWARE_TIMEOUT")]
    [InlineData("session_expired", "SESSION_EXPIRED")]
    [InlineData("RESULT_UPLOAD_FAILED", "RESULT_UPLOAD_FAILED")]
    [InlineData("Upload kết quả thất bại: 503", "RESULT_UPLOAD_FAILED")]
    [InlineData("CERTIFICATE_NOT_FOUND", "CERTIFICATE_NOT_FOUND")]
    [InlineData("CERTIFICATE_EXPIRED", "CERTIFICATE_EXPIRED")]
    [InlineData("PRIVATE_KEY_NOT_FOUND", "PRIVATE_KEY_NOT_FOUND")]
    [InlineData("KEY_USAGE_INVALID", "KEY_USAGE_INVALID")]
    [InlineData("PROVIDER_UNAVAILABLE", "PROVIDER_UNAVAILABLE")]
    public void MapsProviderMessagesToBackendFailureTaxonomy(string message, string expected) =>
        Assert.Equal(expected, AgentFailure.CodeFor(new InvalidOperationException(message)));

    [Fact]
    public void MapsMiddlewareAndLocalValidationFailures()
    {
        Assert.Equal("MIDDLEWARE_NOT_FOUND", AgentFailure.CodeFor(new Win32Exception()));
        Assert.Equal("PRIVATE_KEY_OPERATION_FAILED", AgentFailure.CodeFor(new CryptographicException()));
        Assert.Equal("LOCAL_VALIDATION_FAILED", AgentFailure.CodeFor(new InvalidDataException()));
    }
}
