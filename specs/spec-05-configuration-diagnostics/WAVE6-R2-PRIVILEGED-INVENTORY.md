# W6-R2 — Inventario privilegiado de staging

**Inventario privilegiado y ledger real verificados: PASS.** El ensayo `20261128173251e4db9130` leyó el estado activo mediante Docker/DB con sudo de `abi` y confirmó proyecto, salud, digests/labels OCI y las 40 filas reales con checksum y `applied_at` coincidentes con la candidata. No se alteraron permisos, servicios ni base operativa. La restauración aislada posterior falló y se documenta por separado.

Datos informados: proyecto `geops-spec02-staging`, API/Web/PostGIS saludables, commit activo `b597c9f52f3f53da5e9d9be0fce43351f9eb4561`, 40 migraciones, PostgreSQL 18.6/PostGIS 3.6, `geops_dev` 189 MB, RAM disponible 6.4 GiB, disco disponible 9.7 GB, 2 dispositivos, 2 instalaciones GPS, 1327 posiciones y 1 integración MDM. Labels OCI activos confirmados por el operador. Controlador `/opt/geops-simple/staging.py`, wrapper `/usr/local/sbin/geops-staging-simple`, Compose `/opt/geops-simple/bundle/infrastructure/compose`, servicio `geops-backup`, perfil `maintenance`, volumen `geops_spec02_stage_backups` y script `/opt/geops-simple/bundle/infrastructure/staging/backup.sh`.

| Dato | Evidencia real | Estado |
| --- | --- | --- |
| Proyecto Compose | `geops-spec02-staging` por controlador y labels de contenedores | PASS |
| API activa | `ghcr.io/kmena/geops-api@sha256:dbf7ec20aa4900a4bdf8487684dda7aeac0c95c99aaa1968770deeffe8f5125f`; revision OCI `b597c9f52f3f53da5e9d9be0fce43351f9eb4561` | PASS |
| Web activa | `ghcr.io/kmena/geops-web@sha256:9098f2162c06ebf9d9eedf4d5a5eb9037a4c62129c21322f437230ea592b90a0`; misma revision OCI | PASS |
| DB | `postgis/postgis:18-3.6`, healthy; PostgreSQL 18.6/PostGIS 3.6; 198,293,183 bytes; volumen `geops_spec02_stage_pgdata` | PASS |
| Ledger | 40 filas; hash de lista `40da2b60308dc0be781afb7aad45029a8b560ef76e979e8e5c178d2d85f8aeaf`; checksums fila a fila iguales | PASS |

La [reanudación única](WAVE6-R2-OPERATOR-COMMANDS.md) usa el mismo dump y genera otro reporte sanitizado; no compartir `docker inspect .Config.Env`, secretos, dump, tokens, coordenadas ni identificadores personales. `STAGING_REAL_LEDGER_VERIFIED` y `STAGING_ACTIVE_OCI_LABELS_VERIFIED` están PASS; no se repiten ensayos ya válidos fuera de las comprobaciones de preflight necesarias para proteger la restauración.
