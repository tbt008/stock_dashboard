$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$webDir = Join-Path $root 'apps\dsa-web'
$distDir = Join-Path $root 'dist\releases'
$timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$packageBase = "daily-stock-analysis-linux-$timestamp"
$stageDir = Join-Path $distDir $packageBase
$archivePath = Join-Path $distDir "$packageBase.tar.gz"
$shaPath = Join-Path $distDir "$packageBase.sha256"

Write-Host "Preparing Linux release package: $packageBase"

if (!(Test-Path $distDir)) {
  New-Item -ItemType Directory -Path $distDir | Out-Null
}

Write-Host 'Building React UI (static assets)...'
Push-Location $webDir
if (!(Test-Path 'node_modules')) {
  npm ci
} else {
  npm install
}
npm run build
Pop-Location

if (Test-Path $archivePath) {
  Remove-Item -Force $archivePath
}
if (Test-Path $shaPath) {
  Remove-Item -Force $shaPath
}
if (Test-Path $stageDir) {
  Remove-Item -Recurse -Force $stageDir
}
New-Item -ItemType Directory -Path $stageDir | Out-Null

$rootExcludes = @(
  '.git',
  '.venv',
  'venv',
  'ENV',
  'env',
  'data',
  'logs',
  'reports',
  'local',
  'dist',
  '.env'
)

Write-Host "Staging release contents: $stageDir"
Get-ChildItem -LiteralPath $root -Force | Where-Object { $rootExcludes -notcontains $_.Name } | ForEach-Object {
  Copy-Item -LiteralPath $_.FullName -Destination $stageDir -Recurse -Force
}

$nestedRemovals = @(
  (Join-Path $stageDir 'hermes-agent-main\.venv'),
  (Join-Path $stageDir 'apps\dsa-web\node_modules'),
  (Join-Path $stageDir 'apps\dsa-web\.vite')
)

foreach ($target in $nestedRemovals) {
  if (Test-Path $target) {
    Remove-Item -Recurse -Force $target
  }
}

Get-ChildItem -Path $stageDir -Recurse -Force -Include '__pycache__', '.pytest_cache', '.mypy_cache', '.ruff_cache' -Directory -ErrorAction SilentlyContinue | ForEach-Object {
  Remove-Item -Recurse -Force $_.FullName
}

Get-ChildItem -Path $stageDir -Recurse -Force -Include '*.pyc', '*.pyo', '*.db', '*.sqlite', '*.sqlite3' -File -ErrorAction SilentlyContinue | ForEach-Object {
  Remove-Item -Force $_.FullName
}

Write-Host "Creating archive: $archivePath"
& tar -czf $archivePath -C $stageDir .
if ($LASTEXITCODE -ne 0) {
  throw "tar failed with exit code $LASTEXITCODE."
}

Remove-Item -Recurse -Force $stageDir

$hash = (Get-FileHash -Algorithm SHA256 $archivePath).Hash.ToLowerInvariant()
"$hash  $(Split-Path -Leaf $archivePath)" | Set-Content -Path $shaPath -Encoding utf8

Write-Host 'Linux release package created.'
Write-Host "Archive: $archivePath"
Write-Host "SHA256 : $shaPath"
