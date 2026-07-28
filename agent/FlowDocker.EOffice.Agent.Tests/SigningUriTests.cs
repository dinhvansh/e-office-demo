using FlowDocker.EOffice.Agent;
namespace FlowDocker.EOffice.Agent.Tests;
public class SigningUriTests {
  private const string Session="cm12345678901234567890"; private const string Token="AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
  [Fact] public void AcceptsExactProtocol(){Assert.True(SigningLaunch.TryParse($"flowdocker-eoffice-sign://start?session={Session}&activation={Token}",out var launch));Assert.Equal(Session,launch!.SessionId);Assert.DoesNotContain(Token,launch.Redacted());}
  [Fact] public void HealthProbeCarriesNoSessionOrActivationSecret(){Assert.True(SigningLaunch.IsHealthProbe("flowdocker-eoffice-sign://health"));Assert.False(SigningLaunch.IsHealthProbe($"flowdocker-eoffice-sign://health?session={Session}"));}
  [Theory][InlineData("http://start?session=cm12345678901234567890&activation=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA")][InlineData("flowdocker-eoffice-sign://wrong?session=cm12345678901234567890&activation=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA")][InlineData("flowdocker-eoffice-sign://start?session=bad&activation=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA")][InlineData("flowdocker-eoffice-sign://start?session=cm12345678901234567890&activation=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA&x=1")][InlineData("flowdocker-eoffice-sign://start?session=cm12345678901234567890&session=cm12345678901234567890&activation=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA")][InlineData("flowdocker-eoffice-sign://start?session=cm12345678901234567890&activation=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA#fragment")]
  public void RejectsMalformedOrExpandedProtocol(string value)=>Assert.False(SigningLaunch.TryParse(value,out _));
  [Fact] public void RejectsOversizedUri()=>Assert.False(SigningLaunch.TryParse("flowdocker-eoffice-sign://start?"+new string('a',2100),out _));
}
