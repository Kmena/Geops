#!/usr/bin/env bash
# Operator-only ID and immutable-row reconciliation against protected predeploy baselines.
set -Eeuo pipefail
export LC_ALL=C
umask 077
[[ $(id -u) -eq 0 ]] || { echo 'BLOCKED root required' >&2; exit 1; }
[[ $(hostname -s) == ip-172-31-17-155 ]] || { echo 'BLOCKED unexpected host' >&2; exit 2; }
[[ ${1:-} =~ ^spec06-spec07-pre0046-[0-9]{8}T[0-9]{6}Z-[A-Za-z0-9]{8}$ ]] || { echo 'BLOCKED backup folder name' >&2; exit 2; }
root=/var/lib/docker/volumes/geops_spec02_stage_backups/_data
folder="$root/$1"
[[ -d $folder && ! -L $folder && $(realpath -e -- "$folder") == "$folder" ]] || { echo 'BLOCKED backup folder path' >&2; exit 2; }
project=geops-spec02-staging
expected=a82c1f0e9652a9de6bebf1fb7c81f36fb3b3d95a640d207897f98c19b2a89112
db=$(docker ps -q --filter "label=com.docker.compose.project=$project" --filter label=com.docker.compose.service=geops-db)
[[ $db =~ ^[0-9a-f]{12,64}$ ]] || { echo 'BLOCKED expected one staging DB' >&2; exit 2; }
run_sql() { docker exec -e 'PGOPTIONS=-c default_transaction_read_only=on' "$db" psql -X -v ON_ERROR_STOP=1 -U geops_stage -d geops_dev -Atq -c "$1"; }
ledger=$(run_sql "SELECT version || '|' || checksum FROM geops_schema_migrations ORDER BY version")
[[ $(printf '%s\n' "$ledger" | wc -l) -eq 46 ]] || { echo 'BLOCKED ledger count' >&2; exit 2; }
[[ $(printf '%s' "$ledger" | sha256sum | awk '{print $1}') == "$expected" ]] || { echo 'BLOCKED ledger hash' >&2; exit 2; }
compare() {
  local name=$1 sql=$2 baseline="$folder/$1.txt" current="$folder/post-$1.txt" missing added before after
  [[ -f $baseline && ! -L $baseline ]] || { echo "BLOCKED baseline $name missing" >&2; exit 2; }
  run_sql "$sql" > "$current"
  before=$(wc -l < "$baseline")
  after=$(wc -l < "$current")
  missing=$(comm -23 "$baseline" "$current" | wc -l)
  added=$(comm -13 "$baseline" "$current" | wc -l)
  printf 'INTEGRITY_%s baseline=%s current=%s missing=%s new_or_changed=%s baseline_sha256=%s current_sha256=%s\n' \
    "$name" "$before" "$after" "$missing" "$added" \
    "$(sha256sum "$baseline" | awk '{print $1}')" "$(sha256sum "$current" | awk '{print $1}')"
  (( missing == 0 )) || { echo "BLOCKED $name missing_or_changed" >&2; exit 2; }
}
compare position-ids 'SELECT event_id FROM position_event ORDER BY event_id'
compare position-rows "SELECT device_id || '|' || event_id || '|' || md5(to_jsonb(t)::text) FROM position_event t ORDER BY device_id,event_id"
compare receipt-ids "SELECT device_id || '|' || batch_id FROM gps_mixed_batch_receipt ORDER BY device_id,batch_id"
compare receipt-rows "SELECT device_id || '|' || batch_id || '|' || md5(to_jsonb(t)::text) FROM gps_mixed_batch_receipt t ORDER BY device_id,batch_id"
compare device-ids 'SELECT id FROM geops_device ORDER BY id'
compare policy-ids 'SELECT id FROM gps_policy ORDER BY id'
compare commercial-evaluation-ids 'SELECT id FROM commercial_extra_visit_evaluation ORDER BY id'
compact=$(run_sql 'SELECT count(*) FROM gps_compact_commercial_evidence')
printf 'INTEGRITY_PASS ledger_count=46 ledger_sha256=%s compact_evidence_count=%s observed_utc=%s\n' "$expected" "$compact" "$(date -u +%FT%TZ)"
