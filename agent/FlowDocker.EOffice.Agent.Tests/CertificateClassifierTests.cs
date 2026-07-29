using FlowDocker.EOffice.Agent;

namespace FlowDocker.EOffice.Agent.Tests;

public class CertificateClassifierTests
{
    private static readonly DateTime Now = new(2026, 7, 29, 0, 0, 0, DateTimeKind.Local);

    private static CertificateFacts Valid() =>
        new(Now.AddDays(-1), Now.AddDays(1), true, true, false, true);

    [Theory]
    [InlineData("expired", CertificateRejectionCode.Expired)]
    [InlineData("not-yet-valid", CertificateRejectionCode.NotYetValid)]
    [InlineData("no-private-key", CertificateRejectionCode.PrivateKeyNotFound)]
    [InlineData("invalid-key-usage", CertificateRejectionCode.KeyUsageInvalid)]
    [InlineData("development", CertificateRejectionCode.DevelopmentCertificateBlocked)]
    [InlineData("provider-unavailable", CertificateRejectionCode.ProviderUnavailable)]
    public void ReportsSpecificRejectionReason(string scenario, string expected)
    {
        var facts = Valid();
        facts = scenario switch
        {
            "expired" => facts with { NotAfter = Now.AddSeconds(-1) },
            "not-yet-valid" => facts with { NotBefore = Now.AddSeconds(1) },
            "no-private-key" => facts with { HasPrivateKey = false },
            "invalid-key-usage" => facts with { SupportsDigitalSignature = false },
            "development" => facts with { IsDevelopment = true },
            "provider-unavailable" => facts with { ProviderAvailable = false },
            _ => facts
        };
        Assert.Contains(expected, CertificateClassifier.RejectionReasons(facts, Now, false));
    }

    [Fact]
    public void AllowsDevelopmentCertificateOnlyWhenExplicitlyEnabled()
    {
        var facts = Valid() with { IsDevelopment = true };
        Assert.Empty(CertificateClassifier.RejectionReasons(facts, Now, true));
    }

    [Theory]
    [InlineData(0, 0, BackgroundCertificateDecision.NoCertificate)]
    [InlineData(2, 0, BackgroundCertificateDecision.AllInvalid)]
    [InlineData(1, 1, BackgroundCertificateDecision.AutoStart)]
    [InlineData(2, 2, BackgroundCertificateDecision.SelectCertificate)]
    public void ChoosesBackgroundOrAttentionFlow(int enumerated, int valid, BackgroundCertificateDecision expected) =>
        Assert.Equal(expected, BackgroundSigningPolicy.Decide(enumerated, valid));
}
