# W6-R2 — Respaldo real de staging

**STAGING_BACKUP_PASS = PASS.** El ensayo real `20261128173251e4db9130` ejecutó el backup protegido y verificó el dump nuevo. El fallo posterior de restauración no invalida la integridad comprobada del archivo.

El [script único de operador](../../scripts/deploy/simple/spec05_w6r2_operator_rehearsal.py) verifica espacio libre, proyecto Compose, DB/volumen efectivos y procedimiento vigente antes de llamar al `backup(api, web)` del controlador protegido, que invoca `geops-backup` con `--profile maintenance --no-deps`. El script existente [`infrastructure/staging/backup.sh`](../../infrastructure/staging/backup.sh) ejecuta `pg_dump -Fc` con contraseña desde secreto montado, `umask 077`, guarda en el volumen `stage_backups` y crea `.sha256`. No introducir contraseña en shell ni chat. Se conserva el dump en el volumen protegido; el reporte privado registra tamaño, fecha UTC, SHA-256 y resultado de `pg_restore --list`.

Se leyeron **solo los archivos de código** en `/opt/geops-staging`: `backup.sh` SHA-256 `b6784af0ac4c6180e65b981a963b33ea79d2f4902ace966c2c23e99b02f6ef6f` y `compose.staging.yaml` SHA-256 `165865879bd3037c03ca4b033f3ea1a9ad283d45ae4c43439e7163adcf6248f4`; ambos coinciden byte a byte con este checkout. El servicio `geops-backup` usa `postgis/postgis:18-3.6`, secreto `db_password`, red `stage_db` y volumen `stage_backups`. El controlador construye el entorno de Compose en memoria mediante `environment(api, web)` a partir de los secretos protegidos existentes; no hay env-file que proporcionar.

| Metadato requerido | Valor |
| --- | --- |
| Fecha/hora UTC, operador y ubicación protegida | `2026-11-28T17:33:11Z`; operador `abi`; volumen `geops_spec02_stage_backups` |
| Archivo dump, tamaño y SHA-256 | `geops-stage-20261128T173255Z.dump`; 77,116,771 bytes; `5a55577f608d232ef055ee7a435d74f660be862b52a738bb6b21e7722a98de5c` |
| `pg_restore --list` y verificación de checksum | PASS en reporte de operador |
| PostgreSQL, PostGIS, esquema 0040 y ledger | 18.6 / 3.6; 40 filas/checksums PASS antes de backup |
| Compose/proxy efectivos, volumen DB y backups | Configuración de backup Compose PASS; volúmenes `geops_spec02_stage_pgdata` y `geops_spec02_stage_backups`; proxy externo no ensayado |
| Digests API/Web/DB activos | Refs/labels API y Web PASS en [cierre](WAVE6-R2-CLOSEOUT.md); PostGIS `postgis/postgis:18-3.6` |

No guardar dump, secretos, coordenadas ni datos de personas en este repositorio. Un hash y `pg_restore --list` prueban integridad del archivo, no recuperabilidad funcional: el primer ensayo de [restauración aislada](WAVE6-R2-RESTORE-REHEARSAL.md) falló. La reanudación usa **este mismo dump** y no repite el backup.
