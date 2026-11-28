# W6-R2 — Cierre de preparación de promoción

Fecha: 2026-11-28 UTC. Rama `codex/mdm-diagnostics-wave0`. Fuente de aplicación `809bb0678feaefdbbe8006a1ba05325ccb1ad0a8`; último commit de CI publicado `3a5c5be43905e8875db94bbbc3fc7701c8287da1`. [Run remoto PASS](https://github.com/Kmena/Geops/actions/runs/46164447870); [manifiesto de imágenes](WAVE6-R2-GHCR-RELEASE-MANIFEST.json). No se modificaron API, Web, Android ni SQL después del SHA fuente. Solo se añadió workflow y portabilidad/diagnóstico del runner E2E; diff y fallos resueltos en [CI](WAVE6-R2-CI-EVIDENCE.md).

La aprobación parcial de W6-R1 se registra literalmente: `WAVE6_LAB_ENVIRONMENT_PASS`, `STAGING_READ_ONLY_INVENTORY_PASS`, `STAGING_HEALTH_PASS`, `STAGING_SCHEMA_0040_CONFIRMED`, `STAGING_MIGRATION_PREFIX_COMPATIBILITY_PASS`, `STAGING_404_ROOT_CAUSE_CONFIRMED`, `LOCAL_RELEASE_CANDIDATE_BUILD_PASS`, `SYNTHETIC_BACKUP_RESTORE_PASS`; `STAGING_REAL_BACKUP_RESTORE_BLOCKED`, `MANAGEENGINE_REAL_VALIDATION_BLOCKED`, `APK_INSTALLED_COMPATIBILITY_BLOCKED`, `GPS_BACKGROUND_ROOT_CAUSE_UNCONFIRMED` y `PRODUCTION_READY=NO`.

| Estado solicitado | Resultado | Evidencia/límite |
| --- | --- | --- |
| STAGING_PRIVILEGED_INVENTORY | PASS | Script: servicios healthy, versiones, volumen, redes, recursos, conteos y refs activos comprobados. |
| STAGING_OCI_LABELS_VERIFIED | PASS | Script: refs, digests y revision OCI activos coinciden con el release vigente. |
| STAGING_REAL_MIGRATION_LEDGER_VERIFIED | PASS | Script: 40 filas reales con checksum y `applied_at` comparadas con la candidata. |
| MIGRATION_0041_VALIDATION | PASS | Código, SHA, imagen empaquetada, integración, restore sintético y migración sobre copia real PASS. |
| MIGRATION_0042_VALIDATION | PASS | Ledger 0042, checksums, índices, constraints y triggers comprobados sobre copia real. |
| REMOTE_CI_PASS | PASS | Run 46164447870, validate PASS. |
| GHCR_API_IMAGE_PUBLISHED | PASS | `ghcr.io/kmena/geops-api@sha256:e137e65016dc2c7b8d9130a6d81dae5d9510d422bd3b1e1e955405cefa8662b5`; pull/labels/42 SQL verificados. |
| GHCR_WEB_IMAGE_PUBLISHED | PASS | `ghcr.io/kmena/geops-web@sha256:583058e25cd33cc1ca58e750c7837210580ed1a482c6321a44c62b43c846133f`; pull/labels/bundle verificados. |
| RELEASE_MANIFEST_READY | PARTIAL | Identidad, CI, digests, labels y SQL listos; el JSON inmutable no contiene todavía la evidencia real de backup/restore ni un comando de promoción validado. |
| STAGING_REAL_BACKUP_PASS | PASS | Dump real nuevo de 77,116,771 bytes, SHA-256 y `pg_restore --list` verificados. |
| STAGING_REAL_RESTORE_PASS | PASS | Tercer ensayo AWS: ledger 0040, conteos, identidades y configuraciones coincidentes en copia `network=none`. |
| RESTORED_DATABASE_MIGRATION_PASS | PASS | Tercer ensayo AWS: 0041/0042 aplicadas solo a la copia; ledger 0042, objetos, índices, constraints y triggers verificados. |
| STAGING_PROMOTION_READY | BLOCKED | Falta cerrar reapertura segura con datos restaurados y ensayo del controlador protegido; no hubo promoción. |
| STAGING_PROMOTION_AUTHORIZED | NOT_RUN | Requiere autorización independiente posterior. |
| STAGING_DEPLOYED | NOT_RUN | No se invocó despliegue. |
| MANAGEENGINE_REAL_VALIDATION | BLOCKED | Edición/licencia/tenant/scopes reales pendientes. |
| APK_INSTALLED_COMPATIBILITY | BLOCKED | Versión y certificado de APK **instalada** en Moto G06 pendientes. |
| GPS_BACKGROUND_ROOT_CAUSE | BLOCKED | Sin prueba física discriminante; causa no confirmada. |
| PRODUCTION_READY | BLOCKED | Staging, MDM, APK y GPS físico pendientes; no hay aprobación productiva. |

## Entregables

[Inventario privilegiado](WAVE6-R2-PRIVILEGED-INVENTORY.md), [migraciones](WAVE6-R2-MIGRATION-VALIDATION.md), [CI](WAVE6-R2-CI-EVIDENCE.md), [manifiesto JSON](WAVE6-R2-GHCR-RELEASE-MANIFEST.json), [backup](WAVE6-R2-STAGING-BACKUP.md), [restore](WAVE6-R2-RESTORE-REHEARSAL.md), [plan de promoción y smoke](WAVE6-R2-PROMOTION-PLAN.md), [comandos de operador](WAVE6-R2-OPERATOR-COMMANDS.md) y [SDD actualizado](SDD.md).

El [script único de operador](../../scripts/deploy/simple/spec05_w6r2_operator_rehearsal.py) consolida inventario, comparación de ledger, backup real, restore aislado, migraciones y checks de imágenes. SHA-256 de esta versión: `b1b217b3b6046aa8a71672d9a866b44ec813f8365617409aa9eda9dc348b7431`. El cuarto ensayo AWS conservó esos PASS y confirmó `candidate_safe=false` sin identificar el predicado de la consulta candidata. La versión nueva desglosa cada precondición de reapertura y espera de forma acotada cuando solo hay otra conexión transitoria; no abre el gate si la imagen candidata o cualquier control adicional rechaza la copia. La publicación GHCR no autoriza promoción. `main`, staging operativo, producción, políticas, APK, enrolamiento y motor GPS permanecen sin cambios; Wave 7 no se inicia.

**Evidencia real de restauración:** reporte protegido `/var/lib/geops-spec05-w6r2-evidence/spec05-w6r2-2026112817555754938a3c.json`, SHA-256 comunicado por el operador `b98db7d470b5758bfc5512d53779ba37fd01ae6bb287710b805f07b4eb1f7af6`. Ledger 0040/0042 PASS; 216/216 clientes y sitios, 1327/1327 posiciones, 2/2 dispositivos, instalaciones y bindings MDM; identidades/configuraciones coincidentes. `credentials_quarantined=true`, `network=none`, constraints inválidas 0, índices de diagnóstico/solicitudes/eventos 4/4/2 y triggers inmutables 2. Restore/comparación 13.6 s; migraciones 0.9 s. Limpieza temporal, estado del controlador antes/después y `staging_promoted=false` confirmados.

**Gate de seguridad pendiente:** la ejecución falló en `verifyForReopen`, que devuelve solo booleano y oculta qué predicado falló. El reporte anterior no contiene ese desglose, por lo que **no se puede atribuir aún la causa exacta en AWS**. La [evidencia de laboratorio](../../output/spec05-wave6-r2/local-restore-lab.json) registra tres flujos completos consecutivos en contenedores nuevos: restore 0040, migración 0042, cuarentena, verificación, reapertura autorizada vinculada al epoch, API/Web y proxy Web→API PASS. En el primer ensayo una conexión adicional hizo que la imagen candidata rechazara la reapertura, como exige el contrato. El script nuevo registra gate/epoch/ledger, cuentas de credenciales y concesiones, conexiones por tipo de backend, permisos del gate y estado informativo del marcador de mantenimiento. Un marcador antiguo no es una precondición de `verifyForReopen`; no se altera ni se usa para forzar la apertura. La imagen candidata no mostró incompatibilidad en laboratorio; queda por identificar el predicado específico de la copia real.

Una lectura final de `sudo -n /usr/local/sbin/geops-staging-simple status` tras la publicación confirmó que staging conserva los mismos digests API/Web, 40 migraciones con el mismo hash, gate `open` y tres servicios healthy. El push documental posterior produjo jobs `validate` e `images` **skipped** por el gate de mensaje del workflow; no volvió a publicar imágenes.

## Auditoría de cierre de gates solicitada

El ensayo real comprobó proyecto `geops-spec02-staging`, API/Web/PostGIS saludables, commit `b597c9f52f3f53da5e9d9be0fce43351f9eb4561`, 40 migraciones y checksum de lista `40da2b60308dc0be781afb7aad45029a8b560ef76e979e8e5c178d2d85f8aeaf`. PostgreSQL 18.6/PostGIS 3.6; 2 dispositivos, 2 instalaciones GPS, 1327 posiciones y 1 integración MDM al inicio. Labels OCI activos verificados. El respaldo `geops-stage-20261128T173255Z.dump` quedó protegido, con 77,116,771 bytes, SHA-256 `5a55577f608d232ef055ee7a435d74f660be862b52a738bb6b21e7722a98de5c`, catálogo PASS. La copia real se restauró y migró a 0042; el staging operativo siguió en 0040.

| Gate | Estado | Resultado faltante |
| --- | --- | --- |
| STAGING_REAL_LEDGER_VERIFIED | PASS | 40 filas reales comparadas fila a fila con la candidata. |
| STAGING_ACTIVE_OCI_LABELS_VERIFIED | PASS | IDs/digests/revision de contenedores activos coinciden. |
| STAGING_BACKUP_PASS | PASS | Dump real, fecha, bytes, SHA-256 y catálogo verificados. |
| STAGING_REAL_RESTORE_PASS | PASS | Copia real aislada con ledger 0040, conteos, identidades y configuración coincidentes. |
| STAGING_RESTORED_MIGRATION_0042_PASS | PASS | Copia real en 0042 con checksums, constraints, índices y triggers verificados. |
| candidate_images | PASS | Digests/labels candidatos verificados en AWS; flujo HTTP tras reapertura real aún pendiente. |
| temporary_cleanup | PASS | El cuarto ensayo eliminó sus recursos temporales. |
| controller_read_only_check_before / after | PASS | Estado operativo comprobado antes y después sin despliegue. |
| STAGING_ISOLATED_REOPEN_AND_IMAGE_CHECKS | BLOCKED | Cuarto ensayo: predicados auxiliares verdaderos, candidata falsa; su consulta exacta no se registró. |
| STAGING_OPERATOR_REHEARSAL_PASS | BLOCKED | Controlador protegido fija proyecto, Compose, gate y backups operativos; no se ha demostrado una interfaz segura que apunte a la copia aislada. |
| STAGING_PROMOTION_READY | BLOCKED | Requiere cerrar reapertura/imagen real y compatibilidad del controlador 0040→0042. |
| STAGING_PROMOTION_AUTHORIZED | NOT_RUN | La solicitud de autorización se presentará después de `READY=PASS`. |
| STAGING_DEPLOYED | NOT_RUN | Ninguna promoción operativa ejecutada. |

**Intervención siguiente, retenida:** no ejecutar un quinto ensayo AWS. El [procedimiento de operador](WAVE6-R2-OPERATOR-COMMANDS.md) se conserva como borrador condicionado a resolver o delimitar con evidencia el ensayo del controlador. No genera otro backup ni cambia staging. `STAGING_OPERATOR_REHEARSAL_PASS` y `STAGING_PROMOTION_READY` siguen BLOCKED; `STAGING_PROMOTION_AUTHORIZED` y `STAGING_DEPLOYED` NOT_RUN.

## Cuarto ensayo AWS y marcador histórico

El operador comunicó el reporte protegido `/var/lib/geops-spec05-w6r2-evidence/spec05-w6r2-202611281854120a5b99f0.json`, SHA-256 `8ae4bd1c33422b7ef19a3c9cb87453a9e08d0ce5431351a25e095acda21022b8`. Conserva PASS reales para OCI activo, ledger, backup, restore 0040, migración 0042, imágenes por digest, limpieza y estado del controlador antes/después. El bloqueo sigue siendo `ISOLATED_REOPEN_SAFETY_FAILED`; `candidate_safe=false` en seis intentos, aunque el diagnóstico auxiliar registró `failed=[]` y `other_connections_zero=true`. La hipótesis de conexión concurrente no explica ese reporte.

El módulo `restore-gate.js` se leyó **dentro del digest candidato aprobado**. `verifyForReopen` exige gate cerrado, ledger listo, epoch y cuarentena, estados revocados y cero conexiones adicionales; **no consulta** `geops_maintenance_marker`. El marcador sí vincula epoch, nonce y OID en `verifyMaintenance` y en `gateAllowsTraffic` cuando el gate abierto lleva nonce. Por ello `maintenance_marker_current_binding=false` es contexto de una copia histórica, no un predicado omitido de `verifyForReopen`. El reporte anterior no expone la fila ni una excepción de la consulta ejecutada por la candidata, así que la causa exacta de `candidate_safe=false` en AWS permanece indeterminada. No se modifica ni se vuelve a vincular el marcador antiguo.

El [laboratorio histórico](../../output/spec05-wave6-r2/local-restore-lab.json) pasó tres ciclos consecutivos nuevos con PostgreSQL 18.6/PostGIS 3.6 y `network=none`: 0040 con dispositivos, bindings, integración, credenciales y sesiones sintéticas; marcador y gate de origen generados por las imágenes oficiales 0040; dump/restore con OID distinto; rechazo del gate antiguo; migraciones 0041/0042; cuarentena; verificación y reapertura oficiales; API/Web y proxy. Los tres ciclos registran `historical_marker_restored_unbound=PASS`, `historical_source_gate_rejected=PASS` y `candidate_predicate_consistency=PASS`. El primero también rechaza una conexión adicional. Son resultados sintéticos, no elevan el gate AWS.

El script nuevo observa la **misma consulta** que ejecuta `verifyForReopen` en la imagen candidata y registra cada predicado como booleano, SQLSTATE sanitizado si hay error y el resultado candidato. El marcador histórico queda en `context`; `failed` contiene solo condiciones obligatorias. Un resultado candidato falso sin una conexión adicional identificada bloquea de inmediato; el único reintento acotado exige autorización y `other_connections_zero=false`. El ensayo del controlador mantiene el bloqueo descrito en el [plan de promoción](WAVE6-R2-PROMOTION-PLAN.md): copia byte a byte en VM descartable con daemon Docker independiente, sin acceso al host, pendiente de validación con el controlador completo. No se solicita otro intento AWS ni promoción.
