# Disposable SPEC-06 R1 commercial regression. Never use an operational database.
param([switch]$WithPerformance)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$container = "geops-spec06-r1-$PID"
$database = 'geops_verify_' + (Get-Date -Format 'yyyyMMddHHmmss')
$started = $false
$port = 55444
$socket = [System.Net.Sockets.TcpClient]::new()
try {
  $socket.Connect('127.0.0.1', $port)
  throw "Port $port is already in use."
} catch [System.Net.Sockets.SocketException] {
  # An unused loopback port is required before creating the disposable container.
} finally {
  $socket.Dispose()
}
Push-Location -LiteralPath $root
try {
  & docker image inspect 'postgis/postgis:18-3.6' *> $null
  if ($LASTEXITCODE -ne 0) { throw 'The PostGIS image is not cached.' }
  & docker run --rm --name $container --cpus 1 --memory 1g -e POSTGRES_PASSWORD=synthetic-only -p "127.0.0.1:${port}:5432" -d 'postgis/postgis:18-3.6' | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Could not start disposable PostGIS.' }
  $started = $true
  $ready = $false
  for ($attempt = 0; $attempt -lt 360; $attempt++) {
    & docker exec $container pg_isready -h 127.0.0.1 -U postgres *> $null
    if ($LASTEXITCODE -eq 0) { $ready = $true; break }
    Start-Sleep -Milliseconds 500
  }
  if (-not $ready) {
    & docker logs --tail 80 $container
    throw 'Disposable PostGIS did not become ready within 180 seconds.'
  }
  & docker exec $container psql -U postgres -v ON_ERROR_STOP=1 -c "CREATE DATABASE $database" | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Could not create disposable verification database.' }
  $env:DATABASE_URL = "postgres://postgres:synthetic-only@127.0.0.1:$port/$database"
  $env:GEOPS_DATA_MODE = 'synthetic'
  $tests = @(
    'apps/api/test/client-catalog.integration.mjs',
    'apps/api/test/route-catalog.integration.mjs',
    'apps/api/test/visit-schedule.integration.mjs',
    'apps/api/test/visit-evaluation.integration.mjs',
    'apps/api/test/agent-device-links.integration.mjs',
    'apps/api/test/compliance-dashboard.integration.mjs'
  )
  foreach ($test in $tests) {
    & node --import tsx $test
    if ($LASTEXITCODE -ne 0) { throw "Integration failed: $test" }
  }
  Write-Output "SPEC-06 R1: $($tests.Count) PostGIS integration scripts passed in disposable $database."
  if ($WithPerformance) {
    & node --import tsx apps/api/test/spec06-r1-performance.mjs
    if ($LASTEXITCODE -ne 0) { throw 'SPEC-06 R1 API/PostGIS performance benchmark failed.' }
    & docker stats --no-stream --format 'R1 PostGIS container: CPU {{.CPUPerc}}, memory {{.MemUsage}}' $container
  }
} finally {
  Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
  Remove-Item Env:GEOPS_DATA_MODE -ErrorAction SilentlyContinue
  if ($started) { & docker stop $container *> $null }
  Pop-Location
}
