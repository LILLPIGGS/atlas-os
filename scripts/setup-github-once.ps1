# Configuracao UNICA: espelha o codigo no GitHub para a Action publicar releases.
# Depois disso, atualizacoes = eu termino no chat + voce clica Atualizar no Atlas.
#
# Pre-requisito: secret TAURI_SIGNING_PRIVATE_KEY no GitHub
#   https://github.com/LILLPIGGS/atlas-os/settings/secrets/actions
#   Valor = conteudo de C:\Users\eders\.tauri\atlas.key (Bloco de Notas → copiar tudo)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

Write-Host "==> Atualizando codigo do Origin..."
git fetch origin
git reset --hard origin/main

$remote = git remote | Select-String -Pattern "^github$"
if (-not $remote) {
  git remote add github https://github.com/LILLPIGGS/atlas-os.git
}

Write-Host "==> Enviando codigo para o GitHub (pode pedir login/token)..."
git push -u github main --force

$v = (Get-Content .\package.json | ConvertFrom-Json).version
$tag = "v$v"
Write-Host "==> Publicando tag $tag (dispara o build automatico no GitHub Actions)..."
git tag -f $tag
git push github $tag --force

Write-Host ""
Write-Host "OK. Aguarde o Action em:"
Write-Host "  https://github.com/LILLPIGGS/atlas-os/actions"
Write-Host "Quando ficar verde, no Atlas: Configuracoes -> Atualizacoes -> Verificar"
Write-Host "Versao esperada: $v"
