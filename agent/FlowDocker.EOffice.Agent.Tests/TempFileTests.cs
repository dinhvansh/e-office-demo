using FlowDocker.EOffice.Agent;
namespace FlowDocker.EOffice.Agent.Tests;
public class TempFileTests {
  [Fact] public void RandomManagedFilesAreDeleted(){string path;using(var temp=new SecureTempFiles()){path=temp.CreatePdfPath();File.WriteAllBytes(path,"%PDF-test"u8.ToArray());Assert.True(File.Exists(path));Assert.EndsWith(".pdf",path);Assert.DoesNotContain("..",Path.GetFileName(path));}Assert.False(File.Exists(path));}
}
