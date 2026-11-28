# W6-R2 — Cierre de preparación de promoción

Fecha: 2026-11-28 UTC. Rama `codex/mdm-diagnostics-wave0`. Fuente de aplicación `809bb0678feaefdbbe8006a1ba05325ccb1ad0a8`; último commit de CI publicado `3a5c5be43905e8875db94bbbc3fc7701c8287da1`. [Run remoto PASS](https://github.com/Kmena/Geops/actions/runs/46164447870); [manifiesto de imágenes](WAVE6-R2-GHCR-RELEASE-MANIFEST.json). No se modificaron API, Web, Android ni SQL después del SHA fuente. Solo se añadió workflow y portabilidad/diagnóstico del runner E2E; diff y fallos resueltos en [CI](WAVE6-R2-CI-EVIDENCE.md).

La aprobación parcial de W6-R1 se registra literalmente: `WAVE6_LAB_ENVIRONMENT_PASS`, `STAGING_READ_ONLY_INVENTORY_PASS`, `STAGING_HEALTH_PASS`, `STAGING_SCHEMA_0040_CONFIRMED`, `STAGING_MIGRATION_PREFIX_COMPATIBILITY_PASS`, `STAGING_404_ROOT_CAUSE_CONFIRMED`, `LOCAL_RELEASE_CANDIDATE_BUILD_PASS`, `SYNTHETIC_BACKUP_RESTORE_PASS`; `STAGING_REAL_BACKUP_RESTORE_BLOCKED`, `MANAGEENGINE_REAL_VALIDATION_BLOCKED`, `APK_INSTALLED_COMPATIBILITY_BLOCKED`, `GPS_BACKGROUND_ROOT_CAUSE_UNCONFIRMED` y `PRODUCTION_READY=NO`.

| Estado solicitado | Resultado | Evidencia/límite |
| --- | --- | --- |
| STAGING_PRIVILEGED_INVENTORY | PASS | Script: servicios healthy, versiones, volumen, redes, recursos, conteos y refs activos comprobados. |
| STAGING_OCI_LABELS_VERIFIED | PASS | Script: refs, digests y revision OCI activos coinciden con el release vigente. |
| STAGING_REAL_MIGRATION_LEDGER_VERIFIED | PASS | Script: 40 filas reales con checksum y `applied_at` comparadas con la candidata. |
| MIGRATION_0041_VALIDATION | PARTIAL | Código, SHA, imagen empaquetada, integración y restore sintético PASS; restore real pendiente. |
| MIGRATION_0042_VALIDATION | PARTIAL | Código, SHA, imagen empaquetada, integración y restore sintético PASS; restore real pendiente. |
| REMOTE_CI_PASS | PASS | Run 46164447870, validate PASS. |
| GHCR_API_IMAGE_PUBLISHED | PASS | `ghcr.io/kmena/geops-api@sha256:e137e65016dc2c7b8d9130a6d81dae5d9510d422bd3b1e1e955405cefa8662b5`; pull/labels/42 SQL verificados. |
| GHCR_WEB_IMAGE_PUBLISHED | PASS | `ghcr.io/kmena/geops-web@sha256:583058e25cd33cc1ca58e750c7837210580ed1a482c6321a44c62b43c846133f`; pull/labels/bundle verificados. |
| RELEASE_MANIFEST_READY | PARTIAL | Identidad, CI, digests, labels y SQL listos; campos backup/restore reales nulos y comando de promoción sin validar. |
| STAGING_REAL_BACKUP_PASS | PASS | Dump real nuevo de 77,116,771 bytes, SHA-256 y `pg_restore --list` verificados. |
| STAGING_REAL_RESTORE_PASS | BLOCKED | Dos intentos reales fallaron al conectar `pg_restore`; carrera de readiness reproducida y corregida solo en laboratorio. |
| RESTORED_DATABASE_MIGRATION_PASS | BLOCKED | 0040→0042 solo PASS con fixture sintética; datos reales pendientes. |
| STAGING_PROMOTION_READY | BLOCKED | Inventario, ledger y backup PASS; faltan restore/migración reales y ensayo del controlador. |
| STAGING_PROMOTION_AUTHORIZED | NOT_RUN | Requiere autorización independiente posterior. |
| STAGING_DEPLOYED | NOT_RUN | No se invocó despliegue. |
| MANAGEENGINE_REAL_VALIDATION | BLOCKED | Edición/licencia/tenant/scopes reales pendientes. |
| APK_INSTALLED_COMPATIBILITY | BLOCKED | Versión y certificado de APK **instalada** en Moto G06 pendientes. |
| GPS_BACKGROUND_ROOT_CAUSE | BLOCKED | Sin prueba física discriminante; causa no confirmada. |
| PRODUCTION_READY | BLOCKED | Staging, MDM, APK y GPS físico pendientes; no hay aprobación productiva. |

## Entregables

[Inventario privilegiado](WAVE6-R2-PRIVILEGED-INVENTORY.md), [migraciones](WAVE6-R2-MIGRATION-VALIDATION.md), [CI](WAVE6-R2-CI-EVIDENCE.md), [manifiesto JSON](WAVE6-R2-GHCR-RELEASE-MANIFEST.json), [backup](WAVE6-R2-STAGING-BACKUP.md), [restore](WAVE6-R2-RESTORE-REHEARSAL.md), [plan de promoción y smoke](WAVE6-R2-PROMOTION-PLAN.md), [comandos de operador](WAVE6-R2-OPERATOR-COMMANDS.md) y [SDD actualizado](SDD.md).

El [script único de operador](../../scripts/deploy/simple/spec05_w6r2_operator_rehearsal.py) consolida inventario, comparación de ledger, backup real, restore aislado, migraciones y checks de imágenes. SHA-256 de la versión corregida: `3f7a1d07daee0c5a27926deb94e31a3fa531dd6d2443f1482abae4bfc0005cc8`. El primer ensayo (`20261128173251e4db9130`) verificó inventario, ledger y backup; la restauración aislada falló. El segundo ensayo (`2026112817415193a3dd1b`) reutilizó el mismo dump y volvió a fallar con categoría `CONNECTION`, sin línea `ERROR` en stderr. La corrección espera al PostgreSQL definitivo y verifica `pg_isready`/`SELECT 1` por el mismo socket, usuario y base usados por `pg_restore`. La publicación GHCR no autoriza promoción. `main`, staging operativo, producción, políticas, APK, enrolamiento y motor GPS permanecen sin cambios; Wave 7 no se inicia.

**Causa reproducida en laboratorio:** el `pg_isready -U postgres` anterior aceptó el servidor temporal durante una inicialización de 8 segundos, antes de que PID 1 pasara al postmaster definitivo. `createdb` podía ejecutarse en esa ventana y la conexión posterior de `pg_restore` fallar cuando el servidor temporal se cerraba. El stderr bruto de AWS no se conservó, así que la coincidencia exacta de ese mensaje remoto no está demostrada. La [evidencia de la carrera](../../output/spec05-wave6-r2/readiness-race.json) y [tres restores sintéticos consecutivos](../../output/spec05-wave6-r2/local-restore-lab.json) muestran la falla del criterio anterior y el funcionamiento del criterio corregido con PostgreSQL 18.6, PostGIS 3.6, `network=none`, backup solo lectura, socket Unix, ledger 0040 y migraciones 0041/0042 hasta 0042. Estas pruebas no elevan el gate de restore **real** a PASS.

Una lectura final de `sudo -n /usr/local/sbin/geops-staging-simple status` tras la publicación confirmó que staging conserva los mismos digests API/Web, 40 migraciones con el mismo hash, gate `open` y tres servicios healthy. El push documental posterior produjo jobs `validate` e `images` **skipped** por el gate de mensaje del workflow; no volvió a publicar imágenes.

## Auditoría de cierre de gates solicitada

El ensayo real comprobó proyecto `geops-spec02-staging`, API/Web/PostGIS saludables, commit `b597c9f52f3f53da5e9d9be0fce43351f9eb4561`, 40 migraciones y checksum de lista `40da2b60308dc0be781afb7aad45029a8b560ef76e979e8e5c178d2d85f8aeaf`. PostgreSQL 18.6/PostGIS 3.6; 2 dispositivos, 2 instalaciones GPS, 1327 posiciones y 1 integración MDM al inicio. Labels OCI activos verificados. El respaldo `geops-stage-20261128T173255Z.dump` quedó protegido, con 77,116,771 bytes, SHA-256 `5a55577f608d232ef055ee7a435d74f660be862b52a738bb6b21e7722a98de5c`, catálogo PASS. Limpieza temporal y estado final del controlador PASS. La restauración real falló antes de validar ledger 0040 en la copia; el mecanismo de carrera de arranque fue confirmado en laboratorio, pero el stderr remoto original no permite demostrar que fue la única causa.

| Gate | Estado | Resultado faltante |
| --- | --- | --- |
| STAGING_REAL_LEDGER_VERIFIED | PASS | 40 filas reales comparadas fila a fila con la candidata. |
| STAGING_ACTIVE_OCI_LABELS_VERIFIED | PASS | IDs/digests/revision de contenedores activos coinciden. |
| STAGING_BACKUP_PASS | PASS | Dump real, fecha, bytes, SHA-256 y catálogo verificados. |
| STAGING_REAL_RESTORE_PASS | BLOCKED | `pg_restore` falló en copia `--network none`; corrección validada localmente, reintento real sobre el mismo dump pendiente. |
| STAGING_RESTORED_MIGRATION_0042_PASS | BLOCKED | Aplicar 0041/0042 solo a esa copia; ledger 42, objetos SQL y funcionalidad con ambos digests candidatos. |
| STAGING_OPERATOR_REHEARSAL_PASS | BLOCKED | Interfaz/runbook protegido y ensayo 0040→0042 sobre copia, con gate, backup, health, smoke y recuperación. |
| STAGING_PROMOTION_READY | BLOCKED | Depende de restore, migración y ensayo del controlador aún pendientes. |
| STAGING_PROMOTION_AUTHORIZED | NOT_RUN | La solicitud de autorización se presentará después de `READY=PASS`. |
| STAGING_DEPLOYED | NOT_RUN | Ninguna promoción operativa ejecutada. |

**Única intervención requerida:** el operador `abi` revisa y ejecuta el [script validado en laboratorio](WAVE6-R2-OPERATOR-COMMANDS.md) con sudo y el nombre/SHA del dump ya verificado. No genera otro backup; vuelve a validar su integridad y ensaya la restauración aislada. Si falla, registra exit code y una línea de conexión sanitizada incluso sin la palabra `ERROR`. `STAGING_REAL_RESTORE_PASS`, `STAGING_RESTORED_MIGRATION_0042_PASS`, `STAGING_OPERATOR_REHEARSAL_PASS` y `STAGING_PROMOTION_READY` permanecen BLOCKED hasta evidencia real. `STAGING_PROMOTION_AUTHORIZED` y `STAGING_DEPLOYED` permanecen NOT_RUN.
