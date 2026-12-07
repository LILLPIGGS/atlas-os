<#
.SYNOPSIS
  Atlas 0.5.3 — gera uma build do ATLAS TEST (Developer Edition) e a publica na pasta LOCAL de builds.

.DESCRIPTION
  - Compila com o overlay src-tauri/tauri.test.conf.json e a feature Cargo `devcenter`
    (identificador com.atlas.pls.test, executável atlas-test.exe, ícone TEST).
  - Assina o instalador com a CHAVE DE TESTE (%USERPROFILE%\.atlas-dev\updater-test.key),
    nunca com a chave de produção. A chave é criada na primeira execução.
  - Copia o instalador para a pasta de builds (padrão %USERPROFILE%\AtlasBuilds\test, ou
    $env:ATLAS_TEST_BUILDS_DIR), arquiva a build anterior em history\b<N>\ e grava latest.json
    de forma atômica. Nada é enviado ao GitHub nem à internet.
  - Não instala nada e não toca no Atlas Stable (%LOCALAPPDATA%\Atlas, %APPDATA%\com.atlas.pls).

.PARAMETER Notes
  Texto livre mostrado no painel de atualização local ("o que mudou nesta build").

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\build-test-channel.ps1 -Notes "Corrige o filtro do console"
#>
[CmdletBinding()]
param(
  [string]$Notes = ""
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version 2.0

$Repo = Split-Path -Parent $PSScriptRoot
$TestConf = Join-Path $Repo "src-tauri\tauri.test.conf.json"
$StableConf = Join-Path $Repo "src-tauri\tauri.conf.json"
$Identifier = "com.atlas.pls.test"

$BuildsDir = if ($env:ATLAS_TEST_BUILDS_DIR) { $env:ATLAS_TEST_BUILDS_DIR } else { Join-Path $env:USERPROFILE "AtlasBuilds\test" }
$KeyDir = Join-Path $env:USERPROFILE ".atlas-dev"
$KeyPath = Join-Path $KeyDir "updater-test.key"
$PubPath = "$KeyPath.pub"
$PassPath = Join-Path $KeyDir "updater-test.password"
$TargetDir = Join-Path $Repo "src-tauri\target\test-channel"

$Utf8NoBom = New-Object System.Text.UTF8Encoding($false)

function Write-Step([string]$msg) { Write-Host "==> $msg" -ForegroundColor Cyan }
function Fail([string]$msg) { Write-Host "ERRO: $msg" -ForegroundColor Red; exit 1 }

function Write-JsonAtomic([string]$path, $obj) {
  $json = $obj | ConvertTo-Json -Depth 5
  $tmp = "$path.tmp"
  [System.IO.File]::WriteAllText($tmp, $json, $Utf8NoBom)
  if (Test-Path $path) {
    [System.IO.File]::Replace($tmp, $path, [NullString]::Value)
  } else {
    [System.IO.File]::Move($tmp, $path)
  }
}

function Read-Manifest([string]$path) {
  if (-not (Test-Path $path)) { return $null }
  try { return (Get-Content -Raw -Encoding UTF8 $path | ConvertFrom-Json) } catch { return $null }
}

# --- 0. Pré-condições -------------------------------------------------------------------------
if (-not (Test-Path $TestConf)) { Fail "Não achei $TestConf. Rode o script a partir do repositório do Atlas." }
Push-Location $Repo
try {
  # --- 1. Chave de teste (separada da chave de produção) ---------------------------------------
  Write-Step "Chave de assinatura do canal Test"
  if (-not (Test-Path $KeyDir)) { New-Item -ItemType Directory -Path $KeyDir | Out-Null }
  if (-not (Test-Path $KeyPath)) {
    $bytes = New-Object byte[] 24
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    $pass = [Convert]::ToBase64String($bytes)
    [System.IO.File]::WriteAllText($PassPath, $pass, $Utf8NoBom)
    $ErrorActionPreference = "Continue"
    & npx tauri signer generate --ci -p $pass -w $KeyPath | Out-Null
    $ErrorActionPreference = "Stop"
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path $PubPath)) { Fail "Não foi possível gerar a chave de teste." }
    Write-Host "   chave de teste criada em %USERPROFILE%\.atlas-dev (fica só nesta máquina)."
  }
  if (-not (Test-Path $PassPath)) { Fail "Falta $PassPath (senha da chave de teste). Apague a chave de teste para gerar outra." }
  $TestPub = (Get-Content -Raw $PubPath).Trim()
  $StablePub = ((Get-Content -Raw -Encoding UTF8 $StableConf | ConvertFrom-Json).plugins.updater.pubkey).Trim()
  if ($TestPub -eq $StablePub) { Fail "A chave de teste é a mesma da produção. Abortado: o canal Test nunca usa a chave oficial." }

  # --- 2. Número da build e commit ------------------------------------------------------------
  Write-Step "Identificação da build"
  if (-not (Test-Path $BuildsDir)) { New-Item -ItemType Directory -Path $BuildsDir | Out-Null }
  $counterPath = Join-Path $BuildsDir "build-counter.txt"
  $last = 0
  if (Test-Path $counterPath) { [int]::TryParse((Get-Content -Raw $counterPath).Trim(), [ref]$last) | Out-Null }
  $latestPath = Join-Path $BuildsDir "latest.json"
  $prev = Read-Manifest $latestPath
  if ($prev -and [int]$prev.build -gt $last) { $last = [int]$prev.build }
  $histRoot = Join-Path $BuildsDir "history"
  if (Test-Path $histRoot) {
    foreach ($d in Get-ChildItem -Directory $histRoot) {
      $n = 0
      if ($d.Name -match '^b(\d+)$' -and [int]::TryParse($Matches[1], [ref]$n) -and $n -gt $last) { $last = $n }
    }
  }
  $Build = $last + 1
  $commit = (& git rev-parse --short HEAD).Trim()
  $dirty = @(& git status --porcelain).Count
  if ($dirty -gt 0) { $commit = "$commit+$dirty" }
  $builtAt = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
  Write-Host "   build $Build · commit $commit · $builtAt"

  # --- 3. Compilação -------------------------------------------------------------------------
  Write-Step "Compilando o Atlas Test (pode levar alguns minutos)"
  $env:ATLAS_BUILD_NUMBER = "$Build"
  $env:ATLAS_BUILD_COMMIT = $commit
  $env:ATLAS_BUILD_TIME = $builtAt
  $env:ATLAS_TEST_UPDATER_PUBKEY = $TestPub
  $env:ATLAS_REPO_DIR = $Repo
  $env:CARGO_TARGET_DIR = $TargetDir
  $env:TAURI_SIGNING_PRIVATE_KEY = $KeyPath
  $env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = (Get-Content -Raw $PassPath).Trim()

  # Ferramentas nativas escrevem progresso no stderr; isso não é erro no PowerShell 5.1.
  $ErrorActionPreference = "Continue"
  # O plugin de atualização do GitHub fica sem endpoints no Test; mesmo assim ele passa a confiar só
  # na chave de TESTE (nunca aceitaria um pacote assinado com a chave de produção).
  if (-not (Test-Path $TargetDir)) { New-Item -ItemType Directory -Path $TargetDir | Out-Null }
  $pubOverlay = Join-Path $TargetDir "updater-pubkey.test.json"
  $overlayJson = @{ plugins = @{ updater = @{ pubkey = $TestPub } } } | ConvertTo-Json -Depth 5
  [System.IO.File]::WriteAllText($pubOverlay, $overlayJson, $Utf8NoBom)
  & npx tauri build --config $TestConf --config $pubOverlay --features devcenter --bundles nsis
  $code = $LASTEXITCODE
  $ErrorActionPreference = "Stop"
  if ($code -ne 0) { Fail "A compilação falhou (código $code). Nada foi publicado na pasta de builds." }

  $nsisDir = Join-Path $TargetDir "release\bundle\nsis"
  $setup = Get-ChildItem -Path $nsisDir -Filter "*-setup.exe" | Where-Object { $_.Name -like "Atlas Test_*" } |
    Sort-Object LastWriteTime -Descending | Select-Object -First 1
  if (-not $setup) { Fail "Instalador do Atlas Test não encontrado em $nsisDir." }
  $sigFile = "$($setup.FullName).sig"
  if (-not (Test-Path $sigFile)) { Fail "Assinatura $sigFile não foi gerada (createUpdaterArtifacts)." }
  $version = ($setup.Name -replace '^Atlas Test_', '' -replace '_x64-setup\.exe$', '')

  # --- 4. Publicação local -------------------------------------------------------------------
  # Ordem pensada para falhas: o latest.json anterior continua válido até a troca atômica do
  # passo final; a build anterior é COPIADA para o histórico e só sai da raiz depois da troca.
  Write-Step "Publicando na pasta local de builds"
  $prevInstaller = $null
  if ($prev -and $prev.installer) {
    $prevDir = Join-Path $histRoot ("b{0}" -f [int]$prev.build)
    New-Item -ItemType Directory -Force -Path $prevDir | Out-Null
    $prevInstaller = Join-Path $BuildsDir $prev.installer
    if (Test-Path $prevInstaller) { Copy-Item -Force $prevInstaller (Join-Path $prevDir $prev.installer) }
    if (Test-Path "$prevInstaller.sig") { Copy-Item -Force "$prevInstaller.sig" (Join-Path $prevDir "$($prev.installer).sig") }
    Copy-Item -Force $latestPath (Join-Path $prevDir "manifest.json")
    Write-Host "   build anterior ($($prev.build)) copiada para history\b$($prev.build)"
  }

  $installerName = "atlas-test_b{0}_{1}_x64-setup.exe" -f $Build, $version
  $dest = Join-Path $BuildsDir $installerName
  Copy-Item -Force $setup.FullName $dest
  Copy-Item -Force $sigFile "$dest.sig"
  $sha = (Get-FileHash -Algorithm SHA256 $dest).Hash.ToLowerInvariant()
  $size = (Get-Item $dest).Length

  $manifest = [ordered]@{
    schema     = 1
    channel    = "test"
    identifier = $Identifier
    version    = $version
    build      = $Build
    commit     = $commit
    builtAt    = $builtAt
    target     = "windows"
    arch       = "x86_64"
    installer  = $installerName
    sha256     = $sha
    size       = $size
    signature  = (Get-Content -Raw $sigFile).Trim()
    notes      = $Notes
  }
  Write-JsonAtomic $latestPath $manifest
  [System.IO.File]::WriteAllText($counterPath, "$Build", $Utf8NoBom)
  if ($prevInstaller -and $prevInstaller -ne $dest) {
    Remove-Item -Force -ErrorAction SilentlyContinue $prevInstaller, "$prevInstaller.sig"
  }

  Write-Host ""
  Write-Host "Atlas Test build $Build pronta." -ForegroundColor Green
  Write-Host "  Instalador: $dest"
  Write-Host "  Manifesto:  $latestPath"
  Write-Host "  SHA-256:    $sha"
  Write-Host "Instale manualmente (primeira vez) ou use Configurações > Atualização local no Atlas Test."
} finally {
  Pop-Location
}
