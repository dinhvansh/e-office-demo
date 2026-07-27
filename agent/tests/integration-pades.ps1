$ErrorActionPreference = "Stop"
$testRoot = Join-Path $env:TEMP ("flowdocker-pades-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $testRoot | Out-Null
Write-Host "integration: temp-ready"
try {
  $testCertificate = Get-ChildItem Cert:\CurrentUser\My | Where-Object { $_.Subject -eq "CN=localhost" -and $_.HasPrivateKey -and $_.NotAfter -gt (Get-Date) } | Select-Object -First 1
  if (-not $testCertificate) { throw "No eligible localhost software certificate is available for integration testing." }
  Write-Host "integration: certificate-ready"
  $source = Join-Path $testRoot "source.pdf"
  $env:FLOWDOCKER_TEST_PDF = $source
  Push-Location (Join-Path $PSScriptRoot "..\..\backend")
  try {
    node -e "const {PDFDocument}=require('pdf-lib');(async()=>{const p=await PDFDocument.create();p.addPage([600,800]);require('fs').writeFileSync(process.env.FLOWDOCKER_TEST_PDF,await p.save({useObjectStreams:false}));})().catch(()=>process.exit(1))"
    Write-Host "integration: pdf-ready"
  } finally {
    Pop-Location
  }
  $text = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes("FlowDocker automated PAdES test"))
  $java = "C:\Program Files\Eclipse Adoptium\jdk-17.0.19.10-hotspot\bin\java.exe"
  $jar = (Resolve-Path (Join-Path $PSScriptRoot "..\dss-bridge\target\dss-bridge-0.1.0.jar")).Path
  $previousPreference = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  $results = foreach ($rotation in 0, 90, 180, 270) {
    $signed = Join-Path $testRoot ("signed-" + $rotation + ".pdf")
    $bridgeOutput = & $java -jar $jar sign --source $source --output $signed --thumbprint $testCertificate.Thumbprint --page 1 --x 60 --y 80 --width 180 --height 80 --rotation $rotation --text64 $text 2>&1
    $bridgeExitCode = $LASTEXITCODE
    if ($bridgeExitCode -ne 0) { throw ($bridgeOutput -join " ") }
    $sourceSize = (Get-Item -LiteralPath $source).Length
    $signedSize = (Get-Item -LiteralPath $signed).Length
    $prefix = [Text.Encoding]::ASCII.GetString([IO.File]::ReadAllBytes($signed), 0, 5)
    [pscustomobject]@{
      Rotation = $rotation
      BridgeResult = @($bridgeOutput | Where-Object { $_.ToString() -like "RESULT *" }).Count -eq 1
      PdfPrefix = $prefix
      IncrementalSizeGrowth = $signedSize -gt $sourceSize
      SourceSize = $sourceSize
      SignedSize = $signedSize
    }
  }
  $ErrorActionPreference = $previousPreference
  Write-Host "integration: bridge-returned"
  $results
} finally {
  $resolved = [IO.Path]::GetFullPath($testRoot)
  $tempBase = [IO.Path]::GetFullPath($env:TEMP)
  if ($resolved.StartsWith($tempBase, [StringComparison]::OrdinalIgnoreCase)) {
    Remove-Item -LiteralPath $resolved -Recurse -Force -ErrorAction SilentlyContinue
  }
}
