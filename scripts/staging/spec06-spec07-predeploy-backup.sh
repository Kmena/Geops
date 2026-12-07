#!/usr/bin/env bash
# Operator-only staging 0044 backup and isolated restore. No live DB writes.
set -Eeuo pipefail
export LC_ALL=C
umask 077
[[ $(id -u) -eq 0 ]] || { echo 'BLOCKED root required' >&2; exit 1; }
[[ $(hostname -s) == ip-172-31-17-155 ]] || { echo 'BLOCKED unexpected host' >&2; exit 2; }
project=geops-spec02-staging
expected=b98eabec52ff000081619a1c6b36baa0e517c303f64e1e2d6c9f62c251d76e01
backup_root=/var/lib/docker/volumes/geops_spec02_stage_backups/_data
[[ -d $backup_root && ! -L $backup_root ]] || { echo 'BLOCKED backup volume missing' >&2; exit 2; }
[[ $(realpath -e -- "$backup_root") == "$backup_root" ]] || { echo 'BLOCKED backup path mismatch' >&2; exit 2; }
free_kb=$(df -Pk "$backup_root" | awk 'NR==2 {print $4}')
(( free_kb > 2097152 )) || { echo 'BLOCKED insufficient free space' >&2; exit 2; }
db=$(docker ps -q --filter "label=com.docker.compose.project=$project" --filter label=com.docker.compose.service=geops-db)
[[ $db =~ ^[0-9a-f]{12,64}$ ]] || { echo 'BLOCKED expected one staging DB' >&2; exit 2; }
[[ $(docker inspect --format '{{.State.Health.Status}}' "$db") == healthy ]] || { echo 'BLOCKED DB unhealthy' >&2; exit 2; }
run_sql() { docker exec -e 'PGOPTIONS=-c default_transaction_read_only=on' "$db" psql -X -v ON_ERROR_STOP=1 -U geops_stage -d geops_dev -Atq -c "$1"; }
ledger=$(run_sql "SELECT version || '|' || checksum FROM geops_schema_migrations ORDER BY version")
[[ $(printf '%s\n' "$ledger" | wc -l) -eq 44 ]] || { echo 'BLOCKED ledger count' >&2; exit 2; }
[[ $(printf '%s' "$ledger" | sha256sum | awk '{print $1}') == "$expected" ]] || { echo 'BLOCKED ledger hash' >&2; exit 2; }
restore=
cleanup() {
  if [[ -n $restore ]]; then
    docker inspect --format 'RESTORE_CONTAINER oom={{.State.OOMKilled}} exit={{.State.ExitCode}} status={{.State.Status}}' "$restore" 2>/dev/null || true
    docker rm -f "$restore" >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT
stamp=$(date -u +%Y%m%dT%H%M%SZ)
folder=$(mktemp -d "$backup_root/spec06-spec07-pre0046-$stamp-XXXXXXXX")
[[ $(dirname "$folder") == "$backup_root" ]] || { echo 'BLOCKED backup folder' >&2; exit 2; }
# Private ID baselines are retained in the protected backup volume; output shows digests only.
run_sql 'SELECT event_id FROM position_event ORDER BY event_id' > "$folder/position-ids.txt"
run_sql "SELECT device_id || '|' || event_id || '|' || md5(to_jsonb(t)::text) FROM position_event t ORDER BY device_id,event_id" > "$folder/position-rows.txt"
run_sql "SELECT device_id || '|' || batch_id FROM gps_mixed_batch_receipt ORDER BY device_id,batch_id" > "$folder/receipt-ids.txt"
run_sql "SELECT device_id || '|' || batch_id || '|' || md5(to_jsonb(t)::text) FROM gps_mixed_batch_receipt t ORDER BY device_id,batch_id" > "$folder/receipt-rows.txt"
run_sql 'SELECT id FROM geops_device ORDER BY id' > "$folder/device-ids.txt"
run_sql 'SELECT id FROM gps_policy ORDER BY id' > "$folder/policy-ids.txt"
run_sql 'SELECT id FROM commercial_extra_visit_evaluation ORDER BY id' > "$folder/commercial-evaluation-ids.txt"
printf '%s\n' "$ledger" > "$folder/ledger.txt"
dump="$folder/geops-stage-pre0046.dump"
docker exec "$db" pg_dump -U geops_stage -d geops_dev -Fc --no-owner --no-acl > "$dump.partial"
[[ -s "$dump.partial" ]] || { echo 'BLOCKED empty dump' >&2; exit 2; }
mv -- "$dump.partial" "$dump"
sha=$(sha256sum "$dump" | awk '{print $1}')
bytes=$(stat -c %s "$dump")
image=$(docker inspect --format '{{.Image}}' "$db")
restore=geops-spec06-spec07-restore-$(openssl rand -hex 5)
docker run -d --pull=never --network none --name "$restore" --memory=3072m --pids-limit=128 \
  --tmpfs /var/lib/postgresql:rw,size=2048m \
  --mount "type=bind,src=$folder,dst=/backups,readonly" \
  -e POSTGRES_USER=geops_stage -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_DB=postgres "$image" >/dev/null
ready=0
for i in $(seq 1 90); do
  # pg_isready can succeed against the temporary server used by the image
  # entrypoint, which is deliberately stopped before the final server starts.
  # Wait until PID 1 has exec'd the persistent postgres process.
  if [[ $(docker exec "$restore" cat /proc/1/comm 2>/dev/null || true) == postgres ]] && \
     docker exec "$restore" pg_isready -U geops_stage -d postgres >/dev/null 2>&1; then
    ready=1
    break
  fi
  sleep 1
done
(( ready == 1 )) || { echo 'BLOCKED restore DB startup' >&2; exit 2; }
docker exec -u 0 "$restore" pg_restore -l '/backups/geops-stage-pre0046.dump' >/dev/null
docker exec -u 0 "$restore" psql -X -v ON_ERROR_STOP=1 -U geops_stage -d postgres \
  -c 'CREATE DATABASE geops_spec06_spec07_restore TEMPLATE template0' >/dev/null
docker exec -u 0 "$restore" pg_restore --exit-on-error --single-transaction --no-owner --no-acl \
  -U geops_stage -d geops_spec06_spec07_restore '/backups/geops-stage-pre0046.dump' >/dev/null
restored_ledger=$(docker exec -u 0 "$restore" psql -X -v ON_ERROR_STOP=1 -U geops_stage \
  -d geops_spec06_spec07_restore -Atq \
  -c "SELECT version || '|' || checksum FROM geops_schema_migrations ORDER BY version")
[[ $(printf '%s\n' "$restored_ledger" | wc -l) -eq 44 ]] || { echo 'BLOCKED restored ledger count' >&2; exit 2; }
[[ $(printf '%s' "$restored_ledger" | sha256sum | awk '{print $1}') == "$expected" ]] || { echo 'BLOCKED restored ledger hash' >&2; exit 2; }
restored=$(docker exec -u 0 "$restore" psql -X -v ON_ERROR_STOP=1 -U geops_stage \
  -d geops_spec06_spec07_restore -Atq -F '|' -c \
  "SELECT (SELECT count(*) FROM position_event),(SELECT count(*) FROM gps_mixed_batch_receipt),(SELECT count(*) FROM geops_device),(SELECT count(*) FROM gps_policy),(SELECT count(*) FROM commercial_extra_visit_evaluation),PostGIS_Version()")
[[ $(sha256sum "$dump" | awk '{print $1}') == "$sha" ]] || { echo 'BLOCKED dump changed' >&2; exit 2; }
printf 'BACKUP_RESTORE_PASS folder=%s bytes=%s sha256=%s ledger_count=44 ledger_sha256=%s restored=%s observed_utc=%s\n' \
  "$(basename "$folder")" "$bytes" "$sha" "$expected" "$restored" "$(date -u +%FT%TZ)"
for name in position receipt device policy commercial-evaluation; do
  printf 'BASELINE_%s count=%s sha256=%s\n' "$name" "$(wc -l < "$folder/$name-ids.txt")" \
    "$(sha256sum "$folder/$name-ids.txt" | awk '{print $1}')"
done
