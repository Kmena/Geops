# Build local-only integrated SPEC-06 + SPEC-07 images and two 0046 recovery choices.
param([string]$Candidate = '37d54b384c2d2aeb23c17a5dac34538092e958ae')
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$tempRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd([IO.Path]::DirectorySeparatorChar)
$tmp = [IO.Directory]::CreateTempSubdirectory('geops-spec06-spec07-release-images-').FullName
$out = Join-Path $root 'output/spec06-spec07-release'
$active = '97e1b26f07b92cad8f4377e328075ce5f66893d4'
$paths = @('.dockerignore','package.json','package-lock.json','tsconfig.base.json','apps/api/package.json','apps/api/src','apps/api/tsconfig.json','apps/api/tsconfig.build.json','apps/api/mdm-oauth-core.mjs','apps/api/mdm-oauth-core.d.mts','apps/api/scripts','apps/web/package.json','apps/web/tsconfig.json','apps/web/vite.config.ts','apps/web/index.html','apps/web/src','packages/api-contracts','infrastructure/docker','infrastructure/nginx')
function Context([string]$Name, [string]$Revision) {
  $context = (New-Item -ItemType Directory -Path (Join-Path $tmp $Name)).FullName
  $archive = Join-Path $tmp "$Name.tar"
  git archive --format=tar -o $archive $Revision -- @paths
  tar -xf $archive -C $context
  return $context
}
function Build([string]$Name, [string]$Revision, [string]$Context, [string]$Dockerfile, [string[]]$BuildOptions = @()) {
  $metadata = Join-Path $out "$Name-build.json"
  $tag = "geops-spec06-spec07-release-lab:${Name}-$($Revision.Substring(0,12))"
  docker buildx build --load --pull=false --platform linux/amd64 --metadata-file $metadata --tag $tag `
    --label "org.opencontainers.image.revision=$Revision" @BuildOptions --file $Dockerfile $Context | Out-Host
  $info = (docker image inspect $tag | ConvertFrom-Json)[0]
  $build = Get-Content -Raw -LiteralPath $metadata | ConvertFrom-Json
  if ($info.Id -ne $build.'containerimage.config.digest' -or $info.Config.Labels.'org.opencontainers.image.revision' -ne $Revision) {
    throw "Unexpected identity for $Name."
  }
  return @{ tag=$tag; revision=$Revision; id=$info.Id; manifest_digest=$build.'containerimage.digest'; os=$info.Os; architecture=$info.Architecture }
}
function Build-Api([string]$Name, [string]$Revision, [string]$Context) {
  $file = Join-Path $Context 'infrastructure/docker/api.Dockerfile'
  $original = Get-Content -Raw -LiteralPath $file
  $offline = $original.Replace('RUN npm prune --omit=dev --ignore-scripts --no-audit --no-fund','RUN npm ci --offline --omit=dev --ignore-scripts --no-audit --no-fund')
  if ($offline -eq $original) { throw 'The locked runtime install step was not found.' }
  Set-Content -LiteralPath $file -Value $offline -NoNewline
  return Build $Name $Revision $Context $file @('--build-arg','GEOPS_API_VARIANT=spec06-spec07-release-lab')
}
Push-Location -LiteralPath $root
try {
  $revision = (git rev-parse --verify "$Candidate^{commit}").Trim()
  New-Item -ItemType Directory -Force -Path $out | Out-Null
  $oldContext = Context 'active' $active
  $nextContext = Context 'candidate' $revision
  $oldApi = Build-Api 'active-api' $active $oldContext
  $newApi = Build-Api 'candidate-api' $revision $nextContext
  $spec07 = '481b017c8f7997941485f98be44dd2e6165556b6'
  $spec07Context = Context 'spec07-recovery' $spec07
  $recoveryV4Api = Build-Api 'recovery-v4-api' $spec07 $spec07Context
  $bridgeContext = (New-Item -ItemType Directory -Path (Join-Path $tmp 'bridge')).FullName
  $migrations = @('0043_spec06_commercial_workdays.sql','0044_spec06_commercial_queue.sql',`
    '0045_corporate_policy_continuity.sql','0046_gps_compact_commercial_evidence.sql')
  foreach ($name in $migrations) {
    Copy-Item -LiteralPath (Join-Path $nextContext "apps/api/src/db/migrations/$name") -Destination $bridgeContext
  }
  $bridgeDockerfile = Join-Path $bridgeContext 'Dockerfile'
  @(
    "FROM $($oldApi.tag)",
    "LABEL org.geops.lab.schema-source=$revision",
    "LABEL org.geops.lab.parent-config=$($oldApi.id)",
    "COPY $($migrations -join ' ') /work/apps/api/dist/db/migrations/"
  ) | Set-Content -LiteralPath $bridgeDockerfile
  $bridgeApi = Build 'recovery-api' $active $bridgeContext $bridgeDockerfile
  $activeImage, $bridgeImage = docker image inspect $oldApi.id $bridgeApi.id | ConvertFrom-Json
  $parentLayers = @($activeImage.RootFS.Layers)
  $bridgeLayers = @($bridgeImage.RootFS.Layers)
  $sameUser = $activeImage.Config.User -eq $bridgeImage.Config.User
  $sameCommand = ($activeImage.Config.Cmd -join ',') -ceq ($bridgeImage.Config.Cmd -join ',')
  if ($parentLayers.Count -lt 1 -or $bridgeLayers.Count -ne ($parentLayers.Count + 1) -or
      ($parentLayers -join ',') -cne ($bridgeLayers[0..($parentLayers.Count - 1)] -join ',') -or
      -not $sameUser -or -not $sameCommand) { throw 'Unexpected recovery image overlay or runtime.' }
  $probe = @'
import {loadMigrations} from "./apps/api/dist/db/migration-manager.js";
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
const digest=x=>createHash('sha256').update(x).digest('hex');
const ledger=(await loadMigrations()).map(({version,checksum})=>({version,checksum}));
console.log(JSON.stringify({ledger,ledger_sha256:digest(ledger.map(x=>`${x.version}|${x.checksum}`).join('\n')),contracts_sha256:digest(await readFile('packages/api-contracts/dist/index.js')),node:process.version}));
'@
  foreach ($image in @($oldApi,$newApi,$bridgeApi,$recoveryV4Api)) {
    $image.runtime = docker run --rm --pull=never --network none --entrypoint node $image.id --input-type=module -e $probe | ConvertFrom-Json
  }
  if ($oldApi.runtime.ledger.Count -ne 42 -or $newApi.runtime.ledger.Count -ne 46 -or
      $bridgeApi.runtime.ledger_sha256 -ne $newApi.runtime.ledger_sha256 -or`
      $recoveryV4Api.runtime.ledger_sha256 -ne $newApi.runtime.ledger_sha256 -or
      ($oldApi.runtime.ledger | ConvertTo-Json -Compress) -ne ($newApi.runtime.ledger[0..41] | ConvertTo-Json -Compress) -or
      $oldApi.runtime.contracts_sha256 -ne $newApi.runtime.contracts_sha256 -or
      $bridgeApi.runtime.contracts_sha256 -ne $newApi.runtime.contracts_sha256 -or`
      $recoveryV4Api.runtime.contracts_sha256 -ne $newApi.runtime.contracts_sha256) { throw 'Image ledgers or GPS contracts diverge.' }
  $inventory = [ordered]@{candidate_revision=$revision; active_revision=$active; worker_enabled=$false; active_api=$oldApi; candidate_api=$newApi; recovery_api=$bridgeApi; recovery_v4_api=$recoveryV4Api}
  $inventory.recovery_overlay = @{
    active_parent=$oldApi.id; unchanged_parent_layers=$parentLayers.Count; overlay_files=$migrations
    overlay=$bridgeLayers[-1]; same_runtime_user=$sameUser; same_runtime_command=$sameCommand
  }
  $inventory | ConvertTo-Json -Depth 9 | Set-Content -LiteralPath (Join-Path $out 'images.json')
  $webArgs = @('--build-arg','GEOPS_WEB_BASE=/','--build-arg','MDM_ENABLED=true','--build-arg','VITE_GPS_TIME_ZONE=America/Costa_Rica')
  $inventory.active_web = Build 'active-web' $active $oldContext (Join-Path $oldContext 'infrastructure/docker/web.Dockerfile') $webArgs
  $inventory.candidate_web = Build 'candidate-web' $revision $nextContext (Join-Path $nextContext 'infrastructure/docker/web.Dockerfile') $webArgs
  $inventory.recovery_v4_web = Build 'recovery-v4-web' $spec07 $spec07Context (Join-Path $spec07Context 'infrastructure/docker/web.Dockerfile') $webArgs
  $inventory | ConvertTo-Json -Depth 9 | Set-Content -LiteralPath (Join-Path $out 'images.json')
} finally {
  $resolved = (Resolve-Path -LiteralPath $tmp).Path
  if ((Split-Path -Parent $resolved) -eq $tempRoot -and (Split-Path -Leaf $resolved) -match '^geops-spec06-spec07-release-images-') {
    Remove-Item -LiteralPath $resolved -Recurse -Force
  }
  Pop-Location
}
