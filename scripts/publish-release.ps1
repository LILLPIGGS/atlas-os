# Publica a versao atual no GitHub Actions (sem compilar no PC).
# Depois que o Action ficar verde, atualize so pelo botao no Atlas.
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

Write-Host "==> Sincronizando com Origin..."
git fetch origin
git pull --ff-only origin main

$remote = git remote | Select-String -Pattern "^github$"
if (-not $remote) {
  git remote add github https://github.com/LILLPIGGS/atlas-os.git
}

$v = (Get-Content .\package.json | ConvertFrom-Json).version
$tag = "v$v"

Write-Host "==> Enviando codigo para GitHub..."
git push github main

Write-Host "==> Publicando tag $tag (dispara Release)..."
git tag -f $tag
git push github $tag --force

Write-Host ""
Write-Host "OK. Aguarde o Action verde em:"
Write-Host "  https://github.com/LILLPIGGS/atlas-os/actions"
Write-Host "Depois no Atlas: Atualizacoes -> Verificar (versao $v)"
