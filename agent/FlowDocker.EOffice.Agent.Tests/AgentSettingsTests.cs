using FlowDocker.EOffice.Agent;

namespace FlowDocker.EOffice.Agent.Tests;

public class AgentSettingsTests
{
    [Theory]
    [InlineData("https://eoffice.company.com")]
    [InlineData("https://eoffice.company.com/")]
    [InlineData("http://localhost:4000")]
    [InlineData("http://127.0.0.1:4000")]
    public void AcceptsTrustedOrigins(string value)
    {
        Assert.True(AgentSettings.TryNormalize(value, out var uri));
        Assert.EndsWith("/", uri.ToString());
    }

    [Theory]
    [InlineData("http://eoffice.company.com")]
    [InlineData("file:///tmp/eoffice")]
    [InlineData("https://user:pass@eoffice.company.com")]
    [InlineData("https://eoffice.company.com/path")]
    [InlineData("https://eoffice.company.com/?token=secret")]
    public void RejectsUntrustedOrigins(string value) =>
        Assert.False(AgentSettings.TryNormalize(value, out _));

    [Fact]
    public void ApiAndBrowserOriginsCanBeConfiguredSeparately()
    {
        Assert.True(AgentSettings.TryNormalize("http://localhost:4000", out var api));
        Assert.True(AgentSettings.TryNormalize("http://localhost:3100", out var browser));
        Assert.NotEqual(api, browser);
    }
}
