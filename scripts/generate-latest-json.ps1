# Gera latest.json para o atualizador do Atlas (Windows).
# Uso (na pasta do projeto):
#   powershell -ExecutionPolicy Bypass -File .\scripts\generate-latest-json.ps1

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$setup = Get-ChildItem ".\src-tauri\target\release\bundle\nsis\*-setup.exe" |
  Where-Object { $_.Name -notlike "*.sig" } |
  Select-Object -First 1

if (-not $setup) {
  throw "Nao achei o setup.exe em src-tauri\target\release\bundle\nsis\"
}

$sigPath = "$($setup.FullName).sig"
if (-not (Test-Path $sigPath)) {
  throw "Nao achei o arquivo .sig: $sigPath"
}

$sig = (Get-Content $sigPath -Raw).Trim()
$pkg = Get-Content ".\package.json" -Raw | ConvertFrom-Json
$version = $pkg.version
$tag = "v$version"
$url = "https://github.com/LILLPIGGS/atlas-os/releases/download/$tag/$($setup.Name)"

$obj = [ordered]@{
  version  = $version
  notes    = "Atlas $version"
  pub_date = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
  platforms = [ordered]@{
    "windows-x86_64" = [ordered]@{
      signature = $sig
      url       = $url
    }
  }
}

$out = Join-Path $root "latest.json"
$json = $obj | ConvertTo-Json -Depth 6
[System.IO.File]::WriteAllText($out, $json)
Write-Host "OK: $out"
Write-Host "Abra o arquivo e confira se comeca com {"
notepad $out
