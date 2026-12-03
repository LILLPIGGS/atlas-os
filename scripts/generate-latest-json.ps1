# Gera latest.json para o atualizador do Atlas (Windows).
# Uso (na pasta do projeto):
#   powershell -ExecutionPolicy Bypass -File .\scripts\generate-latest-json.ps1

param(
  [string]$BundleDir,
  [string]$OutputPath,
  [string]$Repository = "LILLPIGGS/atlas-os",
  [string]$Tag,
  [switch]$PassThru
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
if (-not $BundleDir) { $BundleDir = Join-Path $root "src-tauri/target/release/bundle/nsis" }
if (-not $OutputPath) { $OutputPath = Join-Path $root "latest.json" }

$publicVersion = (Get-Content -LiteralPath (Join-Path $root "package.json") -Raw | ConvertFrom-Json).version
$installerVersion = (Get-Content -LiteralPath (Join-Path $root "src-tauri/tauri.conf.json") -Raw | ConvertFrom-Json).version
if (-not $Tag) { $Tag = "v$publicVersion" }
if ($Tag -cne "v$publicVersion") { throw "A tag deve corresponder à versão pública v$publicVersion." }

$installers = @(Get-ChildItem -LiteralPath $BundleDir -File -Filter "*_${installerVersion}_x64-setup.exe")
if ($installers.Count -ne 1) {
  throw "Esperado exatamente um instalador Windows x64 da versão $installerVersion em $BundleDir."
}
$setup = $installers[0]
$sigPath = "$($setup.FullName).sig"
if (-not (Test-Path -LiteralPath $sigPath -PathType Leaf)) { throw "Assinatura ausente: $sigPath" }
$sig = ([string](Get-Content -LiteralPath $sigPath -Raw)).Trim()
if (-not $sig) { throw "Assinatura vazia: $sigPath" }
$url = "https://github.com/$Repository/releases/download/$Tag/$($setup.Name)"

$obj = [ordered]@{
  version  = $installerVersion
  notes    = "Atlas $publicVersion"
  pub_date = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
  platforms = [ordered]@{
    "windows-x86_64" = [ordered]@{
      signature = $sig
      url       = $url
    }
  }
}

$json = $obj | ConvertTo-Json -Depth 6
[System.IO.File]::WriteAllText($OutputPath, $json)
Write-Host "Manifesto de $($setup.Name): $OutputPath"
if ($PassThru) { $setup }
