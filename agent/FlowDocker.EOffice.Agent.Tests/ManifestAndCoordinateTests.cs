using System.Text.Json;
using FlowDocker.EOffice.Agent;
namespace FlowDocker.EOffice.Agent.Tests;
public class ManifestAndCoordinateTests {
  private static JsonElement Manifest(int rotation=0,double x=.1,double y=.2,double width=.3,double height=.1,string reason="Ký xác nhận tài liệu trên E-Office")=>JsonSerializer.SerializeToElement(new { protocolVersion="1",sessionId="cm12345678901234567890",documentName="a.pdf",sourceSha256=new string('a',64),sourceSizeBytes=100,expiresAt="2030-01-01T00:00:00Z",field=new { fieldId=1,pageNumber=1,x,y,width,height,pageWidth=600,pageHeight=800,pageRotation=rotation,coordinateSystem="normalized_top_left_v1" },appearance=new{},signatureMetadata=new{reason} });
  [Theory][InlineData(0)][InlineData(90)][InlineData(180)][InlineData(270)] public void MapsAllPageRotations(int rotation){var m=ManifestParser.Parse(Manifest(rotation),"cm12345678901234567890",1024);var b=CoordinateMapper.ToDss(m.Field);Assert.Equal(60,b.XFromLeft);Assert.Equal(160,b.YFromTop);Assert.Equal(180,b.Width);Assert.Equal(80,b.Height);Assert.Equal(rotation,b.PageRotation);}
  [Fact] public void RejectsOutsideBounds()=>Assert.Throws<InvalidDataException>(()=>ManifestParser.Parse(Manifest(x:.9,width:.2),"cm12345678901234567890",1024));
  [Fact] public void RejectsSessionMismatch()=>Assert.Throws<InvalidDataException>(()=>ManifestParser.Parse(Manifest(),"cm00000000000000000000",1024));
  [Fact] public void ParsesBoundedSignatureMetadata(){var m=ManifestParser.Parse(Manifest(),"cm12345678901234567890",1024);Assert.Equal("Ký xác nhận tài liệu trên E-Office",m.Metadata.Reason);Assert.Null(m.Metadata.Location);}
  [Fact] public void RejectsOversizedSignatureMetadata()=>Assert.Throws<InvalidDataException>(()=>ManifestParser.Parse(Manifest(reason:new string('x',201)),"cm12345678901234567890",1024));
}
