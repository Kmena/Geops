# Rehearse 0042 -> 0046 and legacy/v4 recovery on one disposable database.
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$out = Join-Path $root 'output/spec06-spec07-release'
$images = Get-Content -Raw -LiteralPath (Join-Path $out 'images.json') | ConvertFrom-Json
$tmp = [IO.Directory]::CreateTempSubdirectory('geops-spec07-release-recovery-').FullName
$tempRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd([IO.Path]::DirectorySeparatorChar)
$network = "geops-spec07rel-$PID"
$pg = "$network-db"
$name = 'geops_verify_' + (Get-Date -Format 'yyyyMMddHHmmss') + $PID
$target = "${name}_restore"
$copy = "${name}9"
$postgis = 'postgis/postgis@sha256:60f6ad1d21ea86a67d47780b9a0d1e1d200500f62b19293fa834d0dea80b8677'
$origin = 'http://127.0.0.1:3501'
$gatePath = '/geops-security/security-gate.json'
$keys = foreach ($namePart in 'ADMIN_SESSION','ADMIN_CSRF','INVITATION_HMAC','MDM_GRANT','GPS_QUARANTINE') {
  $key = [Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)).TrimEnd('=').Replace('+','-').Replace('/','_')
  '-e'; "GEOPS_${namePart}_KEY=$key"
}
$services = [System.Collections.Generic.List[string]]::new()
$report = [ordered]@{result='RUNNING'; revision=$images.candidate_revision; worker_enabled=$false; stages=[ordered]@{}}
$started = $false
$networkCreated = $false
$envNames = 'DATABASE_URL','GEOPS_DATA_MODE','GEOPS_COMMERCIAL_AUTO_EVALUATION','GEOPS_W6_R2','GEOPS_W7_A_R1_RUN','GEOPS_W7_A_R1_PHASE','GEOPS_W7_A_R1_API','GEOPS_W7_A_R1_GPS_STATE','GEOPS_W7_RELEASE_V4_PHASE'
$previous = @{}
foreach ($var in $envNames) { $previous[$var] = [Environment]::GetEnvironmentVariable($var,'Process') }

function Save-Report {
  $report | ConvertTo-Json -Depth 10 | Set-Content -LiteralPath (Join-Path $out 'recovery.json')
}
function Sql([string]$Db, [string]$Statement) {
  (docker exec $pg psql -U postgres -X -A -t -v ON_ERROR_STOP=1 -d $Db -c $Statement | Out-String).Trim()
}
function Address([string]$Container, [string]$Port) {
  $mapping = (docker port $Container "$Port/tcp" | Out-String).Trim()
  if ($mapping -notmatch '^127\.0\.0\.1:([0-9]+)$') { throw 'Lab port is not bound to loopback.' }
  return "127.0.0.1:$($Matches[1])"
}
function Internal-Url([string]$Db) { "postgres://postgres:synthetic-only@${pg}:5432/$Db" }
function Migrate($Image, [string]$Db, [switch]$SeedLedger) {
  $conn = Internal-Url $Db
  $probe = @'
import pg from 'pg';
import { resolveMigrationTarget } from './apps/api/dist/db/migration-target.js';
import { applyMigrations } from './apps/api/dist/db/migration-manager.js';
let pool;
try {
  const target = resolveMigrationTarget(process.env);
  const initial = process.env.LAB_SEED_LEDGER === 'true';
  pool = new pg.Pool({connectionString:target.url,connectionTimeoutMillis:10000,query_timeout:initial ? 60000 : 10000});
  const result = await pool.query("SELECT current_database() AS db, (SELECT count(*)::int FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid() AND backend_type <> 'autovacuum worker') AS other_connections");
  if (result.rows[0]?.db !== target.name || result.rows[0]?.other_connections !== 0) throw Error('Unexpected migration destination connections');
  const seeded = initial ? (await applyMigrations(pool)).length : null;
  if (initial && seeded !== 42) throw Error('Expected an empty lab database and exactly 42 seed migrations');
  console.log(JSON.stringify({destination_verified:true,other_connections:0,seeded}));
} catch (error) {
  console.error(JSON.stringify({migration_probe_failed:true,code:error.code??'CHECK_FAILED',message:error.message}));
  process.exitCode=1;
} finally {
  await pool?.end();
}
'@
  $dockerArgs = @('run','--rm','--pull=never','--network',$network,'-e',"DATABASE_URL=$conn",'-e','GEOPS_DATA_MODE=synthetic',`
    '-e',"GEOPS_MIGRATION_TARGET=$Db",'-e',"GEOPS_CONFIRM_MIGRATION_TARGET=$Db",'-e',"LAB_SEED_LEDGER=$($SeedLedger.IsPresent.ToString().ToLowerInvariant())",`
    '--entrypoint','node',$Image.id)
  $verification = docker @dockerArgs --input-type=module -e $probe | ConvertFrom-Json
  if ($SeedLedger) { return $verification }
  $report.target_connection_probe = $verification
  $PSNativeCommandUseErrorActionPreference = $false
  $lines = @(docker @dockerArgs apps/api/dist/db/migrate.js 2>&1 | ForEach-Object { "$_" })
  $report.target_cli_log = $lines
  if ($LASTEXITCODE -ne 0) { throw 'Candidate migration CLI rejected the disposable destination or migration.' }
  return $lines
}
function Gate($Image, [string]$Db, [string]$Action) {
  $code = @'
import pg from 'pg';
import { initializeFreshGate } from './apps/api/dist/db/restore-gate.js';
import { beginMaintenance, finishMaintenance, verifyMaintenance } from './apps/api/dist/db/maintenance-gate.js';
const p=new pg.Pool({connectionString:process.env.DATABASE_URL});
const {LAB_ACTION:action, LAB_PATH:path, LAB_DB:database, LAB_EPOCH:epoch}=process.env;
try {
  if(action==='init') await initializeFreshGate(p,path);
  else if(action==='begin') await beginMaintenance(p,path,database,epoch);
  else if(action==='finish') await finishMaintenance(p,path,database,epoch);
  else if(action==='verify' && await verifyMaintenance(p,path,database,epoch)) {}
  else throw Error('Maintenance gate check failed');
} finally { await p.end(); }
'@
  $conn = Internal-Url $Db
  docker run --rm --pull=never --network $network --mount "type=bind,src=$tmp,dst=/geops-security" `
    -e "DATABASE_URL=$conn" -e "LAB_PATH=$gatePath" -e "LAB_DB=$Db" -e "LAB_ACTION=$Action" -e "LAB_EPOCH=$script:epoch" `
    --entrypoint node $Image.id --input-type=module -e $code
}
function Ready([string]$Uri, [bool]$Expected = $true) {
  $status = if ($Expected) { 200 } else { 503 }
  for ($i=0; $i -lt 120; $i++) {
    try {
      if ((Invoke-WebRequest -Uri $Uri -SkipHttpErrorCheck -TimeoutSec 2).StatusCode -eq $status) { return }
    } catch { }
    Start-Sleep -Milliseconds 500
  }
  throw "Expected HTTP $status from the local health probe."
}
function Start-Pair([string]$Stage, $Api, $Web, [bool]$Expected = $true) {
  $apiName="$network-api-$Stage"
  $apiUrl=Internal-Url $target
  docker run --rm --pull=never -d --name $apiName --network $network --network-alias geops-api -p '127.0.0.1::3500' `
    --mount "type=bind,src=$tmp,dst=/geops-security,readonly" -e "DATABASE_URL=$apiUrl" -e GEOPS_DATA_MODE=synthetic `
    -e HOST=0.0.0.0 -e LOG_LEVEL=silent -e MDM_ENABLED=false -e GEOPS_INSECURE_LOCAL_COOKIE=1 `
    -e "GEOPS_ALLOWED_ORIGINS=$origin" -e "GEOPS_SECURITY_GATE_PATH=$gatePath" @keys $Api.id | Out-Null
  $services.Add($apiName)
  $script:api = 'http://' + (Address $apiName 3500)
  Ready "$script:api/health/ready" $Expected
  if (-not $Web) { return }
  $webName="$network-web-$Stage"
  docker run --rm --pull=never -d --name $webName --network $network -p '127.0.0.1::8080' $Web.id | Out-Null
  $services.Add($webName)
  $script:web = 'http://' + (Address $webName 8080)
  Ready "$script:web/health"
  Ready "$script:web/"
}
function Stop-Pair {
  for ($i=$services.Count-1; $i -ge 0; $i--) {
    docker stop -t 10 $services[$i] | Out-Null
    $services.RemoveAt($i)
  }
}
function Sign-In {
  $auth = Invoke-RestMethod -Uri "$script:api/v1/admin/auth/sessions" -Method Post -ContentType 'application/json' `
    -Headers @{Origin=$origin} -Body '{"email":"owner@example.invalid","password":"synthetic-password-12345678"}' -SessionVariable session
  return @{headers=@{Origin=$origin;'x-csrf-token'=$auth.csrf_token};session=$session}
}
function Smoke([bool]$CandidateMode) {
  $user = Sign-In
  $clients = Invoke-RestMethod -Uri "$script:web/v1/admin/clients?limit=25" -WebSession $user.session
  $routes = Invoke-RestMethod -Uri "$script:web/v1/admin/routes?limit=25" -WebSession $user.session
  if ($clients.items.Count -ne 1 -or $routes.items.Count -ne 1) { throw 'Catalog or route fixture missing.' }
  $result = @{api_ready=$true;web_ready=$true;clients=$clients.items.Count;routes=$routes.items.Count}
  if ($CandidateMode) {
    $map = Invoke-RestMethod -Uri "$script:web/v1/admin/catalog-map/sites?limit=25" -WebSession $user.session
    if ($map.items.Count -ne 1) { throw 'Candidate map fixture missing.' }
    $device = Sql $target 'SELECT device_id FROM position_event ORDER BY captured_at LIMIT 1'
    $firstDate = Sql $target "SELECT to_char(min(captured_at) AT TIME ZONE 'UTC','YYYY-MM-DD') FROM position_event"
    $from = "${firstDate}T00:00:00Z"
    $to = "${firstDate}T23:59:59Z"
    $preview = Invoke-RestMethod -Uri "$script:web/v1/admin/devices/$device/locations/preview?from=$from&to=$to" `
      -Headers @{'x-geops-access-reason'='Synthetic W7-A-R1 recovery validation'} -WebSession $user.session
    if ($preview.items.Count -lt 5) { throw 'Candidate preview did not read the preserved GPS fixture.' }
    $result.map_sites=$map.items.Count
    $result.gps_preview=$preview.items.Count
  }
  return $result
}
function Invoke-GpsPhase([string]$Stage) {
  $env:GEOPS_W7_A_R1_PHASE = $Stage
  $env:GEOPS_W7_A_R1_API = $script:api
  node --import tsx apps/api/test/spec06-w6-gps-load.mjs | ConvertFrom-Json
}
function Invoke-V4Phase([string]$Stage) {
  $env:GEOPS_W7_RELEASE_V4_PHASE = $Stage
  $env:GEOPS_W7_A_R1_API = $script:api
  node --import tsx apps/api/test/spec06-spec07-v4-recovery.mjs | ConvertFrom-Json
}
function Fingerprint([string]$Db) {
  Sql $Db @'
SELECT json_build_object(
  'ledger', (SELECT md5(string_agg(version||'|'||checksum, E'\n' ORDER BY version)) FROM geops_schema_migrations),
  'positions', (SELECT count(*)||':'||md5(string_agg(to_jsonb(t)::text,E'\n' ORDER BY event_id)) FROM position_event t),
  'receipts', (SELECT count(*)||':'||md5(string_agg(to_jsonb(t)::text,E'\n' ORDER BY batch_id)) FROM gps_mixed_batch_receipt t),
  'clients', (SELECT count(*) FROM client), 'routes',(SELECT count(*) FROM route_template));
'@
}

Push-Location -LiteralPath $root
try {
  foreach ($image in @($images.active_api,$images.active_web,$images.candidate_api,$images.candidate_web,$images.recovery_api,$images.recovery_v4_api,$images.recovery_v4_web)) {
    if ($image.id -notmatch '^sha256:[a-f0-9]{64}$') { throw 'A pinned local image is missing.' }
    docker image inspect $image.id | Out-Null
  }
  docker image inspect $postgis | Out-Null
  docker network create $network | Out-Null
  $networkCreated = $true
  docker run --rm --pull=never -d --name $pg --network $network -e POSTGRES_PASSWORD=synthetic-only -e PGCTLTIMEOUT=300 `
    -p '127.0.0.1::5432' $postgis | Out-Null
  $started = $true
  $ready = $false
  for ($i=0; $i -lt 240; $i++) {
    $PSNativeCommandUseErrorActionPreference = $false
    docker exec $pg pg_isready -h 127.0.0.1 -U postgres *> $null
    $ready = $LASTEXITCODE -eq 0
    $PSNativeCommandUseErrorActionPreference = $true
    if ($ready) { break }
    Start-Sleep -Milliseconds 500
  }
  if (-not $ready) { throw 'Lab PostGIS startup timed out.' }
  $address = Address $pg 5432
  $env:DATABASE_URL = "postgres://postgres:synthetic-only@$address/$target"
  $env:GEOPS_DATA_MODE = 'synthetic'
  $env:GEOPS_COMMERCIAL_AUTO_EVALUATION = 'lab'
  $env:GEOPS_W6_R2 = '1'
  $env:GEOPS_W7_A_R1_RUN = 'recovery-lab'
  $env:GEOPS_W7_A_R1_GPS_STATE = Join-Path $tmp 'synthetic-gps-state.json'
  docker exec $pg createdb -U postgres $target
  docker exec $pg createdb -U postgres $copy
  # Provision the empty fixture with the image's own packaged migration manager.
  # The actual supervised 0042-to-0044 change below still uses the normal CLI.
  $report.source_migration = Migrate $images.active_api $target -SeedLedger
  Save-Report
  Gate $images.active_api $target 'init'
  $script:epoch = (Get-Content -Raw -LiteralPath (Join-Path $tmp 'security-gate.json') | ConvertFrom-Json).epoch
  node --import tsx apps/api/test/spec06-w6-r1-image-seed.mjs
  Start-Pair 'active' $images.active_api $images.active_web
  $user = Sign-In
  $headers = $user.headers.Clone()
  $headers['idempotency-key'] = [guid]::NewGuid().ToString()
  Invoke-RestMethod -Uri "$script:api/v1/admin/clients" -Method Post -ContentType 'application/json' -Headers $headers -WebSession $user.session `
    -Body '{"code":"W7LAB","name":"Synthetic recovery client","address":"Synthetic address","site":{"code":"W7SITE","name":"Synthetic site","address":"Synthetic address","latitude":19,"longitude":-114.999}}' | Out-Null
  $headers['idempotency-key'] = [guid]::NewGuid().ToString()
  Invoke-RestMethod -Uri "$script:api/v1/admin/routes" -Method Post -ContentType 'application/json' -Headers $headers -WebSession $user.session `
    -Body '{"code":"W7ROUTE","name":"Synthetic recovery route"}' | Out-Null
  $report.stages.active = @{ gps=(Invoke-GpsPhase 'active'); service=(Smoke $false) }
  Save-Report
  Stop-Pair
  $fingerprint = Fingerprint $target
  $dump = '/tmp/geops-w7-a-r1.dump'
  $clock = [Diagnostics.Stopwatch]::StartNew()
  docker exec $pg pg_dump -U postgres -Fc --no-owner --no-acl -f $dump $target
  $backupSeconds = $clock.Elapsed.TotalSeconds
  $sha = (docker exec $pg sha256sum $dump).Split(' ')[0]
  if ($sha -notmatch '^[0-9a-f]{64}$') { throw 'Invalid lab backup checksum.' }
  $bytes = [long](docker exec $pg stat -c '%s' $dump)
  docker exec $pg pg_restore -l $dump | Out-Null
  $clock.Restart()
  docker exec $pg pg_restore -U postgres --exit-on-error --single-transaction --no-owner --no-acl -d $copy $dump
  if ((Fingerprint $copy) -ne $fingerprint -or (docker exec $pg sha256sum $dump).Split(' ')[0] -ne $sha) { throw 'The lab restore does not match the backup.' }
  $report.backup = @{schema=42;sha256=$sha;bytes=$bytes;backup_s=$backupSeconds;restore_s=$clock.Elapsed.TotalSeconds;fingerprint=($fingerprint | ConvertFrom-Json)}
  Save-Report

  # The production API accepts the restore-suffixed lab name, while the
  # maintenance helper accepts the numeric name. Rename the same database
  # only while API and Web are down. The database OID remains unchanged.
  Sql postgres "ALTER DATABASE $target RENAME TO $name" | Out-Null
  Gate $images.active_api $name 'begin'
  Gate $images.candidate_api $name 'verify'
  $report.target_migration = @(Migrate $images.candidate_api $name)
  if ($report.target_migration -notcontains 'GEOPS migrations applied: 4') { throw 'Expected exactly four migrations.' }
  Gate $images.candidate_api $name 'finish'
  Sql postgres "ALTER DATABASE $name RENAME TO $target" | Out-Null
  $report.gate_reopened = (Get-Content -Raw -LiteralPath (Join-Path $tmp 'security-gate.json') | ConvertFrom-Json).phase -eq 'open'
  if (-not $report.gate_reopened) { throw 'Maintenance gate did not reopen.' }
  Start-Pair 'candidate' $images.candidate_api $images.candidate_web
  $report.stages.candidate = @{ gps=(Invoke-GpsPhase 'candidate'); v4=(Invoke-V4Phase 'candidate'); service=(Smoke $true) }
  Save-Report

  Stop-Pair
  Start-Pair 'incompatible' $images.active_api $null $false
  $report.old_api_on_0046 = 503
  Stop-Pair
  $clock.Restart()
  Start-Pair 'bridge' $images.recovery_api $images.active_web
  $report.stages.bridge = @{ service=(Smoke $false); gps=(Invoke-GpsPhase 'bridge') }
  $report.recovery_rto_s = $clock.Elapsed.TotalSeconds
  $report.recovery_rpo_positions = $report.stages.candidate.gps.persisted.positions - $report.stages.bridge.gps.preserved.positions
  if ($report.recovery_rpo_positions -ne 0) { throw 'Recovery lost accepted positions.' }
  Stop-Pair
  Start-Pair 'recovery-v4' $images.recovery_v4_api $images.recovery_v4_web
  $report.stages.recovery_v4 = @{ service=(Smoke $false); v4=(Invoke-V4Phase 'recovery') }
  if ($report.stages.recovery_v4.v4.before.positions -ne $report.stages.candidate.v4.after.positions -or
      $report.stages.recovery_v4.v4.before.receipts -ne $report.stages.candidate.v4.after.receipts) { throw 'GPS v4 recovery lost accepted evidence.' }
  Stop-Pair
  Start-Pair 'reinstalled' $images.candidate_api $images.candidate_web
  $report.stages.reinstalled = @{ gps=(Invoke-GpsPhase 'reinstalled'); v4=(Invoke-V4Phase 'reinstalled'); service=(Smoke $true) }
  if (@($report.stages.Values | ForEach-Object { $_.gps.db.oid } | Select-Object -Unique).Count -ne 1) { throw 'Database changed during image replacement.' }
  if ((Sql $target 'SELECT (SELECT count(*) FROM commercial_extra_visit_job)+(SELECT count(*) FROM position_event WHERE commercial_scan_at IS NOT NULL)') -ne '0') {
    throw 'Commercial processing was detected in the worker-off rehearsal.'
  }
  $report.final_ledger_count = [int](Sql $target 'SELECT count(*) FROM geops_schema_migrations')
  if ($report.final_ledger_count -ne 46) { throw 'Expected exact 0046 ledger.' }
  $report.result = 'PASS_LAB'
  Save-Report
} catch {
  $report.result = 'FAIL'
  $report.failure = $_.Exception.Message
  Save-Report
  throw
} finally {
  try { Stop-Pair } finally {
    if ($started) { docker stop $pg | Out-Null }
    if ($networkCreated) { docker network rm $network | Out-Null }
    $resolved = (Resolve-Path -LiteralPath $tmp).Path
    if ((Split-Path -Parent $resolved) -eq $tempRoot -and (Split-Path -Leaf $resolved) -match '^geops-spec07-release-recovery-') {
      Remove-Item -LiteralPath $resolved -Recurse -Force
    }
    foreach ($var in $envNames) { [Environment]::SetEnvironmentVariable($var,$previous[$var],'Process') }
    Pop-Location
  }
}
