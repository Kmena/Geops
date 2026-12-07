# W7-A-R1 · Respaldo fresco de staging

**`FRESH_BACKUP_VALIDATION=BLOCKED`.** El aislamiento efectivo y el acceso Docker privilegiado siguen pendientes. La lectura del controlador tampoco acredita la existencia, vigencia o restaurabilidad de un respaldo. El dump de laboratorio pertenece exclusivamente a una base sintética y se registra por separado. [Aislamiento](w7-a-r1-staging-isolation.md) · [Respaldo del ensayo](w7-a-r1-recovery-lab-report.md).

Después de verificar el aislamiento, el espacio y una ventana aprobada de I/O, el operador podrá utilizar el procedimiento de backup protegido ya instalado. El siguiente bloque fija un equivalente de solo lectura para PostgreSQL, bajo una sesión privilegiada autorizada, y escribe el artefacto en un directorio ya aprobado por el operador. Mantener el dump y el detalle restringido. Compartir exclusivamente el identificador, bytes, checksum, ledger, fecha y resultados sanitizados.

```bash
set -eu
umask 077
project=geops-spec02-staging
db=$(docker ps -q --filter "label=com.docker.compose.project=$project" \
  --filter label=com.docker.compose.service=geops-db)
test "$(printf '%s\n' "$db" | grep -c .)" -eq 1
# GEOPS_APPROVED_BACKUP_DIR identifica la ubicación protegida ya aprobada.
test -d "${GEOPS_APPROVED_BACKUP_DIR:?directorio protegido obligatorio}"
test "$(realpath -e -- "$GEOPS_APPROVED_BACKUP_DIR")" = "$GEOPS_APPROVED_BACKUP_DIR"
dir=$(mktemp -d "$GEOPS_APPROVED_BACKUP_DIR/geops-stage-$(date -u +%Y%m%dT%H%M%SZ)-XXXXXXXX")
dump="$dir/geops-0042.dump"
docker exec -e 'PGOPTIONS=-c default_transaction_read_only=on' "$db" \
  psql -X -U geops_stage -d geops_dev -At -F '|' -v ON_ERROR_STOP=1 \
  -c 'SELECT version,checksum FROM geops_schema_migrations ORDER BY version' > "$dir/ledger.txt"
test "$(wc -l < "$dir/ledger.txt")" -eq 42
docker exec "$db" pg_dump -U geops_stage -d geops_dev -Fc --no-owner --no-acl > "$dump"
docker exec -i "$db" pg_restore -l < "$dump" > "$dir/catalog.txt"
sha256sum "$dump" "$dir/ledger.txt" > "$dir/sha256.txt"
date -u +%FT%TZ
basename "$dir"
stat -c '%s bytes' "$dump"
sha256sum "$dump" | cut -d ' ' -f 1
```

En un PostGIS descartable y aislado, verificar el SHA-256 antes y después de `pg_restore --exit-on-error --single-transaction --no-owner --no-acl -d "$DB_DESCARTABLE" "$dump"`. Validar el ledger y las invariantes de identidad, relaciones, posiciones y recibos contra el mismo punto consistente del respaldo. No usar conteos tomados de staging mientras lleguen escrituras como igualdad exacta del dump. Registrar tamaño, duración, resultado del ensayo y destino aislado. Antes de una promoción futura confirmar vigencia y aptitud del respaldo o regenerarlo. La restauración de un dump previo sobre la base de servicio queda fuera del mecanismo automático de recuperación.
