# SPEC-03 Waves 1-3 and 5 browser verification on synthetic PostGIS.
# Everything runs on loopback and uses a temporary, synthetic database inside a volume-free container.
param([switch]$OnlyR1, [switch]$OnlyR2, [switch]$WithW5, [switch]$WithW6, [switch]$WithW6R1,
  [switch]$W6R3Evidence, [switch]$W6R4Evidence, [switch]$W6R4Functional,
  [switch]$W6R4CoalesceAuth, [switch]$W6R5Evidence, [switch]$W6R5Settled, [switch]$W7AR1Evidence)
if ($W7AR1Evidence -and (-not $OnlyR2 -or -not $W6R4Functional -or $W6R5Evidence -or $WithW5 -or $WithW6)) { throw 'Choose the isolated W7-A-R1 functional suite.' }
$W6R4Evidence = $W6R4Evidence -or $W6R5Evidence -or $W7AR1Evidence
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$container = "geops-spec03-e2e-$PID"
$browser = "spec03-e2e-$PID"
$database = 'geops_verify_' + (Get-Date -Format 'yyyyMMddHHmmss')
$databaseUrl = $null
$cliDirectory = Join-Path ([System.IO.Path]::GetTempPath()) "geops-spec03-e2e-$PID"
$testFile = Join-Path $root 'apps/web/test/client-catalog.e2e.js'
$routeTestFile = Join-Path $root 'apps/web/test/route-catalog.e2e.js'
$scheduleTestFile = Join-Path $root 'apps/web/test/visit-schedule.e2e.js'
$complianceTestFile = Join-Path $root 'apps/web/test/compliance-dashboard.e2e.js'
$postB30TestFile = Join-Path $root 'apps/web/test/post-b30-adjustments.e2e.js'
$spec06R1TestFile = Join-Path $root 'apps/web/test/spec06-r1-map.e2e.js'
$spec06R2TestFile = Join-Path $root 'apps/web/test/spec06-r2-map.e2e.js'
$spec06W5TestFile = Join-Path $root 'apps/web/test/spec06-w5-map.e2e.js'
$spec06W6TestFile = Join-Path $root 'apps/web/test/spec06-w6-map.e2e.js'
$spec06W6R1TestFile = Join-Path $root 'apps/web/test/spec06-w6-r1-map.e2e.js'
$apiProcess = $null
$webProcess = $null
$containerStarted = $false
$browserStarted = $false
$cliLocationPushed = $false
$loadProcess = $null
$r4RelativeEvidence = if ($W7AR1Evidence -and $WithW6R1) { 'output/playwright/spec06-w7-a-r1/map' } elseif ($W7AR1Evidence) { 'output/playwright/spec06-w7-a-r1/commercial' } elseif ($W6R5Settled) { 'output/playwright/spec06-w6-r5/settled' } elseif ($W6R5Evidence) { 'output/playwright/spec06-w6-r5' } elseif ($W6R4Functional) { 'output/playwright/spec06-w6-r4/functional' } elseif ($W6R4CoalesceAuth) { 'output/playwright/spec06-w6-r4/coalesced-auth' } else { 'output/playwright/spec06-w6-r4' }
$r4Evidence = Join-Path $root $r4RelativeEvidence
$r4Environment = @{}
foreach ($name in @('GEOPS_W6_R4_RUN','GEOPS_W6_R5_RUN','GEOPS_W6_R5_VISUAL_SETTLED','GEOPS_W6_R4_VISUAL_DIR','GEOPS_W6_R4_COALESCE_AUTH','GEOPS_W6_R2','GEOPS_COMMERCIAL_AUTO_EVALUATION')) {
  $r4Environment[$name] = [Environment]::GetEnvironmentVariable($name,'Process')
}

function Assert-PortFree([int]$port) {
  $socket = [System.Net.Sockets.TcpClient]::new()
  try {
    $socket.Connect('127.0.0.1', $port)
    throw "Port $port is already in use; stop the conflicting local service first."
  } catch [System.Net.Sockets.SocketException] {
    return
  } finally {
    $socket.Dispose()
  }
}

function Wait-Endpoint([string]$url, [System.Diagnostics.Process]$process) {
  for ($attempt = 0; $attempt -lt 60; $attempt++) {
    if ($process.HasExited) { throw "Local server exited while waiting for $url." }
    try {
      $response = Invoke-WebRequest -Uri $url -Headers @{ Accept = 'text/html' } -UseBasicParsing -TimeoutSec 2
      if ($response.StatusCode -eq 200) { return }
    } catch {
      Start-Sleep -Milliseconds 250
    }
  }
  throw "Local server did not become ready: $url"
}

function Invoke-R4FunctionalSuite([string]$source, [string]$previousEvidence, [string]$name) {
  $run = Join-Path $cliDirectory "$name.js"
  $code = (Get-Content -Raw -LiteralPath $source).Replace($previousEvidence, $r4RelativeEvidence)
  "async (page) => { await page.context().clearCookies(); return ($code)(page); }" | Set-Content -LiteralPath $run
  $output = & npx --offline --yes --package '@playwright/cli@0.1.22' playwright-cli "-s=$browser" --raw run-code --filename $run
  if ($LASTEXITCODE -ne 0) { throw "W6-R4 $name browser scenario failed: $output" }
  $result = ($output | Out-String).Trim() | ConvertFrom-Json
  $result | ConvertTo-Json -Depth 10 | Set-Content -LiteralPath (Join-Path $r4Evidence "$name.json")
  if ($result.result -ne 'PASS') { throw "Unexpected W6-R4 $name browser result: $output" }
  Write-Output "W6-R4 Chromium $name passed."
}

Push-Location -LiteralPath $root
try {
  if ($WithW6 -and (-not $OnlyR2 -or $WithW5)) { throw 'Use -OnlyR2 -WithW6 for the W6 browser matrix.' }
  if ($WithW6R1 -and (-not $OnlyR2 -or $WithW5 -or $WithW6 -or $OnlyR1)) { throw 'Use -OnlyR2 -WithW6R1 for the W6-R1 map checks.' }
  if ($W6R3Evidence -and -not $WithW6R1) { throw 'W6R3Evidence requires WithW6R1.' }
  if ($W6R4Evidence -and ($W6R3Evidence -or (-not $WithW6R1 -and -not ($OnlyR2 -and $W6R4Functional)))) { throw 'Choose an R4 visual scenario.' }
  if ($W6R4Functional -and -not $W6R4Evidence) { throw 'W6R4Functional requires W6R4Evidence.' }
  if ($W6R4CoalesceAuth -and (-not $W6R4Evidence -or $W6R4Functional)) { throw 'W6R4CoalesceAuth requires the R4 workload.' }
  if ($W6R5Evidence -and (-not $WithW6R1 -or $W6R4Functional -or $W6R4CoalesceAuth)) { throw 'Choose a single R5 visual workload.' }
  if ($W6R5Settled -and -not $W6R5Evidence) { throw 'W6R5Settled requires W6R5Evidence.' }
  foreach ($port in @(3500, 3501)) { Assert-PortFree $port }
  & docker image inspect 'postgis/postgis:18-3.6' *> $null
  if ($LASTEXITCODE -ne 0) { throw 'The PostGIS image is not cached locally.' }
  $startup = if ($WithW6 -or $WithW6R1 -or $W6R4Evidence) { @('-e', 'PGCTLTIMEOUT=300') } else { @() }
  if ($W6R4Evidence) { $startup += @('--cpus', '1', '--memory', '1g') }
  & docker run --rm --name $container -e POSTGRES_PASSWORD=synthetic-only @startup -p '127.0.0.1::5432' -d 'postgis/postgis:18-3.6' | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Could not start disposable PostGIS.' }
  $containerStarted = $true
  for ($attempt = 0; $attempt -lt 30; $attempt++) {
    $mappedPort = (& docker port $container '5432/tcp' 2>$null | Out-String).Trim()
    if ($LASTEXITCODE -eq 0 -and $mappedPort -match '^127\.0\.0\.1:([0-9]+)$') {
      $databaseUrl = "postgres://postgres:synthetic-only@127.0.0.1:$($Matches[1])/$database"
      break
    }
    Start-Sleep -Milliseconds 500
  }
  if (-not $databaseUrl) { throw 'Could not resolve disposable PostGIS loopback port.' }
  $ready = $false
  $readyAttempts = if ($WithW6 -or $WithW6R1 -or $W6R4Evidence) { 600 } else { 360 }
  for ($attempt = 0; $attempt -lt $readyAttempts; $attempt++) {
    & docker exec $container pg_isready -h 127.0.0.1 -U postgres *> $null
    if ($LASTEXITCODE -eq 0) { $ready = $true; break }
    Start-Sleep -Milliseconds 500
  }
  if (-not $ready) { throw 'Disposable PostGIS did not become ready.' }
  & docker exec $container psql -U postgres -v ON_ERROR_STOP=1 -c "CREATE DATABASE $database" | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Could not create disposable verification database.' }

  $env:DATABASE_URL = $databaseUrl
  $env:GEOPS_DATA_MODE = 'synthetic'
  & node --import tsx apps/api/test/client-catalog.integration.mjs
  if ($LASTEXITCODE -ne 0) { throw 'Catalog integration fixture failed.' }
  if ($OnlyR2) {
    & node --import tsx apps/api/test/spec06-r2-extra-visits.integration.mjs
    if ($LASTEXITCODE -ne 0) { throw 'R2 persisted fixture failed.' }
    if ($WithW5 -or $WithW6R1) {
      & node --import tsx apps/api/test/spec06-w5-browser-fixture.mjs
      if ($LASTEXITCODE -ne 0) { throw 'W5 persisted browser fixture failed.' }
    }
    if ($WithW6R1) {
      & node --import tsx apps/api/test/spec06-w6-r1-browser-fixture.mjs
      if ($LASTEXITCODE -ne 0) { throw 'W6-R1 persisted KMZ fixture failed.' }
    }
  }
  if (-not $OnlyR1 -and -not $OnlyR2) {
  & node --import tsx apps/api/test/route-catalog.integration.mjs
  if ($LASTEXITCODE -ne 0) { throw 'Route integration fixture failed.' }
  & node --import tsx apps/api/test/visit-schedule.integration.mjs
  if ($LASTEXITCODE -ne 0) { throw 'Visit schedule integration fixture failed.' }
  & node --import tsx apps/api/test/visit-evaluation.integration.mjs
  if ($LASTEXITCODE -ne 0) { throw 'Visit evaluation integration fixture failed.' }
  & node --import tsx apps/api/test/agent-device-links.integration.mjs
  if ($LASTEXITCODE -ne 0) { throw 'Agent-device and persisted-GPS integration fixture failed.' }
  }

  $node = (Get-Command node).Source
  if ($W6R4Evidence) {
    $env:GEOPS_W6_R4_RUN = 'visual'
    if ($W6R5Evidence) {
      $env:GEOPS_W6_R5_RUN = 'visual'
      $env:GEOPS_W6_R5_VISUAL_SETTLED = if ($W6R5Settled) { '1' } else { '0' }
    }
    $env:GEOPS_W6_R4_VISUAL_DIR = $cliDirectory
    $env:GEOPS_W6_R4_COALESCE_AUTH = if ($W6R4CoalesceAuth) { '1' } else { '0' }
    $env:GEOPS_W6_R2 = '1'
    $env:GEOPS_COMMERCIAL_AUTO_EVALUATION = 'lab'
  }
  $apiArgs = @{}
  if ($W6R4Evidence) {
    New-Item -ItemType Directory -Force -Path $r4Evidence | Out-Null
    $apiArgs.RedirectStandardError = Join-Path $r4Evidence 'api-errors.log'
  }
  $apiProcess = Start-Process @apiArgs -FilePath $node -ArgumentList @('--import', 'tsx', 'apps/api/test/client-catalog-browser-server.mjs') -WorkingDirectory $root -WindowStyle Hidden -PassThru
  Wait-Endpoint 'http://127.0.0.1:3500/health/live' $apiProcess
  $vite = Join-Path $root 'node_modules/vite/bin/vite.js'
  $webRoot = Join-Path $root 'apps/web'
  $webProcess = Start-Process -FilePath $node -ArgumentList @($vite, '--host', '127.0.0.1', '--port', '3501') -WorkingDirectory $webRoot -WindowStyle Hidden -PassThru
  Wait-Endpoint 'http://127.0.0.1:3501/' $webProcess

  New-Item -ItemType Directory -Path $cliDirectory | Out-Null
  Push-Location -LiteralPath $cliDirectory
  $cliLocationPushed = $true
  & npx --offline --yes --package '@playwright/cli@0.1.22' playwright-cli "-s=$browser" open 'http://127.0.0.1:3501/' --browser chrome *> $null
  if ($LASTEXITCODE -ne 0) { throw 'Cached Playwright CLI could not open Chrome.' }
  $browserStarted = $true
  if (-not $OnlyR1 -and -not $OnlyR2) {
  $output = & npx --offline --yes --package '@playwright/cli@0.1.22' playwright-cli "-s=$browser" --raw run-code --filename $testFile
  if ($LASTEXITCODE -ne 0) { throw "Browser E2E failed: $output" }
  $result = ($output | Out-String).Trim() | ConvertFrom-Json
  if ($result.result -ne 'PASS' -or $result.checks -ne 15) { throw "Unexpected browser E2E result: $output" }
  Write-Output "SPEC-03 browser E2E: $($result.checks) checks passed (desktop and 390 px mobile)."
  $postB30Output = & npx --offline --yes --package '@playwright/cli@0.1.22' playwright-cli "-s=$browser" --raw run-code --filename $postB30TestFile
  if ($LASTEXITCODE -ne 0) { throw "Post-B30 browser E2E failed: $postB30Output" }
  $postB30Result = ($postB30Output | Out-String).Trim() | ConvertFrom-Json
  if ($postB30Result.result -ne 'PASS' -or $postB30Result.checks -ne 15) { throw "Unexpected post-B30 browser E2E result: $postB30Output" }
  Write-Output "Post-B30 browser E2E: $($postB30Result.checks) checks passed (desktop and 390 px mobile)."
  $routeOutput = & npx --offline --yes --package '@playwright/cli@0.1.22' playwright-cli "-s=$browser" --raw run-code --filename $routeTestFile
  if ($LASTEXITCODE -ne 0) { throw "Route browser E2E failed: $routeOutput" }
  $routeResult = ($routeOutput | Out-String).Trim() | ConvertFrom-Json
  if ($routeResult.result -ne 'PASS' -or $routeResult.checks -ne 14) { throw "Unexpected route browser E2E result: $routeOutput" }
  Write-Output "SPEC-03 Wave 2 browser E2E: $($routeResult.checks) checks passed (desktop and 390 px mobile)."
  $scheduleOutput = & npx --offline --yes --package '@playwright/cli@0.1.22' playwright-cli "-s=$browser" --raw run-code --filename $scheduleTestFile
  if ($LASTEXITCODE -ne 0) { throw "Schedule browser E2E failed: $scheduleOutput" }
  $scheduleResult = ($scheduleOutput | Out-String).Trim() | ConvertFrom-Json
  if ($scheduleResult.result -ne 'PASS' -or $scheduleResult.checks -ne 28) { throw "Unexpected schedule browser E2E result: $scheduleOutput" }
  Write-Output "SPEC-03 Wave 3 browser E2E: $($scheduleResult.checks) checks passed (desktop and 390 px mobile)."
  $complianceOutput = & npx --offline --yes --package '@playwright/cli@0.1.22' playwright-cli "-s=$browser" --raw run-code --filename $complianceTestFile
  if ($LASTEXITCODE -ne 0) { throw "Compliance browser E2E failed: $complianceOutput" }
  $complianceResult = ($complianceOutput | Out-String).Trim() | ConvertFrom-Json
  if ($complianceResult.result -ne 'PASS' -or $complianceResult.checks -ne 25) { throw "Unexpected compliance browser E2E result: $complianceOutput" }
  Write-Output "SPEC-03 Wave 5 browser E2E: $($complianceResult.checks) checks passed (desktop and 390 px mobile)."
  }
  if ($OnlyR2) {
    if ($WithW6) {
      $evidence = Join-Path $root 'output/spec06-w6/browser'
      New-Item -ItemType Directory -Force -Path $evidence | Out-Null
      $results = @()
      for ($index=0; $index -lt 5; $index++) {
        Push-Location -LiteralPath $root
        try {
          & node --import tsx apps/api/test/spec06-w6-browser-fixture.mjs $index
          if ($LASTEXITCODE -ne 0) { throw "W6 browser fixture failed: $index" }
        } finally { Pop-Location }
        $code = (Get-Content -Raw -LiteralPath $spec06W6TestFile).Replace('__W6_INDEX__', "$index").Replace('__W6_OUTPUT__', (ConvertTo-Json -Compress $evidence))
        $runFile = Join-Path $cliDirectory 'spec06-w6-map.js'
        Set-Content -LiteralPath $runFile -Value $code
        $output = & npx --offline --yes --package '@playwright/cli@0.1.22' playwright-cli "-s=$browser" --raw run-code --filename $runFile
        if ($LASTEXITCODE -ne 0) { throw "W6 browser scenario failed: $output" }
        $result = ($output | Out-String).Trim() | ConvertFrom-Json
        if ($result.result -ne 'PASS') { throw "Unexpected W6 browser result: $output" }
        $results += $result
        ConvertTo-Json -Depth 10 -InputObject $results | Set-Content -LiteralPath (Join-Path $evidence 'results.json')
        Write-Output "W6 Chromium: $($result.sites_in_W6_catalog) sites / $($result.positions) positions PASS"
      }
    } elseif ($WithW6R1) {
      $evidence = if ($W6R4Evidence) { $r4Evidence } else { Join-Path $root $(if ($W6R3Evidence) { 'output/playwright/spec06-w6-r3' } else { 'output/spec06-w6-r1/browser' }) }
      New-Item -ItemType Directory -Force -Path $evidence | Out-Null
      $longTrackFailure = $null
      if ($W6R4Functional) {
        # The W6-R1 scenario at the end revokes and reassigns fixtures shared with these reads.
        try {
          Invoke-R4FunctionalSuite $spec06W5TestFile 'output/playwright/spec06-w5' 'long-track'
        } catch {
          if (-not $W7AR1Evidence) { throw }
          $longTrackFailure = $_
          @{ result = 'FAIL'; failure = $_.Exception.Message } | ConvertTo-Json |
            Set-Content -LiteralPath (Join-Path $evidence 'long-track.json')
        }
      }
      $code = (Get-Content -Raw -LiteralPath $spec06W6R1TestFile).Replace('__W6_R1_OUTPUT__', (ConvertTo-Json -Compress $evidence))
      if ($W6R4Evidence) {
        $failureImage = ConvertTo-Json -Compress (Join-Path $evidence 'map-load-failure.png')
        $code = @"
async (page) => {
  await page.context().clearCookies();
  const run = ($code);
  const startedAt = new Date().toISOString();
  const serverErrors = [];
  page.on('response', (response) => {
    const url = new URL(response.url());
    if (url.origin === 'http://127.0.0.1:3501' && url.pathname.startsWith('/v1/admin/') && response.status() >= 500) {
      serverErrors.push({ route: url.pathname, id: response.headers()['x-request-id'],
        status: response.status(), at: new Date().toISOString() });
    }
  });
  let result;
  try {
    result = await run(page);
  } catch (error) {
    await page.screenshot({ path: $failureImage }).catch(() => {});
    result = { result: 'FAIL', failure: error.message };
  }
  return { ...result, result: serverErrors.length ? 'FAIL' : result.result,
    startedAt, finishedAt: new Date().toISOString(), serverErrors };
}
"@
      }
      $runFile = Join-Path $cliDirectory 'spec06-w6-r1-map.js'
      Set-Content -LiteralPath $runFile -Value $code
      if ($W6R4Evidence -and -not $W6R4Functional) {
        $loadProcess = Start-Process -FilePath $node -ArgumentList @('--import', 'tsx', 'apps/api/test/spec06-w6-gps-load.mjs') -WorkingDirectory $root -WindowStyle Hidden -PassThru -RedirectStandardError (Join-Path $r4Evidence 'gps-load.log')
        $readyPath = Join-Path $cliDirectory 'load.ready'
        for ($attempt = 0; $attempt -lt 480 -and -not (Test-Path -LiteralPath $readyPath); $attempt++) {
          if ($loadProcess.HasExited) { throw 'Chromium GPS workload exited before its first burst.' }
          Start-Sleep -Milliseconds 250
        }
        if (-not (Test-Path -LiteralPath $readyPath)) { throw 'Chromium GPS workload seed timed out.' }
        Write-Output "Synchronized GPS burst scheduled at $(Get-Content -LiteralPath $readyPath)"
      }
      $output = & npx --offline --yes --package '@playwright/cli@0.1.22' playwright-cli "-s=$browser" --raw run-code --filename $runFile
      if ($LASTEXITCODE -ne 0) { throw "W6-R1 browser scenario failed: $output" }
      $result = ($output | Out-String).Trim() | ConvertFrom-Json
      ConvertTo-Json -Depth 10 -InputObject $result | Set-Content -LiteralPath (Join-Path $evidence 'results.json')
      if ($result.result -ne 'PASS') { throw "Unexpected W6-R1 browser result: $output" }
      Write-Output "W6-R1 Chromium: $($result.checks.Count) checks passed."
      if ($longTrackFailure) { throw $longTrackFailure }
    } elseif ($W6R4Functional) {
      Invoke-R4FunctionalSuite $spec06R2TestFile 'output/playwright/spec06-r2' 'commercial'
    } elseif (-not $WithW5) {
    New-Item -ItemType Directory -Force -Path (Join-Path $root 'output/playwright/spec06-r2') | Out-Null
    $r2Output = & npx --offline --yes --package '@playwright/cli@0.1.22' playwright-cli "-s=$browser" --raw run-code --filename $spec06R2TestFile
    if ($LASTEXITCODE -ne 0) { throw "SPEC-06 R2 browser E2E failed: $r2Output" }
    $r2Result = ($r2Output | Out-String).Trim() | ConvertFrom-Json
    if ($r2Result.result -ne 'PASS') { throw "Unexpected SPEC-06 R2 browser result: $r2Output" }
    $r2Result | ConvertTo-Json -Depth 10 | Set-Content -LiteralPath (Join-Path $root 'output/playwright/spec06-r2/browser-result.json')
    Write-Output "SPEC-06 R2 real-API map E2E: $($r2Result.checks) checks passed, $($r2Result.captures) captures; tiles $($r2Result.tiles.responses)/$($r2Result.tiles.requests) responses."
    }
    if ($WithW5) {
      New-Item -ItemType Directory -Force -Path (Join-Path $root 'output/playwright/spec06-w5') | Out-Null
      $w5Output = & npx --offline --yes --package '@playwright/cli@0.1.22' playwright-cli "-s=$browser" --raw run-code --filename $spec06W5TestFile
      if ($LASTEXITCODE -ne 0) { throw "SPEC-06 W5 browser E2E failed: $w5Output" }
      $w5Result = ($w5Output | Out-String).Trim() | ConvertFrom-Json
      if ($w5Result.result -ne 'PASS' -or $w5Result.captures -ne 4) { throw "Unexpected SPEC-06 W5 browser result: $w5Output" }
      $w5Result | ConvertTo-Json -Depth 10 | Set-Content -LiteralPath (Join-Path $root 'output/playwright/spec06-w5/browser-result.json')
      Write-Output "SPEC-06 W5 real-API map E2E: $($w5Result.checks) checks passed, two R2 closure captures, long-track and mobile captures."
    }
  } else {
    New-Item -ItemType Directory -Force -Path (Join-Path $root 'output/playwright/spec06-r1') | Out-Null
    $r1Output = & npx --offline --yes --package '@playwright/cli@0.1.22' playwright-cli "-s=$browser" --raw run-code --filename $spec06R1TestFile
    if ($LASTEXITCODE -ne 0) { throw "SPEC-06 R1 browser E2E failed: $r1Output" }
    $r1Result = ($r1Output | Out-String).Trim() | ConvertFrom-Json
    if ($r1Result.result -ne 'PASS' -or $r1Result.checks -ne 9) { throw "Unexpected SPEC-06 R1 browser result: $r1Output" }
    Write-Output "SPEC-06 R1 real-API map E2E: $($r1Result.checks) checks passed; three screenshots saved."
  }
  if (-not $OnlyR1 -and -not $OnlyR2) {
  Push-Location -LiteralPath $root
  try {
    & node --import tsx apps/api/test/gps-policy.integration.mjs
    if ($LASTEXITCODE -ne 0) { throw 'GPS policy regression failed.' }
    & node --import tsx apps/api/test/gps-health.integration.mjs
    if ($LASTEXITCODE -ne 0) { throw 'GPS health regression failed.' }
    & node --import tsx apps/api/test/gps-operations.integration.mjs
    if ($LASTEXITCODE -ne 0) { throw 'GPS operations regression failed.' }
  } finally {
    Pop-Location
  }
  }
} finally {
  if ($loadProcess) {
    New-Item -ItemType File -Force -Path (Join-Path $cliDirectory 'load.stop') | Out-Null
    if (-not $loadProcess.WaitForExit(90000)) { Stop-Process -Id $loadProcess.Id }
    $loadReport = Join-Path $cliDirectory 'load.json'
    if (Test-Path -LiteralPath $loadReport) { Copy-Item -LiteralPath $loadReport -Destination $r4Evidence }
  }
  foreach ($name in $r4Environment.Keys) { [Environment]::SetEnvironmentVariable($name,$r4Environment[$name],'Process') }
  if ($browserStarted) {
    & npx --offline --yes --package '@playwright/cli@0.1.22' playwright-cli "-s=$browser" close *> $null
  }
  if ($cliLocationPushed) { Pop-Location }
  if ($webProcess -and -not $webProcess.HasExited) { Stop-Process -Id $webProcess.Id -Force }
  if ($apiProcess -and -not $apiProcess.HasExited) { Stop-Process -Id $apiProcess.Id -Force }
  if ($containerStarted) { & docker stop $container *> $null }
  if (Test-Path -LiteralPath $cliDirectory) {
    $temporaryRoot = ([System.IO.Path]::GetFullPath([System.IO.Path]::GetTempPath())).TrimEnd([System.IO.Path]::DirectorySeparatorChar)
    $resolvedCliDirectory = (Resolve-Path -LiteralPath $cliDirectory).Path
    if (-not $resolvedCliDirectory.StartsWith($temporaryRoot + [System.IO.Path]::DirectorySeparatorChar, [System.StringComparison]::OrdinalIgnoreCase)) {
      throw 'Playwright output is outside the temporary directory.'
    }
    Remove-Item -LiteralPath $resolvedCliDirectory -Recurse -Force
  }
  Pop-Location
}
