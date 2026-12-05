# Sample only the Docker container owned by a local W6 load runner.
param([Alias('SoakPid')][ValidateRange(1,2147483647)][int]$RunnerPid,
  [ValidateRange(5,60)][int]$IntervalSeconds = 60, [switch]$Benchmark)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$owner = Get-CimInstance Win32_Process -Filter "ProcessId = $RunnerPid"
$r1 = $owner.CommandLine -match 'run-spec06-w6-r1-soak\.ps1(?:\s|"|$)'
if ($Benchmark) {
  if ($owner.CommandLine -notmatch 'run-spec06-w6-load\.ps1(?:"|\s)+-R1(?:\s|$)' -or $owner.CommandLine -match '-SoakSeconds') {
    throw 'The process does not own a W6-R1 PostGIS benchmark.'
  }
  $r1 = $true
} elseif (-not $r1 -and $owner.CommandLine -notmatch 'run-spec06-w6-load\.ps1 -SoakSeconds [0-9]+') {
  throw 'The process does not own a W6 PostGIS soak.'
}
$container = "geops-spec06-w6-load-$RunnerPid"
$inspect = docker inspect $container | ConvertFrom-Json
if ($inspect.Config.Image -ne 'postgis/postgis:18-3.6' -or
    $inspect.HostConfig.PortBindings.'5432/tcp'.HostIp -ne '127.0.0.1' -or
    -not $inspect.State.Running) {
  throw 'Expected an isolated, running W6 PostGIS container.'
}
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$wave = if ($r1) { 'spec06-w6-r1' } else { 'spec06-w6' }
$file = if ($Benchmark) { 'benchmark-postgis.json' } else { 'soak-postgis.json' }
$out = Join-Path $root "output/$wave/$file"
$samples = [System.Collections.Generic.List[hashtable]]::new()
while (Get-Process -Id $RunnerPid -ErrorAction SilentlyContinue) {
  $PSNativeCommandUseErrorActionPreference = $false
  $stats = docker stats --no-stream --format '{{json .}}' $container 2>$null
  $exit = $LASTEXITCODE
  $PSNativeCommandUseErrorActionPreference = $true
  if ($exit -ne 0 -or -not $stats) { break }
  $row = $stats | ConvertFrom-Json
  $samples.Add(@{
    sampled_at_utc = [DateTime]::UtcNow.ToString('o')
    cpu = $row.CPUPerc
    memory = $row.MemUsage
    block_io = $row.BlockIO
    network_io = $row.NetIO
    pids = $row.PIDs
  })
  ConvertTo-Json -InputObject ($samples.ToArray()) | Set-Content -LiteralPath $out
  Start-Sleep -Seconds $IntervalSeconds
}
Write-Output "W6 PostGIS resource samples: $($samples.Count)"
