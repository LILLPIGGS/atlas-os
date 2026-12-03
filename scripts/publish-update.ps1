# Build assinado + latest.json para publicar no GitHub Releases.
# Uso (PowerShell, na pasta do projeto):
#   $env:TAURI_SIGNING_PRIVATE_KEY = Get-Content C:\Users\eders\.tauri\atlas.key -Raw
#   powershell -ExecutionPolicy Bypass -File .\scripts\publish-update.ps1

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

if (-not $env:TAURI_SIGNING_PRIVATE_KEY) {
  throw "Defina TAURI_SIGNING_PRIVATE_KEY antes (conteudo de atlas.key)."
}

Remove-Item Env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD -ErrorAction SilentlyContinue

Write-Host "==> npm run tauri build"
npm run tauri build
if ($LASTEXITCODE -ne 0) { throw "Build falhou" }

Write-Host "==> generate-latest-json"
& .\scripts\generate-latest-json.ps1

$v = (Get-Content .\package.json | ConvertFrom-Json).version
$installerVersion = (Get-Content .\src-tauri\tauri.conf.json | ConvertFrom-Json).version
Write-Host ""
Write-Host "PRONTO para o GitHub Release v$v"
Write-Host "Anexe:"
Write-Host "  - src-tauri\target\release\bundle\nsis\Atlas_${installerVersion}_x64-setup.exe"
Write-Host "  - src-tauri\target\release\bundle\nsis\Atlas_${installerVersion}_x64-setup.exe.sig"
Write-Host "  - latest.json"
Write-Host "Tag: v$v  |  Publish release"
Write-Host "Depois no Atlas: Configuracoes -> Atualizacoes -> Verificar"
