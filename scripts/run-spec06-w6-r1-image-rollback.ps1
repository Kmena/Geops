# Rehearse image replacement on one disposable PostgreSQL database. No registry is used for output.
param([string]$Candidate = 'HEAD',
  [string]$Baseline = '1fd3ff0608bdac06bfae2e64f769faf771e54f29',
  [switch]$ReuseImages, [switch]$ReusePriorImage, [switch]$OfflineRuntimeInstall, [switch]$W6R3Evidence,
  [switch]$W6R4Evidence, [switch]$W6R5Evidence)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
if (@($W6R3Evidence,$W6R4Evidence,$W6R5Evidence).Where({ $_ }).Count -gt 1) { throw 'Choose one rollback evidence directory.' }
$out = Join-Path $root $(if ($W6R5Evidence) { 'output/spec06-w6-r5/image' } elseif ($W6R4Evidence) { 'output/spec06-w6-r4/image' } elseif ($W6R3Evidence) { 'output/spec06-w6-r3/image' } else { 'output/spec06-w6-r1/image' })
$tmp = New-Item -ItemType Directory -Path (Join-Path ([IO.Path]::GetTempPath()) "geops-w6-r1-image-$PID")
$tag = "geops-spec06-w6-r1-image-$PID"
$pg = "$tag-db"
$api = $null
$worker = "$tag-worker"
$network = "$tag-net"
$database = 'geops_verify_' + (Get-Date -Format 'yyyyMMddHHmmss')
$target = "${database}_restore"
$origin = 'http://127.0.0.1:3501'
$base = $null
$apiStarted = $false
$dbStarted = $false
$workerStarted = $false
$networkStarted = $false
$envNames = @('DATABASE_URL','GEOPS_DATA_MODE','GEOPS_COMMERCIAL_AUTO_EVALUATION','GEOPS_W6_R1_IMAGE_LOOPBACK')
$previous = @{}
foreach ($name in $envNames) { $previous[$name] = [Environment]::GetEnvironmentVariable($name,'Process') }
function Build-ApiImage([string]$Name, [string]$Revision) {
  $imageTag = "geops-spec06-w6-r1-lab:$($Revision.Substring(0,12))"
  $metadata = Join-Path $out "$Name-build.json"
  if (-not ($ReuseImages -or ($ReusePriorImage -and $Name -eq 'prior'))) {
    $dir = New-Item -ItemType Directory -Path (Join-Path $tmp.FullName $Name)
    $archive = Join-Path $tmp.FullName "$Name.tar"
    git archive --format=tar -o $archive $Revision
    tar -xf $archive -C $dir.FullName
    $dockerfile = Join-Path $dir.FullName 'infrastructure/docker/api.Dockerfile'
    if ($OfflineRuntimeInstall) {
      $text = Get-Content -Raw -LiteralPath $dockerfile
      $revised = $text.Replace('RUN npm prune --omit=dev --ignore-scripts --no-audit --no-fund', 'RUN npm ci --offline --omit=dev --ignore-scripts --no-audit --no-fund')
      if ($revised -eq $text) { throw 'Expected locked dependency pruning step was not found.' }
      Set-Content -LiteralPath $dockerfile -Value $revised -NoNewline
    }
    docker buildx build --load --pull=false --metadata-file $metadata --tag $imageTag `
      --label "org.opencontainers.image.revision=$Revision" --build-arg 'GEOPS_API_VARIANT=spec06-w6-r1-lab' `
      --file $dockerfile $dir.FullName | Out-Host
  }
  $info = (docker image inspect $imageTag | ConvertFrom-Json)[0]
  $build = Get-Content -Raw -LiteralPath $metadata | ConvertFrom-Json
  if ($info.Config.Labels.'org.opencontainers.image.revision' -ne $Revision -or
      $info.Id -ne $build.'containerimage.config.digest') { throw 'Image revision or build digest mismatch.' }
  $probe = @'
import {loadMigrations} from "./apps/api/dist/db/migration-manager.js";
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
const {version} = JSON.parse(await readFile("./apps/api/package.json", "utf8"));
const ledger = (await loadMigrations()).map(({version, checksum}) => ({version, checksum}));
const contract = await readFile("./packages/api-contracts/dist/index.js");
console.log(JSON.stringify({version, node: process.version, ledger,
  contract_digest: createHash("sha256").update(contract).digest("hex")}));
'@
  $details = docker run --rm --network none --entrypoint node $info.Id --input-type=module -e $probe | ConvertFrom-Json
  return @{
    revision = $Revision
    image_id = $info.Id
    build_output_digest = $build.'containerimage.digest'
    registry_digests = @($info.RepoDigests)
    tag = $imageTag
    details = $details
  }
}
function Sql([string]$Db, [string]$Statement) {
  (docker exec $pg psql -X -U postgres -d $Db -At -v ON_ERROR_STOP=1 -c $Statement | Out-String).Trim()
}
function Migrate($Image) {
  $command = 'const {applyMigrations,checkReadiness}=await import("./apps/api/dist/db/migration-manager.js");const {default:pg}=await import("pg");const pool=new pg.Pool({connectionString:process.env.DATABASE_URL});try{const applied=await applyMigrations(pool);if(!(await checkReadiness(pool)))throw Error("Ledger mismatch");console.log(JSON.stringify({applied}));}finally{await pool.end();}'
  docker run --rm --network $network -e "DATABASE_URL=$internal" --entrypoint node $Image.image_id --input-type=module -e $command | ConvertFrom-Json
}
function Start-Api($Image, [string]$Stage) {
  $script:api = "$tag-api-$Stage"
  docker run --rm --name $api --network $network -p '127.0.0.1::3500' -d `
    --mount "type=bind,src=$($tmp.FullName),dst=/geops-security,readonly" `
    -e "DATABASE_URL=$internal" -e GEOPS_DATA_MODE=synthetic -e HOST=0.0.0.0 -e LOG_LEVEL=silent `
    -e 'GEOPS_SECURITY_GATE_PATH=/geops-security/security-gate.json' -e 'GEOPS_INSECURE_LOCAL_COOKIE=1' `
    -e "GEOPS_ALLOWED_ORIGINS=$origin" @imageKeys $Image.image_id | Out-Null
  $script:apiStarted = $true
  $bound = ''
  for ($attempt = 0; $attempt -lt 30; $attempt++) {
    $PSNativeCommandUseErrorActionPreference = $false
    $bound = (docker port $api 3500/tcp 2>$null | Out-String).Trim()
    $PSNativeCommandUseErrorActionPreference = $true
    if ($bound -match '^127\.0\.0\.1:\d+$') { break }
    Start-Sleep -Milliseconds 500
  }
  if ($bound -notmatch '^127\.0\.0\.1:\d+$') { throw 'Unexpected API binding.' }
  $script:base = "http://$bound"
  for ($attempt = 0; $attempt -lt 120; $attempt++) {
    try {
      if ((Invoke-RestMethod -Uri "$base/health/ready" -TimeoutSec 2).status -eq 'ok') { return }
    } catch { Start-Sleep -Milliseconds 500 }
  }
  docker logs --tail 10 $api
  throw 'Isolated API did not pass readiness.'
}
function Stop-Api {
  docker stop -t 30 $api | Out-Null
  $script:apiStarted = $false
  for ($attempt = 0; $attempt -lt 60; $attempt++) {
    $PSNativeCommandUseErrorActionPreference = $false
    docker inspect --type container $api *> $null
    if ($LASTEXITCODE -ne 0) { return }
    Start-Sleep -Milliseconds 500
  }
  throw 'The stopped API container was not automatically removed.'
}
function Sign-In {
  $login = Invoke-RestMethod -Uri "$base/v1/admin/auth/sessions" -Method Post -ContentType 'application/json' `
    -Headers @{ Origin = $origin } -Body '{"email":"owner@example.invalid","password":"synthetic-password-12345678"}' -SessionVariable session
  return @{ headers = @{ Origin = $origin; 'x-csrf-token' = $login.csrf_token }; session = $session }
}
function Smoke([int]$ExpectedCatalog) {
  $user = Sign-In
  $catalog = Invoke-RestMethod -Uri "$base/v1/admin/catalog-map/sites?limit=100" -WebSession $user.session
  if ($catalog.items.Count -ne $ExpectedCatalog) { throw 'Unexpected commercial catalog after image change.' }
  return @{ api_ready = $true; admin_login = $true; catalog_sites = $catalog.items.Count }
}
function Fingerprint {
  $tables = @('geops_schema_migrations','client','client_site','client_geofence_revision','agent_device_link',
    'position_event','gps_event_batch_receipt','commercial_workday_window','commercial_extra_visit_current','commercial_extra_visit_job')
  if ($W6R5Evidence) { $tables += 'gps_mixed_batch_receipt' }
  $result = @{ database_oid = Sql $target "SELECT oid FROM pg_database WHERE datname=current_database()" }
  foreach ($table in $tables) {
    $result[$table] = Sql $target "SELECT count(*) || ':' || md5(coalesce(string_agg(to_jsonb(t)::text,E'\n' ORDER BY to_jsonb(t)::text),'')) FROM $table t"
  }
  return $result
}

Push-Location -LiteralPath $root
try {
  New-Item -ItemType Directory -Force -Path $out | Out-Null
  $priorRev = (git rev-parse --verify "$Baseline^{commit}" | Out-String).Trim()
  $candidateRev = (git rev-parse --verify "$Candidate^{commit}").Trim()
  if ($candidateRev -eq $priorRev) { throw 'Two distinct source revisions required.' }
  $prior = Build-ApiImage 'prior' $priorRev
  $next = Build-ApiImage 'candidate' $candidateRev
  $report = [ordered]@{
    prior = $prior
    candidate = $next
    result = 'IMAGES_BUILT'
    configuration = @{ api = 'normal image CMD'; offline_runtime_install = [bool]$OfflineRuntimeInstall; postgres = 'postgis/postgis:18-3.6'; data = 'synthetic'; mdm = 'disabled'; worker_enabled = -not $W6R5Evidence }
  }
  if (-not $W6R5Evidence) { $report.configuration.worker_scan = 100; $report.configuration.worker_concurrency = 1 }
  $reportPath = Join-Path $out 'rollback.json'
  $report | ConvertTo-Json -Depth 12 | Set-Content -LiteralPath $reportPath
  $priorLedger = ConvertTo-Json -Compress -Depth 6 -InputObject $prior.details.ledger
  $nextLedger = ConvertTo-Json -Compress -Depth 6 -InputObject $next.details.ledger
  if ($priorLedger -ne $nextLedger -or $next.details.ledger.Count -ne 44 -or $next.details.ledger[-1].version -notmatch '^0044_') {
    throw 'Prior and candidate image ledger do not both match schema 0044.'
  }
  if ($prior.details.contract_digest -ne $next.details.contract_digest) { throw 'GPS/admin client contracts differ.' }
  docker network create $network | Out-Null
  $networkStarted = $true
  docker run --rm --name $pg --network $network -e POSTGRES_PASSWORD=synthetic-only -e PGCTLTIMEOUT=300 `
    -p '127.0.0.1::5432' -d 'postgis/postgis:18-3.6' | Out-Null
  $dbStarted = $true
  for ($attempt = 0; $attempt -lt 600; $attempt++) {
    $PSNativeCommandUseErrorActionPreference = $false
    docker exec $pg pg_isready -h 127.0.0.1 -U postgres *> $null
    $dbReady = $LASTEXITCODE -eq 0
    $PSNativeCommandUseErrorActionPreference = $true
    if ($dbReady) { break }
    Start-Sleep -Milliseconds 500
  }
  if (-not $dbReady) { throw 'Isolated PostgreSQL readiness timed out.' }
  $internal = "postgres://postgres:synthetic-only@${pg}:5432/$target"
  $dbPort = (docker port $pg 5432/tcp | Out-String).Trim()
  if ($dbPort -notmatch '^127\.0\.0\.1:\d+$') { throw 'Unexpected database binding.' }
  $env:DATABASE_URL = "postgres://postgres:synthetic-only@$dbPort/$target"
  $env:GEOPS_DATA_MODE = 'synthetic'
  $env:GEOPS_COMMERCIAL_AUTO_EVALUATION = 'lab'
  $imageKeys = foreach ($name in @('ADMIN_SESSION','ADMIN_CSRF','INVITATION_HMAC','MDM_GRANT','GPS_QUARANTINE')) {
    $key = [Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)).TrimEnd('=').Replace('+','-').Replace('/','_')
    '-e'; "GEOPS_${name}_KEY=$key"
  }
  docker exec $pg createdb -U postgres $target
  $report.prior_migrations = (Migrate $prior).applied
  if ($report.prior_migrations.Count -ne 44) { throw 'Prior image did not initialize all 0044 migrations.' }
  $epoch = [Guid]::NewGuid().ToString()
  Sql $target "INSERT INTO security_epoch(singleton,epoch) VALUES(true,'$epoch')" | Out-Null
  @{ version = 1; phase = 'open'; epoch = $epoch } | ConvertTo-Json -Compress | Set-Content -LiteralPath (Join-Path $tmp.FullName 'security-gate.json')
  node --import tsx apps/api/test/spec06-w6-r1-image-seed.mjs
  Start-Api $prior 'prior'
  $user = Sign-In
  $user.headers['idempotency-key'] = [Guid]::NewGuid().ToString()
  $body = '{"code":"W6R1LAB","name":"Cliente sintético de rollback","address":"Laboratorio aislado","site":{"code":"LAB","name":"Sede sintética","address":"Laboratorio aislado","latitude":15.2,"longitude":-90.1}}'
  $client = Invoke-RestMethod -Uri "$base/v1/admin/clients" -Method Post -ContentType 'application/json' -Headers $user.headers -WebSession $user.session -Body $body
  $headers = $user.headers.Clone()
  $headers['idempotency-key'] = [Guid]::NewGuid().ToString()
  $headers['if-match'] = '"0"'
  $zone = '{"latitude":15.2,"longitude":-90.1,"radius_m":200,"min_dwell_s":600,"state":"ACTIVE","reason":"Geocerca sintética de rollback"}'
  Invoke-RestMethod -Uri "$base/v1/admin/clients/$($client.id)/sites/$($client.site_id)/geofences" -Method Post `
    -ContentType 'application/json' -Headers $headers -WebSession $user.session -Body $zone | Out-Null
  $report.prior_smoke = Smoke 1
  docker exec $pg pg_dump -U postgres -Fc -f /tmp/spec06-w6-r1.dump $target
  $report.backup = (docker exec $pg sha256sum /tmp/spec06-w6-r1.dump | Out-String).Trim()
  $report.backup_catalog_entries = @(docker exec $pg pg_restore -l /tmp/spec06-w6-r1.dump).Count
  Write-Output 'Prior image ready on 0044, commercial fixture created, logical backup recorded.'

  Stop-Api
  $report.candidate_migrations = @((Migrate $next).applied)
  if ($report.candidate_migrations.Count -ne 0) { throw 'Unexpected schema change in candidate image.' }
  Start-Api $next 'candidate'
  $report.candidate_smoke = Smoke 1
  $env:GEOPS_W6_R1_IMAGE_LOOPBACK = $base
  $report.candidate_activity = node --import tsx apps/api/test/spec06-w6-gps-load.mjs | ConvertFrom-Json
  Remove-Item Env:GEOPS_W6_R1_IMAGE_LOOPBACK
  Write-Output 'Candidate image ready and signed GPS activity persisted.'
  Stop-Api

  if (-not $W6R5Evidence) {
    # The production entry point requires the restore suffix. The lab worker gate requires the
    # numeric test name. Rename the same disposable database while both processes are quiescent.
    Sql postgres "ALTER DATABASE $target RENAME TO $database" | Out-Null
    docker run --name $worker --network "container:$pg" -d -e GEOPS_DATA_MODE=synthetic `
      -e GEOPS_COMMERCIAL_AUTO_EVALUATION=lab -e GEOPS_COMMERCIAL_DEBOUNCE_S=1 `
      -e "DATABASE_URL=postgres://postgres:synthetic-only@127.0.0.1:5432/$database" `
      --entrypoint node $next.image_id apps/api/dist/commercial-extra-worker-main.js | Out-Null
    $workerStarted = $true
    for ($attempt = 0; $attempt -lt 30; $attempt++) {
      $ticks = @(docker logs $worker) | Where-Object { $_ -match '^GEOPS commercial lab worker \{' }
      if ($ticks -match '"processed":[1-9]') { break }
      Start-Sleep -Seconds 2
    }
    if (-not ($ticks -match '"processed":[1-9]')) { throw 'Candidate worker did not evaluate the GPS evidence.' }
    docker stop -t 30 $worker | Out-Null
    $workerState = (docker inspect $worker | ConvertFrom-Json)[0].State
    if ($workerState.ExitCode -ne 0 -or (Sql $database "SELECT count(*) FROM commercial_extra_visit_job WHERE state='RUNNING'") -ne '0') { throw 'Worker did not drain safely.' }
    $report.worker_ticks = @($ticks | ForEach-Object { $_.Substring('GEOPS commercial lab worker '.Length) | ConvertFrom-Json })
    Sql postgres "ALTER DATABASE $database RENAME TO $target" | Out-Null
    Write-Output 'Candidate worker evaluated committed positions and drained safely.'
  } elseif ((Sql $target 'SELECT count(*) FROM position_event WHERE commercial_scan_at IS NOT NULL') -ne '0') {
    throw 'The worker-off rehearsal found commercially scanned positions.'
  }
  $before = Fingerprint
  $rollback = [Diagnostics.Stopwatch]::StartNew()
  Start-Api $prior 'rollback'
  $report.rollback_smoke = Smoke 1
  $user = Sign-In
  $positionCheck = Sql $target "SELECT p.device_id || '|' || p.event_id FROM position_event p JOIN geops_device d ON d.id=p.device_id WHERE d.display_label='W6 synthetic 0' ORDER BY p.captured_at DESC LIMIT 1"
  $deviceId, $eventId = $positionCheck.Split('|')
  $location = Invoke-RestMethod -Uri "$base/v1/admin/devices/$deviceId/locations/latest" -WebSession $user.session
  if (($location | ConvertTo-Json -Depth 8) -notmatch [regex]::Escape($eventId)) { throw 'Prior image did not read the latest persisted GPS event.' }
  $report.rollback_smoke.gps_event_read = $true
  $utcFormat = "yyyy-MM-dd'T'HH:mm:ss.fff'Z'"
  $from = [Uri]::EscapeDataString([DateTime]::UtcNow.AddHours(-5).ToString($utcFormat))
  $to = [Uri]::EscapeDataString([DateTime]::UtcNow.ToString($utcFormat))
  $visits = Invoke-RestMethod -Uri "$base/v1/admin/commercial-extra-visits?device_id=$deviceId&from=$from&to=$to" -WebSession $user.session
  if ($W6R5Evidence) {
    if (-not $visits.PSObject.Properties['items'] -or @($visits.items).Count -ne 0) { throw 'Unexpected evaluations in the worker-off rehearsal.' }
    $report.rollback_smoke.commercial_read_worker_off = $true
  } else {
    if (-not ($visits.items | Where-Object { $_.status -eq 'COMPLETED' -and $_.credited_s -ge 600 })) { throw 'Prior image did not read the worker evaluation on 0044.' }
    $report.rollback_smoke.commercial_evaluation_read = $true
  }
  $report.rollback_rto_s = $rollback.Elapsed.TotalSeconds
  $after = Fingerprint
  foreach ($key in $before.Keys) { if ($after[$key] -ne $before[$key]) { throw "Image rollback altered $key." } }
  $report.rollback_rpo_positions = 0
  $report.integrity = $after
  Write-Output 'Prior image recovered both GPS and commercial data from the candidate without data loss.'
  Stop-Api
  Start-Api $next 'restored'
  $report.restored_candidate_smoke = Smoke 1
  $restored = Fingerprint
  foreach ($key in $after.Keys) { if ($restored[$key] -ne $after[$key]) { throw "Candidate restoration altered $key." } }
  $report.result = 'PASS_LAB'
  $report | ConvertTo-Json -Depth 12 | Set-Content -LiteralPath $reportPath
  Write-Output 'W6-R1 prior/candidate/prior/candidate image rehearsal completed.'
} catch {
  if ($report) {
    $report.failure = $_.Exception.Message
    $report.result = 'PARTIAL'
    $report | ConvertTo-Json -Depth 12 | Set-Content -LiteralPath $reportPath
  }
  throw
} finally {
  if ($apiStarted) {
    try { Stop-Api } catch { Write-Warning $_.Exception.Message }
  }
  if ($workerStarted) { docker rm -f $worker | Out-Null }
  if ($dbStarted) { docker stop $pg | Out-Null }
  if ($networkStarted) { docker network rm $network | Out-Null }
  foreach ($name in $envNames) { [Environment]::SetEnvironmentVariable($name,$previous[$name],'Process') }
  $tempBase = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd([IO.Path]::DirectorySeparatorChar)
  $actual = (Resolve-Path -LiteralPath $tmp.FullName).Path
  if ($actual -eq (Join-Path $tempBase "geops-w6-r1-image-$PID")) { Remove-Item -LiteralPath $actual -Recurse -Force }
  Pop-Location
}
