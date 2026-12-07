#!/usr/bin/env bash
# Read-only postdeployment health and synthetic-vs-operational reconciliation.
set -Eeuo pipefail
export LC_ALL=C
[[ $(id -u) -eq 0 && $(hostname -s) == ip-172-31-17-155 ]] || { echo 'BLOCKED unexpected host/user' >&2; exit 2; }
project=geops-spec02-staging
printf 'OBSERVED_UTC=%s\n' "$(date -u +%FT%TZ)"
declare -A ids
for service in geops-api geops-web geops-db; do
  ids[$service]=$(docker ps -q --filter "label=com.docker.compose.project=$project" --filter "label=com.docker.compose.service=$service")
  [[ ${ids[$service]} =~ ^[0-9a-f]{12,64}$ ]] || { echo "BLOCKED $service container" >&2; exit 2; }
  docker inspect --format "SERVICE=$service health={{.State.Health.Status}} restarts={{.RestartCount}} oom={{.State.OOMKilled}}" "${ids[$service]}"
done
docker stats --no-stream --format 'RESOURCE={{.Name}} cpu={{.CPUPerc}} memory={{.MemUsage}}' \
  "${ids[geops-api]}" "${ids[geops-web]}" "${ids[geops-db]}"
docker exec "${ids[geops-db]}" psql -XAtq -U geops_stage -d geops_dev -c \
  "SELECT 'DB connections='||(SELECT count(*) FROM pg_stat_activity WHERE datname='geops_dev')||
   ' postgis='||PostGIS_Version()||
   ' positions='||(SELECT count(*) FROM position_event)||
   ' receipts='||(SELECT count(*) FROM gps_mixed_batch_receipt)"
docker exec "${ids[geops-db]}" psql -XAtq -U geops_stage -d geops_dev -c \
  "SELECT 'SYNTHETIC devices='||count(*)||
   ' positions='||(SELECT count(*) FROM position_event p WHERE p.device_id IN
      (SELECT id FROM geops_device WHERE display_label='SPEC06-07 staging synthetic'))||
   ' receipts='||(SELECT count(*) FROM gps_mixed_batch_receipt r WHERE r.device_id IN
      (SELECT id FROM geops_device WHERE display_label='SPEC06-07 staging synthetic'))
   FROM geops_device WHERE display_label='SPEC06-07 staging synthetic'"
docker exec "${ids[geops-api]}" node -e \
  "async function check(path,method){const t=performance.now();const r=await fetch('http://127.0.0.1:3500'+path,{method,signal:AbortSignal.timeout(5000)});console.log('HTTP path='+path+' status='+r.status+' latency_ms='+(performance.now()-t).toFixed(1))};Promise.all([check('/health/ready','GET'),check('/v4/device/gps/batches','POST'),check('/v1/admin/catalog-map/sites?limit=1','GET')]).catch(e=>{console.error('HTTP_CHECK_FAIL '+e.name);process.exitCode=1})"
for service in geops-api geops-web; do
  count=$(docker logs --since 2026-12-07T21:10:00Z "${ids[$service]}" 2>&1 | \
    { grep -Eci '"statusCode":(500|503)|status[=: ](500|503)' || true; })
  printf 'HTTP_ERROR_LOG_LINES service=%s count=%s since=2026-12-07T21:10:00Z\n' "$service" "$count"
done
workers=$(docker ps --format '{{.Names}}' | { grep -Eci 'commercial.*worker|worker.*commercial' || true; })
printf 'COMMERCIAL_WORKER_CONTAINERS=%s\n' "$workers"
[[ $workers -eq 0 ]] || exit 2
