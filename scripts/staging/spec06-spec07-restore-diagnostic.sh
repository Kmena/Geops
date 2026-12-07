#!/usr/bin/env bash
# Read-only diagnosis of the isolated staging restore attempt.
set -Eeuo pipefail
export LC_ALL=C
[[ $(id -u) -eq 0 && $(hostname -s) == ip-172-31-17-155 ]] || exit 2
root=/var/lib/docker/volumes/geops_spec02_stage_backups/_data
[[ -d $root && ! -L $root ]] || exit 2
printf 'diagnostic_utc=%s\n' "$(date -u +%FT%TZ)"
df -Pk "$root"
printf 'mem_available_kb=%s\n' "$(awk '/MemAvailable:/ {print $2}' /proc/meminfo)"
for folder in "$root"/spec06-spec07-pre0046-*; do
  [[ -d $folder ]] || continue
  printf 'backup_folder=%s bytes=%s dump_bytes=%s\n' "$(basename "$folder")" \
    "$(du -sb "$folder" | cut -f1)" \
    "$(stat -c %s "$folder/geops-stage-pre0046.dump" 2>/dev/null || printf absent)"
done
printf 'restore_container_count=%s\n' "$(docker ps -aq --filter name=geops-spec06-spec07-restore- | wc -l)"
journalctl -k --since '15 minutes ago' --no-pager 2>/dev/null | \
  grep -Ei 'out of memory|killed process|oom-kill|no space left|memory cgroup' | \
  tail -n 10 || true
