# Despliegue integrado de staging · registro de ejecución

Estado final: `GEOPS_INTEGRATED_STAGING_DEPLOY_PARTIAL`. **El despliegue técnico y GPS v4 autenticado pasaron.** La validación interactiva del mapa comercial en una sesión autenticada de staging y la recepción física posterior de ambos flavors quedan pendientes. `VERSION_CODE_17_AUTHORIZED=YES`; la APK no forma parte de esta operación.

Rama `codex/spec06-spec07-staging-release`; commit de preparación `1d5548f9c55dc4463df309c72872f5234c8eefc6`; código funcional y label OCI de la candidata `37d54b384c2d2aeb23c17a5dac34538092e958ae`. Se repitió el ensayo de recuperación 0046 con Web v4 emparejada y replay de ACK v3 en el puente v4: `PASS_LAB`, RPO de posiciones aceptadas 0, gate reabierto y candidata reinstalada sobre la misma base.

## Publicación y verificación

El escaneo de fuente `npm run security:scan` pasó. Se exportaron las cuatro imágenes a un tar temporal y se inspeccionaron **37 capas, 11.096 archivos y 4.370 archivos de aplicación**. No se hallaron rutas de `.env`, claves privadas, keystores, dumps ni patrones de tokens/llaves en esas capas; tampoco en instrucciones de historial Docker. Cuatro source maps con `sourcesContent` pertenecen exclusivamente a `cookie` y `leaflet` bajo `node_modules`. El tar temporal fue eliminado. Los cinco tags nuevos de release se comprobaron ausentes antes del push; no se modificaron tags existentes ni visibilidad del paquete.

| Rol | Referencia GHCR definitiva | ID de configuración validado |
| --- | --- | --- |
| API integrada | `ghcr.io/kmena/geops-api@sha256:b21defa512b4f50a230ca53a1b8956d906af5997a20a659117b416a042b0a60c` | `sha256:feff2c3f91077b0c59737bc49839caa1df8c43b21412e6b97b865fc7eafc4d11` |
| Web integrada | `ghcr.io/kmena/geops-web@sha256:232c6b13409c1b96fdb69e06f6e540d3fd829bef7670151cbe9a8de26d8e2b65` | `sha256:0b977b561ec6d07b3c394c2d423e5598670c167bbadd274e392c40c37aa68717` |
| Puente API legacy 0046 | `ghcr.io/kmena/geops-api@sha256:8961a9e242b807e6b6908559a29bb9bf31a67e390400e5b0a170315491c13e3b` | `sha256:5c0262f625a80f4fed33528aea9f5df4093c85a8b2c7002cd79b98d7fa43b9bd` |
| Fallback API v4 0046 | `ghcr.io/kmena/geops-api@sha256:8930ad164330d72a1c6f3ed0f1146093413113bab0a5edebaf96ab06c5c2b1f2` | `sha256:ff8fb5cfba5551745cd532f47099897c2c8c591babbe501fe9440b4ea7794d1e` |
| Web de recuperación ya publicada | `ghcr.io/kmena/geops-web@sha256:eb76866544550c61e083ab2ccdc33b59d8fcc890480fcc066db8dbf49680bfe0` | `sha256:96712f9161027f651d0befed79094befd48829e80925bfcb0b91b7b1ccaf45be` |
| Web fallback v4 | `ghcr.io/kmena/geops-web@sha256:ef59cf4d857cbed0b918f01f9b3ad18f55a52d7821f2bccf5f3773d0e875cf08` | `sha256:966b00083137497921acde21e449b08d35a8f11278eb504083d72742e3ce947b` |

Los tags publicados y los manifiestos por digest se leyeron desde GHCR; cada `config.digest` coincide con el ID local inspeccionado. Desde el host de staging, una consulta anónima de solo lectura resolvió **las seis referencias por digest exacto**. La Web legacy se reutiliza del plan actual de staging tras verificar la misma configuración. La Web v4 adicional se construyó desde `481b017`, pasó inspección de sus 11 capas sin rutas o patrones sensibles y smoke HTTP 200 en loopback con el alias Nginx requerido; se publicó bajo tag nuevo y staging resolvió su digest.

[Manifiesto definitivo](operator-manifest.json) · [Puente legacy](recovery-legacy-manifest.json) · [Fallback v4](recovery-v4-manifest.json) · [Inventario de recuperación](recovery-artifacts.json). El manifiesto contiene los seis campos principales del controlador, 46 entradas de migración y un séptimo campo `recovery` con el manifiesto completo del puente v4. El controlador instalado exige ese campo para cambiar el esquema y verifica que el puente tenga el mismo ledger, `promotionCommit` y un API distinto. `commit` y `promotionCommit` principales señalan 37d54b3, el SHA funcional y label OCI verificado; el commit documental 1d5548f queda registrado aparte.

## Preflight observado

Última lectura `geops-staging-simple status/check`: staging mantiene commit `57e62fddab0de45a8378e362d9c49802c59e85f7`, esquema **0044**, ledger SHA-256 `b98eabec52ff000081619a1c6b36baa0e517c303f64e1e2d6c9f62c251d76e01`, gate abierto y API/Web/PostGIS healthy. El prefijo 0001–0044 de la candidata coincide con ese hash. El controlador reporta respaldo y plan de recuperación del despliegue anterior, pero no sustituye un respaldo nuevo y ensayado para 0044→0046.

El operador ejecutó el inventario de solo lectura a las `2026-12-07T20:52:47Z`: solo aparecen API, Web y DB del proyecto `geops-spec02-staging`, todos healthy; el worker comercial registró **0 coincidencias** en los tres contenedores y no se observó OOM ni reinicios. Se observaron redes y volúmenes con nombres de staging, PostgreSQL 18.6/PostGIS 3.6, `fsync=on`, `synchronous_commit=on`, ledger 0044 fila por fila y unos 8,5 GiB libres. El propietario confirmó que staging no comparte base, volúmenes, red, cola ni credenciales con producción. La cuenta SSH de Codex no dispone de `sudo -n docker`; los scripts de solo lectura privilegiada los ejecutó el operador sin revelar su contraseña.

El [script de respaldo 0044](../../../scripts/staging/spec06-spec07-predeploy-backup.sh) generó el dump `spec06-spec07-pre0046-20261207T210804Z-7639TnOf/geops-stage-pre0046.dump` en el volumen protegido existente. SHA-256 `081f2c715113c5375b3801d72c72513cabb6e641585fc12635f5b4d5c32d324c`, 83.907.758 bytes. La restauración aislada con `--network none` pasó a las `2026-12-07T21:08:26Z`: ledger 0044 exacto, PostGIS 3.6, 8.993 posiciones, 1.431 recibos, dos dispositivos y dos políticas. Las dos primeras restauraciones aisladas se cortaron durante el apagado del servidor temporal de inicialización de PostGIS; `oom=false`. El script espera ahora a que PID 1 sea el PostgreSQL definitivo. El controlador produjo además su respaldo verificado durante `deploy`.

El controlador instalado selecciona imágenes fuente si el ledger aún está en 0044 y el puente v4 fijado si ya llegó a 0046; verifica imágenes, migraciones, gate, salud, identidad de DB y worker apagado. No reutiliza imágenes 0044 contra esquema 0046. La recuperación real **no fue necesaria**. El ensayo local con el puente v4, incluida la Web del mismo commit y replay v3, pasó `PASS_LAB` con RPO de posiciones 0.

## Despliegue y comprobación posterior

El mecanismo `geops-staging-simple deploy` terminó con `deployment.success` a las `2026-12-07T21:10:00Z`. Aplicó únicamente 0045 y 0046 a la misma base, reabrió el gate y activó los digests API/Web del manifiesto. La lectura posterior confirmó commit funcional `37d54b384c2d2aeb23c17a5dac34538092e958ae`, ledger 46 con SHA-256 `a82c1f0e9652a9de6bebf1fb7c81f36fb3b3d95a640d207897f98c19b2a89112`, API/Web/PostgreSQL healthy y gate abierto.

La [conciliación](../../../scripts/staging/spec06-spec07-postdeploy-integrity.sh) inmediata confirmó igualdad exacta de IDs y huellas de fila para las 8.993 posiciones y 1.431 recibos previos; dispositivos y políticas también permanecieron intactos. A las `2026-12-07T21:24:34Z` no faltaba ninguna fila anterior. Había 23 posiciones y 11 recibos nuevos; una consulta separada identificó **8 posiciones y 8 recibos de tres identidades sintéticas** usadas para pruebas. Las otras **15 posiciones y 3 recibos** llegaron de los dispositivos ya existentes. Los tres intentos sintéticos con datos confirmados se conservaron explícitamente; el intento inicial falló dentro de una transacción que hizo rollback. No se eliminó ninguna posición pendiente.

La prueba autenticada ejecutada en la API desplegada pasó para v3, GPS v4, Alive sin GPS por el endpoint de diagnósticos, GPS+Alive consolidado, ACK durable, replay idempotente e IDs/timestamps originales. Usó [identidad sintética y claves efímeras](../../../scripts/staging/spec06-spec07-authenticated-smoke.mjs), sin modificar dispositivos existentes. Las pruebas W7-B aprobadas en laboratorio cubren v1/v2/v3/v4 y el mapa comercial. La API de staging devolvió 401 sin autenticación tanto en GPS v4 como en el catálogo del mapa; esas respuestas prueban protección de rutas, no sustituyen la prueba funcional anterior ni una sesión interactiva del mapa.

La [observación](../../../scripts/staging/spec06-spec07-postdeploy-observation.sh) a las `2026-12-07T21:25:43Z` mostró API/Web/DB healthy, cero reinicios y OOM, worker comercial ausente, cinco conexiones a `geops_dev`, CPU API/Web 0 % y DB 9,16 % en una muestra; memoria API 54,48 MiB/512 MiB, Web 3,094 MiB/128 MiB y DB 198 MiB/768 MiB. `/health/ready` interno respondió 200 en 83 ms; las rutas protegidas GPS v4 y catálogo respondieron 401 en 18,3 y 15,9 ms. No se encontraron líneas 500/503 por el patrón de logs desde las `21:10:00Z`. Estas son muestras puntuales, no percentiles ni observación física de 48 horas.

## Gates

- `GHCR_PUBLICATION=PASS`.
- `ARTIFACT_SENSITIVITY_VALIDATION=PASS_LAYER_SCAN`.
- `RELEASE_DIGEST_VERIFICATION=PASS_LOCAL_AND_STAGING_READ`.
- `SIMPLE_OPERATOR_MANIFEST=DEPLOYED_WITH_V4_RECOVERY_DIGEST_PINNED`.
- `STAGING_PREFLIGHT=PASS_INVENTORY_ISOLATION_AND_CONTROLLER`.
- `BACKUP_VERIFICATION=PASS_FRESH_0044_RESTORE`.
- `SCHEMA_0046_MIGRATION=PASS_0045_0046_ONLY`.
- `SCHEMA_0046_RECOVERY_READINESS=PASS_LAB_CONTROLLER_PATH_REVIEWED`.
- `API_HEALTH=HEALTHY_0046`; `WEB_HEALTH=HEALTHY_0046`; `POSTGRES_HEALTH=HEALTHY_0046`.
- `LEGACY_GPS_COMPATIBILITY=PASS_LAB_V1_V2_V3_AND_STAGING_SYNTHETIC_V3`; `GPS_V4_OPERATIONAL_VALIDATION=PASS_AUTHENTICATED_SYNTHETIC`.
- `COMMERCIAL_MAP_VALIDATION=PASS_LAB_AND_STAGE_PROTECTED_ROUTE_INTERACTIVE_PENDING`.
- `POSITION_INTEGRITY=PASS_8993_BASELINE_ZERO_MISSING`; `ACK_RECEIPT_INTEGRITY=PASS_1431_BASELINE_ZERO_MISSING`.
- `COMMERCIAL_WORKER_DISABLED=PASS_ZERO_PROCESSES`; `PRODUCTION_ISOLATION=PASS_OWNER_ATTESTATION`.
- `VERSION_CODE_17_AUTHORIZED=YES`; `W7_C_BACKEND_READINESS=READY_BACKEND_ONLY_NO_APK_UPGRADE_APPROVAL`.
- `PRODUCTION_DEPLOYED=NO`; `COMMERCIAL_WORKER_ENABLED=NO_BY_THIS_OPERATION`; `MDM_MODIFIED=NO`; `APK_V108_INSTALLED=NO`; `APK_V108_PUBLISHED=NO`; `DEVICE_DATA_MODIFIED=NO`; `W7_C_STARTED=NO`.
