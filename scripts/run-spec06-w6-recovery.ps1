# Exercises forward recovery and logical backups in a disposable container.
param([ValidateSet(42,43,44)][int[]]$Versions = @(42,43,44))
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$container = "geops-spec06-w6-restore-$PID"
$stamp = Get-Date -Format 'yyyyMMddHHmmss'
$started = $false
$tmp = [System.IO.Path]::GetTempFileName()
$previousUrl = $env:DATABASE_URL
$previousMode = $env:GEOPS_DATA_MODE
$previousWorker = $env:GEOPS_COMMERCIAL_AUTO_EVALUATION
Push-Location -LiteralPath $root
try {
  docker image inspect 'postgis/postgis:18-3.6' | Out-Null
  docker run --rm --name $container --cpus 1 --memory 1g -e POSTGRES_PASSWORD=synthetic-only -p '127.0.0.1::5432' -d 'postgis/postgis:18-3.6' | Out-Null
  $started = $true
  $mapping = (docker port $container '5432/tcp' | Out-String).Trim()
  if ($mapping -notmatch '^127\.0\.0\.1:([0-9]+)$') { throw 'PostGIS loopback port unavailable.' }
  $port = $Matches[1]
  $ready = $false
  for ($i=0; $i -lt 240; $i++) {
    $PSNativeCommandUseErrorActionPreference = $false
    docker exec $container pg_isready -h 127.0.0.1 -U postgres *> $null
    $PSNativeCommandUseErrorActionPreference = $true
    if ($LASTEXITCODE -eq 0) { $ready = $true; break }
    Start-Sleep -Milliseconds 500
  }
  if (-not $ready) { throw 'PostGIS startup timed out.' }
  $env:GEOPS_DATA_MODE = 'synthetic'
  $env:GEOPS_COMMERCIAL_AUTO_EVALUATION = 'lab'
  $backupEvidence = 'output/spec06-w6/backup-restore.json'
  $results = @()
  if ($Versions.Count -lt 3 -and (Test-Path -LiteralPath $backupEvidence)) {
    $results = @(Get-Content -Raw -LiteralPath $backupEvidence | ConvertFrom-Json | Where-Object schema -NotIn $Versions)
  }
  foreach ($version in $Versions) {
    $src = "geops_verify_${stamp}${version}1"
    $dst = "geops_verify_${stamp}${version}2"
    docker exec $container createdb -U postgres $src
    docker exec $container createdb -U postgres $dst
    $env:DATABASE_URL = "postgres://postgres:synthetic-only@127.0.0.1:${port}/$src"
    if ($version -eq 44) {
      node --import tsx apps/api/test/client-catalog.integration.mjs
      node --import tsx apps/api/test/spec06-r2-extra-visits.integration.mjs
    }
    node --import tsx apps/api/test/spec06-w6-recovery.mjs seed $version $tmp
    $dump = "/tmp/w6-$version.dump"
    $timer = [System.Diagnostics.Stopwatch]::StartNew()
    docker exec $container pg_dump -U postgres -Fc --no-owner --no-acl -f $dump $src
    $backupMs = $timer.ElapsedMilliseconds
    $shaBefore = (docker exec $container sha256sum $dump).Split(' ')[0]
    if ($shaBefore -notmatch '^[a-f0-9]{64}$') { throw 'Invalid backup digest.' }
    $bytes = [long](docker exec $container stat -c '%s' $dump)
    docker exec $container pg_restore -l $dump | Out-Null
    $timer.Restart()
    docker exec $container pg_restore -U postgres --exit-on-error --single-transaction --no-owner --no-acl -d $dst $dump
    $restoreMs = $timer.ElapsedMilliseconds
    $shaAfter = (docker exec $container sha256sum $dump).Split(' ')[0]
    if ($shaAfter -ne $shaBefore) { throw 'Backup digest changed during restore.' }
    $env:DATABASE_URL = "postgres://postgres:synthetic-only@127.0.0.1:${port}/$dst"
    node --import tsx apps/api/test/spec06-w6-recovery.mjs recover $version $tmp
    $results += @{ schema=$version; dump_sha256=$shaBefore; bytes=$bytes; backup_ms=$backupMs; restore_ms=$restoreMs }
    ConvertTo-Json -InputObject @($results | Sort-Object schema) | Set-Content -LiteralPath $backupEvidence
  }
} finally {
  $env:DATABASE_URL = $previousUrl
  $env:GEOPS_DATA_MODE = $previousMode
  $env:GEOPS_COMMERCIAL_AUTO_EVALUATION = $previousWorker
  if ($started) { docker stop $container *> $null }
  Remove-Item -LiteralPath $tmp -Force
  Pop-Location
}
