# Run the signed GPS comparison, or the timed mixed soak, in isolated PostGIS.
param([ValidateRange(1,10)][int]$Rounds = 2, [ValidateRange(0,14400)][int]$SoakSeconds = 0,
  [ValidatePattern('^(1|10|25|50|100)(,(1|10|25|50|100))*$')][string]$Targets = '1,10,25,50,100',
  [switch]$Resilience, [switch]$Tuned, [switch]$R1, [switch]$Mixed, [switch]$R4Regressions, [switch]$R5Regressions, [switch]$W7AR1Regressions,
  [ValidateSet('all','smoke','nominal','growth-stress','reconnection','remaining','recheck','continuous')][string]$CapacityPlan,
  [string]$CapacityCases,
  [ValidateSet('baseline','candidate','candidate-admission','candidate-smoke','candidate-soak','candidate-scale')][string]$CapacityRevision,
  [ValidateRange(10,5000)][int]$SlotMs = 50)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
if (($CapacityPlan -eq 'recheck') -ne [bool]$CapacityCases) {
  throw 'CapacityCases is required for recheck and applies only to that plan.'
}
if ($CapacityRevision -and -not $CapacityPlan) { throw 'CapacityRevision requires CapacityPlan.' }
$regressionRuns = @($R4Regressions,$R5Regressions,$W7AR1Regressions).Where({ $_ }).Count
if ($regressionRuns -gt 1 -or ($regressionRuns -and ($CapacityPlan -or $Resilience -or $SoakSeconds))) { throw 'Select one regression run alone.' }
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$container = "geops-spec06-w6-load-$PID"
$db = "geops_verify_$(Get-Date -Format 'yyyyMMddHHmmss')"
$started = $false
$variables = @('DATABASE_URL','GEOPS_DATA_MODE','GEOPS_COMMERCIAL_AUTO_EVALUATION','GEOPS_W6_PAIR_ROUNDS','GEOPS_W6_SOAK_SECONDS','GEOPS_W6_TARGETS','GEOPS_W6_TUNED','GEOPS_W6_R1','GEOPS_W6_R1_MIXED','GEOPS_W6_R1_SLOT_MS','GEOPS_W6_R2','GEOPS_W6_R2_PLAN','GEOPS_W6_R2_CASES','GEOPS_W6_R2_CONTAINER','GEOPS_W6_R2_ROLE','GEOPS_W6_R3_REVISION')
$previous = @{}
foreach ($name in $variables) { $previous[$name] = [Environment]::GetEnvironmentVariable($name,'Process') }
function Wait-Postgis {
  for ($i=0; $i -lt 600; $i++) {
    $PSNativeCommandUseErrorActionPreference = $false
    docker exec $container pg_isready -h 127.0.0.1 -U postgres *> $null
    if ($LASTEXITCODE -eq 0) { return }
    Start-Sleep -Milliseconds 500
  }
  $PSNativeCommandUseErrorActionPreference = $false
  docker logs --tail 24 $container
  throw 'PostGIS startup timed out.'
}
Push-Location -LiteralPath $root
try {
  docker image inspect 'postgis/postgis:18-3.6' | Out-Null
  $lifecycle = @()
  if (-not $Resilience) { $lifecycle += '--rm' }
  $postgresTelemetry = @()
  if ($env:GEOPS_W6_R4_RUN -or $env:GEOPS_W6_R5_RUN -or $env:GEOPS_W7_A_R1_RUN) {
    $postgresTelemetry = @('-c','track_io_timing=on','-c','track_wal_io_timing=on')
  }
  docker run @lifecycle --name $container --cpus 1 --memory 1g -e POSTGRES_PASSWORD=synthetic-only -e PGCTLTIMEOUT=300 -p '127.0.0.1::5432' -d 'postgis/postgis:18-3.6' @postgresTelemetry | Out-Null
  $started = $true
  $port = $null
  for ($i=0; $i -lt 20; $i++) {
    $PSNativeCommandUseErrorActionPreference = $false
    $address = (docker port $container '5432/tcp' 2>$null | Out-String).Trim()
    $PSNativeCommandUseErrorActionPreference = $true
    if ($address -match '^127\.0\.0\.1:([0-9]+)$') { $port = $Matches[1]; break }
    Start-Sleep -Milliseconds 500
  }
  if (-not $port) { throw 'PostGIS loopback port missing.' }
  Wait-Postgis
  docker exec $container createdb -U postgres $db
  $env:DATABASE_URL = "postgres://postgres:synthetic-only@127.0.0.1:${port}/$db"
  $env:GEOPS_DATA_MODE = 'synthetic'
  $env:GEOPS_COMMERCIAL_AUTO_EVALUATION = 'lab'
  $env:GEOPS_W6_PAIR_ROUNDS = "$Rounds"
  $env:GEOPS_W6_SOAK_SECONDS = "$SoakSeconds"
  $env:GEOPS_W6_TARGETS = $Targets
  $env:GEOPS_W6_TUNED = if ($Tuned) { '1' } else { '0' }
  $env:GEOPS_W6_R1 = if ($R1) { '1' } else { '0' }
  $env:GEOPS_W6_R1_MIXED = if ($Mixed) { '1' } else { '0' }
  $env:GEOPS_W6_R1_SLOT_MS = "$SlotMs"
  $env:GEOPS_W6_R2 = if ($CapacityPlan) { '1' } else { '0' }
  $env:GEOPS_W6_R2_PLAN = $CapacityPlan
  $env:GEOPS_W6_R2_CASES = $CapacityCases
  if ($CapacityRevision) { $env:GEOPS_W6_R3_REVISION = $CapacityRevision }
  else { Remove-Item Env:GEOPS_W6_R3_REVISION -ErrorAction SilentlyContinue }
  $env:GEOPS_W6_R2_CONTAINER = $container
  Remove-Item Env:GEOPS_W6_R2_ROLE -ErrorAction SilentlyContinue
  node --import tsx apps/api/test/client-catalog.integration.mjs
  node --import tsx apps/api/test/spec06-r2-extra-visits.integration.mjs
  if ($R5Regressions) {
    $outputFolder = 'output/spec06-w6-r5'
    New-Item -ItemType Directory -Force -Path $outputFolder | Out-Null
    $results = foreach ($test in 'gps-policy','gps-mixed','gps-operations','gps-events') {
      $PSNativeCommandUseErrorActionPreference = $false
      $output = & node --import tsx "apps/api/test/$test.integration.mjs" 2>&1
      $exit = $LASTEXITCODE
      $PSNativeCommandUseErrorActionPreference = $true
      $output | Out-Host
      @{ test=$test; exit=$exit; summary=@($output | Select-Object -Last 10 | ForEach-Object { "$_" }) }
    }
    ConvertTo-Json -InputObject @($results) -Depth 4 | Set-Content -LiteralPath "$outputFolder/postgis-regressions.json"
    if (@($results | Where-Object exit -NE 0).Count) { throw 'One or more W6-R5 PostGIS regressions failed.' }
  } elseif ($R4Regressions -or $W7AR1Regressions) {
    # The R2 commercial fixture grants permissions and creates routes. Use a second
    # disposable database for SPEC-03 suites that assert the state before those grants.
    $commercialUrl = $env:DATABASE_URL
    $spec03Db = "${db}30"
    docker exec $container createdb -U postgres $spec03Db
    $spec03Url = "postgres://postgres:synthetic-only@127.0.0.1:${port}/$spec03Db"
    $spec03Tests = @(
      'client-catalog.integration.mjs',
      'route-catalog.integration.mjs',
      'visit-schedule.integration.mjs',
      'visit-evaluation.integration.mjs',
      'agent-device-links.integration.mjs',
      'compliance-dashboard.integration.mjs'
    )
    $commercialTests = @(
      'spec06-w5-worker.integration.mjs',
      'gps-policy.integration.mjs',
      'gps-health.integration.mjs',
      'gps-mixed.integration.mjs',
      'gps-operations.integration.mjs'
    )
    $freshDatabaseTests = @(
      'mdm-managed-enrollment.integration.mjs',
      'device-diagnostics.integration.mjs'
    )
    $regressionEvidence = 'output/spec06-w6-r4/postgis-regressions.json'
    if ($W7AR1Regressions) {
      New-Item -ItemType Directory -Force -Path 'output/spec06-w7-a-r1' | Out-Null
      $regressionEvidence = 'output/spec06-w7-a-r1/postgis-regressions.json'
      $commercialTests = @($commercialTests | Where-Object { $_ -ne 'spec06-w5-worker.integration.mjs' })
      $commercialTests += @('gps-events.integration.mjs','gps-continuity.integration.mjs')
    }
    $results = @()
    $freshDatabaseNumber = 30
    foreach ($test in ($spec03Tests + $commercialTests + $freshDatabaseTests)) {
      if ($test -in $freshDatabaseTests) {
        $freshDatabaseNumber++
        $freshDb = "${db}$freshDatabaseNumber"
        docker exec $container createdb -U postgres $freshDb
        $env:DATABASE_URL = "postgres://postgres:synthetic-only@127.0.0.1:${port}/$freshDb"
      } else {
        $env:DATABASE_URL = if ($test -in $spec03Tests) { $spec03Url } else { $commercialUrl }
      }
      $PSNativeCommandUseErrorActionPreference = $false
      $output = & node --import tsx "apps/api/test/$test" 2>&1
      $exit = $LASTEXITCODE
      $PSNativeCommandUseErrorActionPreference = $true
      $output | Out-Host
      $results += @{ test=$test; exit=$exit; summary=@($output | Select-Object -Last 10 | ForEach-Object { "$_" }) }
      ConvertTo-Json -InputObject $results -Depth 4 | Set-Content -LiteralPath $regressionEvidence
    }
    if (@($results | Where-Object exit -NE 0).Count) { throw 'One or more W6-R4 PostGIS regressions failed.' }
  } elseif ($Resilience) {
    node --import tsx apps/api/test/spec06-w6-worker-crash.mjs controller
    docker restart $container | Out-Null
    Wait-Postgis
    $mapping = (docker port $container '5432/tcp' | Out-String).Trim()
    if ($mapping -notmatch '^127\.0\.0\.1:([0-9]+)$') { throw 'Restarted PostgreSQL port unavailable.' }
    $env:DATABASE_URL = "postgres://postgres:synthetic-only@127.0.0.1:$($Matches[1])/$db"
    node --import tsx apps/api/test/spec06-w6-worker-crash.mjs after_postgres_restart
  } else {
    node --import tsx apps/api/test/spec06-w6-gps-load.mjs
  }
} finally {
  foreach ($name in $variables) { [Environment]::SetEnvironmentVariable($name,$previous[$name],'Process') }
  if ($started) {
    if ($Resilience) { docker rm -f -v $container *> $null }
    else { docker stop $container *> $null }
  }
  Pop-Location
}
