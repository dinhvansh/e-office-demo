param([string]$Configuration = "Release")
$ErrorActionPreference = "Stop"
$agentRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$artifactRoot = Join-Path $agentRoot "artifacts"
$packageDir = Join-Path $artifactRoot "package"
$runtimeDir = Join-Path $packageDir "runtime"
if (Test-Path -LiteralPath $runtimeDir) { Remove-Item -LiteralPath $runtimeDir -Recurse -Force }
dotnet publish (Join-Path $agentRoot "FlowDocker.EOffice.Agent\FlowDocker.EOffice.Agent.csproj") -c $Configuration -r win-x64 --self-contained true -p:PublishSingleFile=true -o $packageDir
$javaHome = if ($env:JAVA_HOME) { $env:JAVA_HOME } else { "C:\Program Files\Eclipse Adoptium\jdk-17.0.19.10-hotspot" }
if (-not (Test-Path -LiteralPath (Join-Path $javaHome "bin\javac.exe"))) {
  throw "A JDK with javac.exe is required at JAVA_HOME=$javaHome"
}
$env:JAVA_HOME = $javaHome
& (Join-Path $javaHome "bin\jlink.exe") --add-modules java.base,java.desktop,java.logging,java.naming,java.security.jgss,java.sql,java.xml,jdk.crypto.ec,jdk.crypto.mscapi --strip-debug --no-header-files --no-man-pages --output $runtimeDir
$maven = "D:\e-office demo\.tools\apache-maven-3.9.9\bin\mvn.cmd"
& $maven -q -f (Join-Path $agentRoot "dss-bridge\pom.xml") clean package -DskipTests
Copy-Item -LiteralPath (Join-Path $agentRoot "dss-bridge\target\dss-bridge-0.1.0.jar") -Destination (Join-Path $packageDir "dss-bridge.jar") -Force
$iscc = Join-Path $env:LOCALAPPDATA "Programs\Inno Setup 6\ISCC.exe"
if (-not (Test-Path -LiteralPath $iscc)) { $iscc = "C:\Program Files (x86)\Inno Setup 6\ISCC.exe" }
& $iscc (Join-Path $PSScriptRoot "FlowDockerAgent.iss")
