#!/usr/bin/env bash
# Read-only inventory for the existing, identified GEOPS staging host.
set -euo pipefail
export LC_ALL=C
project=geops-spec02-staging
host=$(hostname -s)
[[ "$host" == ip-172-31-17-155 ]] || { printf 'unexpected_staging_host\n' >&2; exit 2; }
printf 'observed_utc=%s\nhost=%s\nproject=%s\n' "$(date -u +%FT%TZ)" "$host" "$project"
nproc
awk '/^(MemTotal|MemAvailable|SwapTotal|SwapFree):/{print}' /proc/meminfo
df -PT / /var/lib/docker
lsblk -d -o NAME,TYPE,SIZE,ROTA
if command -v iostat >/dev/null 2>&1; then iostat -dx -y 1 3; fi

docker_read=(docker)
if (( EUID != 0 )); then
  docker_read=(sudo -n docker)
fi
if ! "${docker_read[@]}" ps --filter "label=com.docker.compose.project=$project" --format '{{.Names}}' >/dev/null 2>&1; then
  printf 'inventory_status=BLOCKED\nreason=docker_inventory_privileges_unavailable\n'
  exit 77
fi

"${docker_read[@]}" ps -a --filter "label=com.docker.compose.project=$project" \
  --format '{{.Names}} {{.Image}} {{.Status}} {{.Ports}}'
ids=$("${docker_read[@]}" ps -q --filter "label=com.docker.compose.project=$project")
for id in $ids; do
  "${docker_read[@]}" inspect --format '{{.Name}} cpu_nanos={{.HostConfig.NanoCpus}} memory_bytes={{.HostConfig.Memory}} oom={{.State.OOMKilled}} restarts={{.RestartCount}} {{range $name, $cfg := .NetworkSettings.Networks}}network={{$name}} {{end}}{{range .Mounts}}mount={{.Type}}:{{if eq .Type "volume"}}{{.Name}}{{else}}bind{{end}}:{{.Destination}} {{end}}' "$id"
  "${docker_read[@]}" top "$id" -eo args | awk '/commercial-extra-worker-main|commercial-worker/{n++} END{print "commercial_process_matches=" (n+0)}'
  "${docker_read[@]}" inspect --format '{{json .Config.Env}}' "$id" | python3 -c '
import json, sys
allowed = {"GEOPS_COMMERCIAL_AUTO_EVALUATION": {"lab", "disabled", "off", "false"}, "MDM_ENABLED": {"true", "false"}}
env = dict(entry.split("=", 1) for entry in json.load(sys.stdin) if "=" in entry)
for key, values in allowed.items():
    value = env.get(key)
    print(key + "=" + (value if value in values else "absent" if value is None else "present_value_withheld"))'
done

db=$("${docker_read[@]}" ps -q --filter "label=com.docker.compose.project=$project" --filter 'label=com.docker.compose.service=geops-db')
[[ "$db" =~ ^[0-9a-f]{12,64}$ ]] || { printf 'inventory_status=BLOCKED\nreason=expected_one_staging_database\n'; exit 2; }
"${docker_read[@]}" exec -i -e 'PGOPTIONS=-c default_transaction_read_only=on' "$db" \
  psql -X -v ON_ERROR_STOP=1 -U geops_stage -d geops_dev -At -F '|' <<'SQL'
SELECT current_database(),current_setting('server_version'),PostGIS_Version(),
       current_setting('max_connections'),current_setting('fsync'),current_setting('synchronous_commit');
SELECT version,checksum FROM geops_schema_migrations ORDER BY version;
SELECT 'commercial_queue_table_exists',to_regclass('commercial_extra_visit_job') IS NOT NULL;
SELECT 'SELECT ''queue_state'',state,count(*) FROM commercial_extra_visit_job GROUP BY state ORDER BY state'
  WHERE to_regclass('commercial_extra_visit_job') IS NOT NULL \gexec
SQL
printf 'inventory_status=COLLECTED\nproduction_separation=requires_operator_attestation\n'
