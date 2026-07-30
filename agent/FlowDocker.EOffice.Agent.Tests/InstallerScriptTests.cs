using FlowDocker.EOffice.Agent;

namespace FlowDocker.EOffice.Agent.Tests;

public class InstallerScriptTests
{
    private static string InstallerScript()
    {
        var directory = new DirectoryInfo(AppContext.BaseDirectory);
        while (directory is not null)
        {
            var candidate = Path.Combine(directory.FullName, "installer", "FlowDockerAgent.iss");
            if (File.Exists(candidate)) return File.ReadAllText(candidate);
            directory = directory.Parent;
        }
        throw new FileNotFoundException("Không tìm thấy FlowDockerAgent.iss từ test output.");
    }

    [Fact]
    public void ProductionPackageExcludesDebugSymbols() =>
        Assert.Contains("Excludes: \"*.pdb\"", InstallerScript());

    [Fact]
    public void InstallerUsesTheFlowDockerApplicationIcon() =>
        Assert.Contains(
            "SetupIconFile=..\\FlowDocker.EOffice.Agent\\Assets\\flowdocker-agent.ico",
            InstallerScript());

    [Fact]
    public void BackgroundSigningHotfixHasAnUpgradeVersion() =>
        Assert.Contains("#define AppVersion \"0.2.1\"", InstallerScript());

    [Fact]
    public void CommandLineOriginIsRejectedBeforeSilentWizardStarts()
    {
        var script = InstallerScript();
        var initializeSetup = script[script.IndexOf("function InitializeSetup()", StringComparison.Ordinal)..];
        initializeSetup = initializeSetup[..initializeSetup.IndexOf("procedure InitializeWizard()", StringComparison.Ordinal)];
        Assert.Contains("not IsValidOrigin(ParameterOrigin)", initializeSetup);
        Assert.Contains("Result := False", initializeSetup);
    }

    [Fact]
    public void RepairWithoutAnOriginPreservesExistingConfig()
    {
        var script = InstallerScript();
        Assert.Contains("ConfigExistedBeforeInstall", script);
        Assert.Contains("if Origin <> '' then begin", script);
        Assert.Contains("Pos('\"startWithWindows\":true'", script);
    }
}
