namespace FlowDocker.EOffice.Agent.Tests;

public class ApplicationIconTests
{
    private static string FindRepositoryFile(params string[] segments)
    {
        var directory = new DirectoryInfo(AppContext.BaseDirectory);
        while (directory is not null)
        {
            var candidate = Path.Combine([directory.FullName, .. segments]);
            if (File.Exists(candidate)) return candidate;
            directory = directory.Parent;
        }

        throw new FileNotFoundException($"Không tìm thấy {string.Join('/', segments)}.");
    }

    [Fact]
    public void ProjectEmbedsTheFlowDockerIcon()
    {
        var project = File.ReadAllText(FindRepositoryFile(
            "FlowDocker.EOffice.Agent",
            "FlowDocker.EOffice.Agent.csproj"));

        Assert.Contains(
            "<ApplicationIcon>Assets\\flowdocker-agent.ico</ApplicationIcon>",
            project);
        Assert.Contains(
            "<Resource Include=\"Assets\\flowdocker-agent.ico\"/>",
            project);
    }

    [Fact]
    public void WindowAndTrayUseTheEmbeddedFlowDockerIcon()
    {
        var window = File.ReadAllText(FindRepositoryFile(
            "FlowDocker.EOffice.Agent",
            "MainWindow.xaml"));
        var app = File.ReadAllText(FindRepositoryFile(
            "FlowDocker.EOffice.Agent",
            "App.xaml.cs"));

        Assert.Contains("Icon=\"Assets/flowdocker-agent.ico\"", window);
        Assert.Contains(
            "pack://application:,,,/Assets/flowdocker-agent.ico",
            app);
        Assert.DoesNotContain("SystemIcons.Application", app);
    }
}
