# Sample only the Docker container owned by a local W6 soak runner.
param([ValidateRange(1,2147483647)][int]$SoakPid, [ValidateRange(5,60)][int]$IntervalSeconds = 60)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$owner = Get-CimInstance Win32_Process -Filter "ProcessId = $SoakPid"
if ($owner.CommandLine -notmatch 'run-spec06-w6-load\.ps1 -SoakSeconds [0-9]+') {
  throw 'The process does not own a W6 PostGIS soak.'
}
$container = "geops-spec06-w6-load-$SoakPid"
$inspect = docker inspect $container | ConvertFrom-Json
if ($inspect.Config.Image -ne 'postgis/postgis:18-3.6' -or
    $inspect.HostConfig.PortBindings.'5432/tcp'.HostIp -ne '127.0.0.1' -or
    -not $inspect.State.Running) {
  throw 'Expected an isolated, running W6 PostGIS container.'
}
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$out = Join-Path $root 'output/spec06-w6/soak-postgis.json'
$samples = [System.Collections.Generic.List[hashtable]]::new()
while (Get-Process -Id $SoakPid -ErrorAction SilentlyContinue) {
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
