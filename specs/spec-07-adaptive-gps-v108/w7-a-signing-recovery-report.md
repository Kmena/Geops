# SPEC-07 W7-A — Recuperación de la firma Corporate histórica

**Estado: `SPEC07_W7_A_PARTIAL`.** 7 diciembre 2026. Rama `codex/spec07-adaptive-gps-v108`; base `2205ec41146156e403e260fad890763f298b6d66`. Alcance limitado a investigación, verificación criptográfica y build debug local de laboratorio. W6 conserva su estado `SPEC07_W6_PARTIAL_LAB`.

## Cadena histórica y certificado

El runbook [SPEC-04](../../docs/operations/spec04-dual-apk-readiness.md) y [apps/android-app/README.md](../../apps/android-app/README.md) documentan `assembleCorporateDebug` con el directorio persistente e ignorado `apps/android-app/.spec04-debug/` montado en `/root/.android`. No se usaron las cuatro variables `GEOPS_ANDROID_RELEASE_*`; sin ellas el flavor release queda sin firmar. Los workflows GitHub disponibles compilan APK debug de otras etapas, pero no contienen el almacén histórico ni un flujo de publicación Corporate v16. No hay releases GitHub registrados. La distribución de v16 se hizo manualmente mediante ManageEngine, según el informe histórico `docs/investigations/gps-connectivity-p0-v16-2026-12-05.md` del worktree `gps-offline-rollover`.

En ese worktree, `apps/android-app/build.gradle.kts` conserva una modificación local a `versionCode = 16`, `versionName = "1.0.7.9"`; el `HEAD` de esa rama mantiene 14/1.0.7.7. El archivo `output/gps-connectivity-p0-v16/GEOPS-Corporate-1.0.7.9-v16-debug.apk` tiene el **mismo SHA-256 de APK** que la copia de solo lectura extraída del Moto G06: `C992C94BE746792B527002C53A0F48EF0F825A459342B30FDC6A0D7C3BC7C3F8`. Es evidencia directa de que se recuperó el artefacto exacto instalado, más la configuración local que lo produjo. No se modificó ese worktree.

`apksigner verify --verbose --print-certs` y `aapt dump badging` sobre el APK instalado y el v15 histórico dieron:

| Propiedad | APK instalada v16 | APK histórica v15 |
|---|---|---|
| Paquete | `com.geops.corporate` | `com.geops.corporate` |
| Versión | `1.0.7.9` / 16 | `1.0.7.8` / 15 |
| SHA-256 de certificado | `539cc2a13063cc67a58749d96179e5b928dd1daef7e70bc21f4089f0a3374be8` | idéntico |
| Firmante público | `C=US, O=Android, CN=Android Debug` | idéntico |
| Esquemas | v2 verdadero; v1, v3, v3.1 y v4 falsos | idénticos |

Hay copias del almacén `debug.keystore` en los worktrees `gps-offline-rollover`, `mdm-diagnostics-wave0`, `5818` y en `b32-promotion/apps/android-app/.spec04-debug/`. Las cuatro tienen el mismo SHA-256 de **archivo** `3EEE4E31050C207D09A59DFF806480800A12BEDF3B70495474F72669DDFBD9C1`. Esa igualdad entre archivos no sustituye la verificación del certificado de una APK recién firmada, realizada abajo. Se mantuvieron intactas y fuera de Git. El debug creado en este worktree durante W6 tiene otro certificado (`d92df464b13ab2a23ef0d89ad6edfb20e6d1de7e66759a54bb3a6618c25036c8`), por lo que no sirve para actualizar in-place.

### Procedimiento habitual recuperado

En el worktree histórico se ejecutaba, desde la raíz del repositorio, el comando documentado:

```powershell
docker run --rm -v "${PWD}:/workspace" -v "${PWD}/apps/android-app/.spec04-debug:/root/.android" -w /workspace/apps/android-app -e GRADLE_USER_HOME=/workspace/apps/android-app/.gradle geops-android-build:local gradle assembleCorporateDebug assemblePersonalDebug --no-daemon
```

El `versionCode` y `versionName` de Corporate se ajustaron localmente para v16. Para una verificación W7-A se montó **solo el archivo** `debug.keystore` del worktree `gps-offline-rollover` en modo lectura dentro del contenedor y se ejecutó `gradle assembleCorporateDebug --no-daemon --console=plain` desde `apps/android-app`. **BUILD SUCCESSFUL** (9 min 12 s; 37 tareas, 2 ejecutadas). La APK resultante `apps/android-app/build/outputs/apk/corporate/debug/GeopsAndroid-corporate-debug.apk` quedó en la salida ignorada del worktree, sin distribución; `aapt` mostró `com.geops.corporate`, 1.0.7.7/código 14. `apksigner` confirmó firma v2 y certificado SHA-256 **`539cc2a13063cc67a58749d96179e5b928dd1daef7e70bc21f4089f0a3374be8`**, igual al instalado; SHA-256 de APK de laboratorio `B0AF476F2F56C068D1335EFB243EF434DA9A91EC2617678F748E6D864E5FA81E`. Esto demuestra disponibilidad de la firma histórica para builds locales. No se copió la clave ni se mostraron contraseñas.

## VersionCode y actualización

El máximo **instalado y verificable** es 16. Los artefactos locales Corporate revisados llegan hasta v16; el historial Git conserva 14 y no hay release GitHub ni artefacto Actions Android v17 conocido. Esto no prueba que ManageEngine no tenga una versión 17 o superior publicada o reservada. `versionCode 17` es **candidato sin asignar** hasta consultar el inventario/historial de publicación Corporate del MDM mediante lectura administrativa. El mínimo técnico frente al dispositivo observado sería >16; debe superar además cualquier código publicado o reservado.

La compatibilidad in-place requiere mismo paquete, huella de certificado exacta y versionCode creciente. También exige backend GPS v4 activo en el entorno de destino y ensayo descartable W7-B con política/identidad/AndroidKeyStore, cola pendiente, actualización offline, reinicio y conciliación. La coincidencia de firma elimina un bloqueo de preflight, pero no demuestra migración de datos, permisos, MDM o comportamiento físico.

## Dependencia de backend GPS v4 para W7-B

El backend de esta rama registra `POST /v4/device/gps/batches` en `apps/api/src/gps-event-routes.ts`. Exige sesión y PoP válidos, aplica cuota, parsea el sobre v4 y admite `diagnostic_snapshot` opcional; GPS y Alive reciben ACK independientes. El cliente mantiene pendientes ante 404 y no degrada el wire v4 a v3. La migración aditiva `0045_corporate_policy_continuity.sql` conserva la autorización Corporate persistente; `0046_gps_compact_commercial_evidence.sql` crea la evidencia compacta y la vista `gps_visit_observation`. Los endpoints v1/v2/v3 y Alive separado siguen presentes.

**Preparación mínima de W7-B, aún no ejecutada:** levantar una API y PostgreSQL/PostGIS desechables desde esta misma revisión, aplicar las migraciones hasta 0046 con `npm run build` y `npm run migrate` en `apps/api`, disponer de un dispositivo/tenant y política de laboratorio autenticados, y probar lote v4 con LOCATION, evidencia compacta, Alive y replay de ACK; comprobar persistencia, ID/timestamp original y recibos separados. Después, verificar la URL real del backend de destino antes de una instalación. No se desplegó backend ni se alteró SPEC-06.

## Gates W7-A

```ini
SPEC07_W7_A_STATUS=SPEC07_W7_A_PARTIAL
HISTORICAL_BUILD_PROCEDURE=RECOVERED_SPEC04_DOCKER_DEBUG
HISTORICAL_SIGNING_MECHANISM=PERSISTENT_SPEC04_ANDROID_DEBUG_KEYSTORE
CORPORATE_CERTIFICATE_MATCH=PASS_EXACT_SHA256_LAB_BUILD
SIGNING_KEY_AVAILABILITY=PASS_LOCAL_READ_ONLY_MOUNT
PACKAGE_NAME_COMPATIBILITY=MATCH_COM_GEOPS_CORPORATE
VERSION_CODE_AVAILABILITY=17_UNCONFIRMED_MDM_HISTORY
V108_BUILD_READINESS=PARTIAL_NO_FINAL_VERSION_OR_CANDIDATE
IN_PLACE_UPGRADE_PREREQUISITES=SIGNATURE_VERSION_BACKEND_AND_LAB_MIGRATION
GPS_V4_BACKEND_DEPENDENCY=REQUIRES_COMPATIBLE_DEPLOYMENT_BEFORE_UPGRADE
APK_V108_INSTALLED=NO
APK_V108_PUBLISHED=NO
DEVICE_DATA_MODIFIED=NO
MDM_MODIFIED=NO
SPEC06_MODIFIED=NO
W7_B_STARTED=NO
```

Bloqueos restantes y solución mínima: (1) consultar el máximo publicado/reservado en ManageEngine y entonces asignar el siguiente código; (2) preparar backend v4 y ensayo in-place en entorno descartable durante una wave autorizada. No se solicita una clave nueva ni un mecanismo de firma distinto.
