# Scoped Windows power request. The thread clears it on exit, without editing the power plan.
param([ValidateSet('all','smoke','nominal','growth-stress','reconnection','remaining','recheck','continuous')][string]$CapacityPlan,
  [string]$CapacityCases,
  [ValidateSet('baseline','candidate','candidate-admission','candidate-smoke','candidate-soak','candidate-scale')][string]$CapacityRevision)
$ErrorActionPreference = 'Stop'
if (-not $IsWindows) { throw 'This soak wrapper requires Windows.' }
if (($CapacityPlan -eq 'recheck') -ne [bool]$CapacityCases) {
  throw 'CapacityCases is required for recheck and applies only to that plan.'
}
if ($CapacityRevision -and -not $CapacityPlan) { throw 'CapacityRevision requires CapacityPlan.' }
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Threading;

public sealed class GeopsSoakPowerRequest : IDisposable {
    private readonly ManualResetEvent started = new(false);
    private readonly ManualResetEvent stop = new(false);
    private readonly Thread thread;
    private bool acquired;
    [DllImport("kernel32.dll")]
    private static extern uint SetThreadExecutionState(uint flags);

    public GeopsSoakPowerRequest() {
        thread = new Thread(Run) { IsBackground = true };
        thread.Start();
        started.WaitOne();
        if (!acquired) {
            Dispose();
            throw new InvalidOperationException("Windows refused the temporary sleep request.");
        }
    }

    private void Run() {
        acquired = SetThreadExecutionState(0x80000001) != 0;
        started.Set();
        if (!acquired) return;
        try { stop.WaitOne(); }
        finally { SetThreadExecutionState(0x80000000); }
    }

    public void Dispose() {
        stop.Set();
        thread.Join();
        stop.Dispose();
        started.Dispose();
    }
}
'@

$began = Get-Date
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$labRun = if ($env:GEOPS_W6_R5_RUN) { $env:GEOPS_W6_R5_RUN } else { $env:GEOPS_W6_R4_RUN }
if ($labRun -and $labRun -notmatch '^[a-z0-9-]{1,64}$') { throw 'Invalid lab run label.' }
$evidence = Join-Path $root $(if ($env:GEOPS_W6_R5_RUN) { 'output/spec06-w6-r5' } elseif ($labRun) { 'output/spec06-w6-r4' } elseif ($CapacityRevision) { 'output/spec06-w6-r3' } elseif ($CapacityPlan) { 'output/spec06-w6-r2' } else { 'output/spec06-w6-r1' })
New-Item -ItemType Directory -Force -Path $evidence | Out-Null
$scheme = (powercfg /getactivescheme | Out-String).Trim()
$power = [GeopsSoakPowerRequest]::new()
$hostSampler = $null
$runCompleted = $false
try {
  Write-Output "Temporary Windows system sleep request acquired for isolated capacity validation (PID $PID)."
  if ($env:GEOPS_W6_R5_RUN) {
    $hostTrace = Join-Path $evidence "$labRun-host.jsonl"
    [IO.File]::WriteAllText($hostTrace, '')
    $hostSampler = Start-ThreadJob -ArgumentList $hostTrace -ScriptBlock {
      param($tracePath)
      $prior = $null
      while ($true) {
        try {
          $cpu = Get-CimInstance Win32_PerfFormattedData_PerfOS_Processor -Filter "Name='_Total'" -ErrorAction Stop
          $memory = Get-CimInstance Win32_PerfFormattedData_PerfOS_Memory -ErrorAction Stop
          $disk = Get-CimInstance Win32_PerfRawData_PerfDisk_PhysicalDisk -Filter "Name='_Total'" -ErrorAction Stop
          $averageWrite = $null
          if ($prior -and $disk.AvgDiskSecPerWrite_Base -gt $prior.AvgDiskSecPerWrite_Base -and
              $disk.AvgDiskSecPerWrite -ge $prior.AvgDiskSecPerWrite -and $disk.Frequency_PerfTime -gt 0) {
            $averageWrite = 1000.0 * ($disk.AvgDiskSecPerWrite - $prior.AvgDiskSecPerWrite) /
              $disk.Frequency_PerfTime / ($disk.AvgDiskSecPerWrite_Base - $prior.AvgDiskSecPerWrite_Base)
          }
          $sample = @{
            utc = [DateTime]::UtcNow.ToString('o')
            cpu_percent = $cpu.PercentProcessorTime
            available_memory_mib = $memory.AvailableMBytes
            paging_input_per_s = $memory.PagesInputPersec
            physical_disk_queue = $disk.CurrentDiskQueueLength
            average_physical_write_ms = $averageWrite
          }
          $prior = $disk
        } catch {
          $sample = @{ utc = [DateTime]::UtcNow.ToString('o'); error = $_.Exception.GetType().Name }
        }
        [IO.File]::AppendAllText($tracePath, (ConvertTo-Json -Compress $sample) + "`n")
        Start-Sleep -Seconds 10
      }
    }
  }
  if ($CapacityPlan) {
    $capacityArgs = @{ CapacityPlan = $CapacityPlan; CapacityCases = $CapacityCases }
    if ($CapacityRevision) { $capacityArgs.CapacityRevision = $CapacityRevision }
    & (Join-Path $PSScriptRoot 'run-spec06-w6-load.ps1') @capacityArgs
  } else {
    & (Join-Path $PSScriptRoot 'run-spec06-w6-load.ps1') -R1 -Tuned -SoakSeconds 7200
  }
  $runCompleted = $true
} finally {
  if ($hostSampler) {
    Stop-Job -Job $hostSampler
    Remove-Job -Job $hostSampler
  }
  $power.Dispose()
  $filter = @{ LogName = 'System'; ProviderName = 'Microsoft-Windows-Kernel-Power'; Id = @(42,506); StartTime = $began }
  $powerEvents = @(Get-WinEvent -FilterHashtable $filter -ErrorAction SilentlyContinue |
    Select-Object Id, @{Name='utc'; Expression={$_.TimeCreated.ToUniversalTime().ToString('o')}})
  $unchanged = (powercfg /getactivescheme | Out-String).Trim() -eq $scheme
  @{
    request_started_utc = $began.ToUniversalTime().ToString('o')
    request_ended_utc = [DateTime]::UtcNow.ToString('o')
    sleep_request_released = $true
    active_power_scheme_unchanged = $unchanged
    kernel_sleep_events = $powerEvents
    runner_completed = $runCompleted
  } | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $evidence $(if ($labRun) { "$labRun-windows.json" } elseif ($CapacityRevision) { "$CapacityRevision-windows.json" } elseif ($CapacityPlan) { "$CapacityPlan-windows.json" } else { 'soak-windows.json' }))
}
if ($powerEvents.Count) { throw 'Windows reported a sleep or standby event during the soak.' }
