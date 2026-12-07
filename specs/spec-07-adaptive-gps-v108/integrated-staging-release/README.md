# Release integrado SPEC-06 + SPEC-07: preparación para staging

Estado inicial de preparación: **PREPARADO EN LABORATORIO; NO DESPLEGADO**. La ejecución autorizada y sus digests definitivos se registran en [execution-report.md](execution-report.md). El propietario autorizó versionCode 17 para la fase posterior de APK. Rama aislada `codex/spec06-spec07-staging-release`. Código funcional fijado en `37d54b384c2d2aeb23c17a5dac34538092e958ae`, integración SPEC-06 `c21a38b152c888dae1ebbeb94be399d4934a05f5` y SPEC-07 W7-B. Las únicas modificaciones de esta rama son arneses, manifiesto y documentación de preparación. No cambian los binarios de API/Web respecto de 37d54b3.

## Evidencia y artefactos

La construcción local `linux/amd64` desde archivos Git fijados generó estas imágenes Docker por ID local. Estos IDs **no son digests GHCR**; su publicación requiere autorización adicional y comprobación de visibilidad.

| Rol | Revisión de código | ID Docker local |
| --- | --- | --- |
| API integrada, esquema 0046, GPS v1/v2/v3/v4 | `37d54b3` | `sha256:feff2c3f91077b0c59737bc49839caa1df8c43b21412e6b97b865fc7eafc4d11` |
| Web integrada SPEC-06 | `37d54b3` | `sha256:0b977b561ec6d07b3c394c2d423e5598670c167bbadd274e392c40c37aa68717` |
| Puente API legacy compatible con 0046 | runtime `97e1b26`, SQL 0043–0046 de 37d54b3 | `sha256:5c0262f625a80f4fed33528aea9f5df4093c85a8b2c7002cd79b98d7fa43b9bd` |
| API fallback GPS v4 compatible con 0046 | `481b017` | `sha256:ff8fb5cfba5551745cd532f47099897c2c8c591babbe501fe9440b4ea7794d1e` |
| Web anterior para recuperación | `97e1b26` | `sha256:96712f9161027f651d0befed79094befd48829e80925bfcb0b91b7b1ccaf45be` |

El puente legacy conserva las 14 capas base de API `97e1b26`, usuario y comando de runtime; añade la capa SQL necesaria para que el readiness acepte 0046. El fallback v4 usa un runtime API previamente validado para v4 con ledger 0046. El inventario local completo queda en `output/spec06-spec07-release/images.json` (evidencia ignorada por Git). Para reproducir con las bases Docker en caché: `pwsh -File scripts/run-spec06-spec07-release-images.ps1`. Los archivos de origen están fijados por SHA; no se ha demostrado reproducibilidad bit a bit entre hosts o registros.

`npm run security:scan` pasó con 1.569 archivos elegibles tras excluir la evidencia sintética local. En las rutas de aplicación de las imágenes API no se encontraron `.env`, keystores, claves privadas ni dumps. Se encontraron source maps generados en las imágenes API; la muestra revisada no lleva `sourcesContent` embebido. Los metadatos OCI no contienen nombres de variables de credenciales. La publicación futura debe repetir la inspección sobre el digest descargado del registro.

## Esquema y staging observado

Consulta autorizada de solo lectura del 7 de diciembre de 2026: `geops-staging-simple status` muestra staging en código `57e62fddab0de45a8378e362d9c49802c59e85f7`, promoción SPEC-06 `c21a38b`, ledger **0044** con SHA-256 `b98eabec52ff000081619a1c6b36baa0e517c303f64e1e2d6c9f62c251d76e01`, gate abierto y API/Web/DB saludables. El prefijo 0001–0044 de la candidata produce exactamente ese hash. Hay un respaldo registrado y un plan de recuperación 0044; debe generarse y verificar un respaldo fresco en la ventana autorizada. El salto real desde el estado observado es **0044→0045→0046**. El procedimiento histórico completo 0042→0043→0044→0045→0046 permanece documentado y probado en el ensayo sintético.

| Migración nueva desde staging | SHA-256 |
| --- | --- |
| `0045_corporate_policy_continuity.sql` | `26480a49fb93aef4c4f11afd943b3166c32c09f9f5e25b7cf9719e116ff813a1` |
| `0046_gps_compact_commercial_evidence.sql` | `124f37ff1f94b73863eaf4985bbd7da0d93850166cf0687ec1502709ad7fdff4` |

El ledger completo esperado de 46 entradas tiene SHA-256 `a82c1f0e9652a9de6bebf1fb7c81f36fb3b3d95a640d207897f98c19b2a89112`. El manifiesto incluye las 46 entradas y sus checksums; no se cambia SQL ya aplicado. El ensayo local usa PostGIS 18/3.6 y una única base descartable; compara OID, IDs, timestamps, coordenadas, ACK y recibos durables antes y después de reemplazar imágenes.

**Ensayo de recuperación 0046:** `pwsh -File scripts/run-spec06-spec07-release-recovery.ps1` terminó `PASS_LAB`. Sembró 42 migraciones, creó/restauró un dump sintético, aplicó cuatro migraciones hasta 46, reabrió el gate, comprobó 503 del API 0042 sobre 0046, probó el puente legacy y el fallback v4, y reinstaló la candidata sobre el mismo OID. Hubo 20 posiciones v3 y 4 v4 finales con recibos durables; cero pérdidas v3 en el cambio al puente y preservación exacta de los dos recibos v4 al cambiar al fallback y volver. El worker comercial permaneció apagado. RTO local medido del cambio al puente: 27,4 s; no representa un RTO operativo de staging. El arnés de conciliación v3 se acotó a sus propios IDs para coexistir con posiciones v4; el código de API/Web no cambió. Evidencia detallada local: `output/spec06-spec07-release/recovery.json`.
## Manifiesto y publicación futura

`operator-manifest.template.json` conserva exactamente los seis campos aceptados por el controlador simple: `commit`, `promotionCommit`, `api`, `web`, `migrations`, `migrationLedgerSha256`. Sus dos referencias GHCR llevan `REGISTRY_DIGEST_PENDING` y **no son desplegables**. Los artefactos de recuperación y comprobaciones quedan en esta ficha porque el controlador no acepta campos adicionales.

Antes de publicar, el propietario debe autorizar de forma explícita la visibilidad prevista de `ghcr.io/kmena/geops-api` y `ghcr.io/kmena/geops-web` y confirmar que el actor tiene `write:packages`; la lectura actual del paquete devolvió HTTP 403 por falta de `read:packages`. Tras esa autorización, etiquetar y subir las cuatro imágenes nuevas por el flujo GHCR habitual, obtener los digests de registro y volver a descargar por digest. Verificar labels, arquitectura, ledger 0046 y ausencia de archivos sensibles. Guardar los digests de los dos fallbacks junto al manifiesto; sustituir solo las dos referencias pendientes en una copia del manifiesto, validar formato de seis campos y preflight del controlador protegido. No usar IDs Docker locales como digests GHCR sin comprobar que coinciden.

## Ventana de staging futura

1. Obtener autorización explícita de despliegue. Releer `status`/`check`, esquema, ledger, gate y health. Un operador privilegiado debe constatar aislamiento de producción, worker comercial apagado, espacio/volúmenes, imágenes GHCR por digest y compatibilidad efectiva del controlador con 0044→0046 y con la recuperación sobre 0046. La lectura no privilegiada actual no verifica esos puntos.
2. Registrar conteos y digests de posiciones GPS, recibos ACK y evidencia comercial; crear respaldo fresco, comprobar checksum y restauración en destino aislado. Preparar ambos fallbacks antes de abrir la ventana.
3. Con el flujo habitual del operador `scripts/deploy/simple/geops.ps1 deploy staging -Manifest <manifiesto-final>` → `/usr/local/sbin/geops-staging-simple`, cerrar ingreso mediante gate, aplicar solo 0045 y 0046 por migración supervisada, verificar ledger y reabrir. El script del operador vive en el clon operativo protegido; no se invoca en esta preparación.
4. Comprobar API/Web/DB, recepción firmada GPS legacy y v4, ACK/recibos idempotentes, mapa comercial, autenticación, conteos y timestamps. Conservar el worker comercial apagado. Detener ante discrepancia, pérdidas, esquema inesperado o fallos repetidos de readiness.

## Recuperación sobre 0046

El API anterior sin puente devuelve 503 al ver el ledger 0046. En una falla de la candidata con base íntegra, conservar **la misma base y su OID** y sustituir API/Web por el puente legacy 0046 y la Web anterior; este puente permite clientes GPS v1/v2/v3. Si hay clientes v4 en uso o se autoriza instalar Corporate v1.0.8, mantener disponible el fallback API v4 0046: el puente legacy por sí solo no procesa sus lotes. Confirmar que el procedimiento protegido puede seleccionar el fallback apropiado sin restaurar el dump 0044 sobre datos ya escritos en 0046. Preservar IDs y recibos, repetir lotes para confirmar idempotencia, y reconciliar antes de volver a la candidata. Ante integridad desconocida, mantener ingreso cerrado y preservar evidencia para recuperación supervisada. No activar el worker comercial durante fallback.

## APK Corporate

`com.geops.corporate` instalado en el Moto G06: 1.0.7.9, versionCode 16. Objetivo: 1.0.8, versionCode **17 autorizado por el propietario para la posterior fase de construcción**. La firma original compatible se recuperó en W7-A. ManageEngine mostró 16 al propietario; no hay evidencia concreta de una reserva superior en Git ni en los artefactos revisados. El propietario confirmó expresamente que 17 está libre; la APK todavía no se construyó. No se construyó, instaló ni publicó APK 1.0.8.

## Gates históricos de preparación (antes de la autorización de despliegue)

- `INTEGRATED_RELEASE_READINESS=PREPARED_LOCAL_PENDING_REGISTRY_AND_OPERATOR_PREFLIGHT`
- `SPEC06_SPEC07_COMPATIBILITY=PASS_LAB` (merge 37d54b3, pruebas W7-B ya aprobadas)
- `SCHEMA_0046_READINESS=PASS_LAB_PENDING_STAGING_WINDOW`
- `SCHEMA_0046_RECOVERY_READINESS=PASS_LAB_PENDING_OPERATOR_PATH`
- `LEGACY_GPS_COMPATIBILITY=PASS_LAB_RECOVERY_0046`
- `GPS_V4_READINESS=PASS_LAB_RECOVERY_0046`
- `SIMPLE_OPERATOR_MANIFEST_READINESS=TEMPLATE_PENDING_GHCR_DIGESTS`
- `STAGING_DEPLOYMENT_READINESS=BLOCKED_PENDING_AUTHORIZATION_REGISTRY_AND_PRIVILEGED_PREFLIGHT`
- `APK_V108_BUILD_READINESS=BLOCKED_PENDING_VERSIONCODE_CONFIRMATION_AND_STAGING_V4`
- `STAGING_DEPLOYED=NO`; `PRODUCTION_DEPLOYED=NO`; `APK_V108_INSTALLED=NO`; `APK_V108_PUBLISHED=NO`; `MDM_MODIFIED=NO`; `COMMERCIAL_WORKER_ENABLED=NO`.
