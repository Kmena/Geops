# Disposable SPEC-06 R1 commercial regression. Never use an operational database.
param([switch]$WithPerformance, [switch]$WithR2, [switch]$WithW5, [switch]$OnlyR2, [switch]$OnlyR2Performance, [switch]$OnlyConcurrency, [switch]$OnlySpatial, [switch]$OnlyUpgrade, [switch]$OnlyMdm, [switch]$OnlyGps, [switch]$SkipConcurrency, [switch]$W6Regressions, [switch]$W6R1Regressions, [switch]$W6R3Regressions)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$container = "geops-spec06-r1-$PID"
$database = 'geops_verify_' + (Get-Date -Format 'yyyyMMddHHmmss')
$started = $false
$port = $null
Push-Location -LiteralPath $root
try {
  & docker image inspect 'postgis/postgis:18-3.6' *> $null
  if ($LASTEXITCODE -ne 0) { throw 'The PostGIS image is not cached.' }
  & docker run --rm --name $container --cpus 1 --memory 1g -e POSTGRES_PASSWORD=synthetic-only -e PGCTLTIMEOUT=300 -p '127.0.0.1::5432' -d 'postgis/postgis:18-3.6' | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Could not start disposable PostGIS.' }
  $started = $true
  $ready = $false
  for ($attempt = 0; $attempt -lt 600; $attempt++) {
    & docker exec $container pg_isready -h 127.0.0.1 -U postgres *> $null
    if ($LASTEXITCODE -eq 0) { $ready = $true; break }
    Start-Sleep -Milliseconds 500
  }
  if (-not $ready) {
    & docker logs --tail 80 $container
    throw 'Disposable PostGIS did not become ready.'
  }
  for ($attempt = 0; $attempt -lt 30; $attempt++) {
    $mapping = (& docker port $container '5432/tcp' 2>$null | Out-String).Trim()
    if ($LASTEXITCODE -eq 0 -and $mapping -match '^127\.0\.0\.1:([0-9]+)$') {
      $port = $Matches[1]
      break
    }
    Start-Sleep -Milliseconds 500
  }
  if (-not $port) { throw 'Disposable PostGIS loopback port is unavailable.' }
  & docker exec $container psql -U postgres -v ON_ERROR_STOP=1 -c "CREATE DATABASE $database" | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Could not create disposable verification database.' }
  $env:DATABASE_URL = "postgres://postgres:synthetic-only@127.0.0.1:$port/$database"
  $env:GEOPS_DATA_MODE = 'synthetic'
  if ($WithW5 -or $OnlyConcurrency) { $env:GEOPS_COMMERCIAL_AUTO_EVALUATION = 'lab' }
  if ($WithW5 -and $WithPerformance) { $env:GEOPS_W5_BENCH = '1' }
  if ($OnlyUpgrade) {
    & node --import tsx apps/api/test/spec06-r2-migration-upgrade.mjs
    if ($LASTEXITCODE -ne 0) { throw 'SPEC-06 R2 0042-to-0043 migration upgrade failed.' }
    return
  }
  if ($OnlyMdm) {
    & node --import tsx apps/api/test/mdm-inventory.integration.mjs
    if ($LASTEXITCODE -ne 0) { throw 'SPEC-06 R2 MDM inventory regression failed.' }
    return
  }
  $tests = @(
    'apps/api/test/client-catalog.integration.mjs',
    'apps/api/test/route-catalog.integration.mjs',
    'apps/api/test/visit-schedule.integration.mjs',
    'apps/api/test/visit-evaluation.integration.mjs',
    'apps/api/test/agent-device-links.integration.mjs',
    'apps/api/test/compliance-dashboard.integration.mjs'
  )
  if ($OnlyR2 -or $OnlyConcurrency -or $OnlyR2Performance -or $OnlySpatial -or $OnlyGps) { $tests = @('apps/api/test/client-catalog.integration.mjs') }
  foreach ($test in $tests) {
    & node --import tsx $test
    if ($LASTEXITCODE -ne 0) { throw "Integration failed: $test" }
  }
  Write-Output "SPEC-06 R1: $($tests.Count) PostGIS integration scripts passed in disposable $database."
  if ($OnlyGps) {
    foreach ($test in @('apps/api/test/gps-policy.integration.mjs', 'apps/api/test/gps-health.integration.mjs', 'apps/api/test/gps-operations.integration.mjs', 'apps/api/test/gps-events.integration.mjs')) {
      & node --import tsx $test
      if ($LASTEXITCODE -ne 0) { throw "GPS regression failed: $test" }
    }
    return
  }
  if ($WithR2 -or $OnlyR2 -or $WithW5 -or $OnlyConcurrency -or $OnlyR2Performance -or $OnlySpatial) {
    & node --import tsx apps/api/test/spec06-r2-extra-visits.integration.mjs
    if ($LASTEXITCODE -ne 0) { throw 'SPEC-06 R2 extra-visit integration failed.' }
    if ($OnlyR2Performance) {
      & node --import tsx apps/api/test/spec06-r2-performance.mjs
      if ($LASTEXITCODE -ne 0) { throw 'SPEC-06 R2 SQL benchmark failed.' }
      return
    }
    if ($OnlySpatial) {
      & node --import tsx apps/api/test/spec06-w5-spatial-plan.mjs
      if ($LASTEXITCODE -ne 0) { throw 'SPEC-06 W5 spatial EXPLAIN failed.' }
      return
    }
    if ($WithPerformance) {
      & node --import tsx apps/api/test/spec06-r2-performance.mjs
      if ($LASTEXITCODE -ne 0) { throw 'SPEC-06 R2 SQL benchmark failed.' }
    }
    if ($WithW5 -and -not $OnlyConcurrency) {
      & node --import tsx apps/api/test/spec06-w5-worker.integration.mjs
      if ($LASTEXITCODE -ne 0) { throw 'SPEC-06 W5 commercial worker integration failed.' }
    }
    if ($OnlyConcurrency) {
      & node --import tsx apps/api/test/spec06-w5-concurrency.mjs
      if ($LASTEXITCODE -ne 0) { throw 'SPEC-06 W5 concurrency benchmark failed.' }
      return
    }
  }
  if ($WithPerformance) {
    & node --import tsx apps/api/test/spec06-r1-performance.mjs
    if ($LASTEXITCODE -ne 0) { throw 'SPEC-06 R1 API/PostGIS performance benchmark failed.' }
    if ($WithW5 -and -not $SkipConcurrency) {
      & node --import tsx apps/api/test/spec06-w5-concurrency.mjs
      if ($LASTEXITCODE -ne 0) { throw 'SPEC-06 W5 concurrency benchmark failed.' }
    }
    & docker stats --no-stream --format 'R1 PostGIS container: CPU {{.CPUPerc}}, memory {{.MemUsage}}' $container
  }
  if ($W6Regressions -or $W6R1Regressions -or $W6R3Regressions) {
    $evidence = if ($W6R3Regressions) { 'output/spec06-w6-r3' } elseif ($W6R1Regressions) { 'output/spec06-w6-r1' } else { 'output/spec06-w6' }
    New-Item -ItemType Directory -Path $evidence -Force | Out-Null
    $regressions = @()
    $separateTests = @(
      'apps/api/test/mdm-inventory.integration.mjs',
      'apps/api/test/mdm-policy.integration.mjs',
      'apps/api/test/mdm-managed-enrollment.integration.mjs',
      'apps/api/test/device-diagnostics.integration.mjs',
      'apps/api/test/spec03-b32-upgrade.integration.mjs',
      'apps/api/test/spec03-maintenance-recovery.integration.mjs',
      'apps/api/test/spec06-r2-migration-upgrade.mjs'
    )
    $gps = @(
      'apps/api/test/gps-policy.integration.mjs',
      'apps/api/test/gps-health.integration.mjs',
      'apps/api/test/gps-operations.integration.mjs',
      'apps/api/test/gps-events.integration.mjs',
      'apps/api/test/gps-mixed.integration.mjs'
    )
    for ($i=0; $i -le $separateTests.Count; $i++) {
      $nextDatabase = "$database$i"
      & docker exec $container createdb -U postgres $nextDatabase
      if ($LASTEXITCODE -ne 0) { throw 'Could not create isolated W6 regression database.' }
      $env:DATABASE_URL = "postgres://postgres:synthetic-only@127.0.0.1:$port/$nextDatabase"
      if ($i -eq 0) {
        & node --import tsx apps/api/test/prepare-disposable-migrations.mjs
        if ($LASTEXITCODE -ne 0) { throw 'GPS test setup failed.' }
        $group = $gps
      } else { $group = @($separateTests[$i-1]) }
      foreach ($test in $group) {
        & node --import tsx $test
        $result = if ($LASTEXITCODE -eq 0) { 'PASS' } else { 'FAIL' }
        $regressions += @{test=$test; result=$result}
        ConvertTo-Json -InputObject $regressions | Set-Content -LiteralPath (Join-Path $evidence 'postgis-regressions.json')
      }
    }
    if ($regressions.result -contains 'FAIL') { throw 'One or more W6 regressions failed. See postgis-regressions.json.' }
  }
} finally {
  Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
  Remove-Item Env:GEOPS_DATA_MODE -ErrorAction SilentlyContinue
  Remove-Item Env:GEOPS_COMMERCIAL_AUTO_EVALUATION -ErrorAction SilentlyContinue
  Remove-Item Env:GEOPS_W5_BENCH -ErrorAction SilentlyContinue
  if ($started) { & docker stop $container *> $null }
  Pop-Location
}
