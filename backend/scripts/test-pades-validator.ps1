$ErrorActionPreference = "Stop"
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$javaHome = if ($env:JAVA_HOME) { $env:JAVA_HOME } else { "C:\Program Files\Eclipse Adoptium\jdk-17.0.19.10-hotspot" }
$java = Join-Path $javaHome "bin\java.exe"
$signerJar = Join-Path $repoRoot "agent\dss-bridge\target\dss-bridge-0.1.0.jar"
$validatorJar = Join-Path $repoRoot "backend\dss-validator\target\pades-validator-0.1.0.jar"
$certificate = Get-ChildItem Cert:\CurrentUser\My | Where-Object { $_.Subject -eq "CN=localhost" -and $_.HasPrivateKey } | Select-Object -First 1
if (-not $certificate) { throw "A CurrentUser CN=localhost software certificate is required for the validator integration test" }
if (-not (Test-Path -LiteralPath $signerJar) -or -not (Test-Path -LiteralPath $validatorJar)) { throw "Build signer and validator JARs before running this test" }

$root = Join-Path ([IO.Path]::GetTempPath()) ("eoffice-pades-validator-" + [Guid]::NewGuid().ToString("N"))
[IO.Directory]::CreateDirectory($root) | Out-Null
$source = Join-Path $root "source.pdf"
$signed1 = Join-Path $root "signed-1.pdf"
$signed2 = Join-Path $root "signed-2.pdf"
$copied = Join-Path $root "copied.pdf"
$appended = Join-Path $root "appended.pdf"
$malformed = Join-Path $root "malformed.pdf"

function Invoke-Validator([string]$left, [string]$right, [int]$page, [double]$x, [double]$y, [double]$width, [double]$height, [bool]$expectSuccess) {
  $previousPreference = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  $output = & $java -jar $validatorJar $left $right $page $x $y $width $height 2.0 2>&1
  $succeeded = $LASTEXITCODE -eq 0
  $ErrorActionPreference = $previousPreference
  if ($succeeded -ne $expectSuccess) { throw "Validator expectation failed: success=$succeeded output=$output" }
  if ($expectSuccess) {
    $report = $output | ConvertFrom-Json
    if ($report.ok -ne $true -or $report.validationStatus -ne "cryptographically_valid") { throw "Invalid structured validation report" }
    return $report
  }
}

try {
  $node = "const {PDFDocument}=require('./backend/node_modules/pdf-lib');const fs=require('fs');(async()=>{const p=await PDFDocument.create();p.addPage([612,792]);fs.writeFileSync(process.argv[1],await p.save({useObjectStreams:false}));})()"
  & node -e $node $source
  if ($LASTEXITCODE -ne 0) { throw "Unable to create PDF fixture" }
  $text = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes("FlowDocker validator integration"))

  & $java -jar $signerJar sign --source $source --output $signed1 --thumbprint $certificate.Thumbprint --page 1 --x 120 --y 160 --width 180 --height 80 --rotation 0 --text64 $text | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "Unable to create first PAdES fixture" }
  $first = Invoke-Validator $source $signed1 1 120 552 180 80 $true
  if ($first.signatureCount -ne 1 -or $first.sourceSignatureCount -ne 0) { throw "Unexpected first signature count" }

  & $java -jar $signerJar sign --source $signed1 --output $signed2 --thumbprint $certificate.Thumbprint --page 1 --x 320 --y 300 --width 180 --height 80 --rotation 0 --text64 $text | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "Unable to create second PAdES fixture" }
  $second = Invoke-Validator $signed1 $signed2 1 320 412 180 80 $true
  if ($second.signatureCount -ne 2 -or $second.sourceSignatureCount -ne 1) { throw "Previous signature was not preserved" }

  [IO.File]::Copy($source, $copied)
  Invoke-Validator $source $copied 1 120 552 180 80 $false
  $bytes = [IO.File]::ReadAllBytes($signed1) + [byte]0
  [IO.File]::WriteAllBytes($appended, $bytes)
  Invoke-Validator $source $appended 1 120 552 180 80 $false
  Invoke-Validator $source $signed1 1 130 552 180 80 $false
  [IO.File]::WriteAllBytes($malformed, [Text.Encoding]::ASCII.GetBytes("not-a-pdf"))
  Invoke-Validator $source $malformed 1 120 552 180 80 $false
  Write-Output "PAdES validator integration passed: valid, multi-signature preservation, no-signature, byte-range, field mismatch, malformed PDF"
} finally {
  if (Test-Path -LiteralPath $root) { [IO.Directory]::Delete($root, $true) }
}
