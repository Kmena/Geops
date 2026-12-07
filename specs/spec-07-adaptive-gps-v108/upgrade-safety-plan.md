# Protocolo de actualización segura Corporate 1.0.8

## W6 — preflight y recuperación, sin instalación (7 diciembre 2026)

La única APK Corporate disponible en el worktree es **debug**: `com.geops.corporate`, `versionName=1.0.7.7`, `versionCode=14`, certificado `CN=Android Debug` (SHA-256 `d92df464b13ab2a23ef0d89ad6edfb20e6d1de7e66759a54bb3a6618c25036c8`). El dato histórico `1.0.7.8`/15 sigue sin APK auténtica, certificado ni historial de publicación verificables. No se elige 16 ni se construye una candidata distribuible hasta constatar el máximo publicado y la firma instalada. El package coincide en la fuente, pero ello no prueba compatibilidad de firma o datos.

**Preflight obligatorio en laboratorio autorizado:** obtener por canal autorizado la APK 1.0.7.8 y su SHA-256; inspeccionar `aapt dump badging` y `apksigner verify --print-certs` sin extraer claves; registrar la huella del certificado instalado y el máximo versionCode publicado; comprobar que el candidato usa el mismo Application ID y certificado y un versionCode estrictamente mayor al máximo aplicable. Verificar que el backend de destino soporta `/v4/device/gps/batches` y el `diagnostic_snapshot` opcional. Sin esos datos, los gates de firma, versión, backend e in-place siguen bloqueados.

**Ensayo descartable:** con la APK auténtica, registrar dispositivo sintético y política firmada; generar LOCATION y EVIDENCE con IDs, timestamps y digests; dejar ACK pendiente y cortar Internet. Medir alias `geops-test-identity-v1` y `geops-test-state-v1` mediante acceso normal de la app, sin exportar claves. Actualizar in-place sin desinstalar ni limpiar; comprobar `geops_agent_identity`, política principal/respaldo, diario `.w2`, referencia de movimiento, outbox Alive y ACK. Reiniciar proceso y sistema, recuperar red, conciliar cada ID con la API de laboratorio y registrar duplicados/cuarentena. Un debug firmado con Android Debug no reemplaza este ensayo.

**Recuperación:** si la instalación falla antes de sustituir la APK, conservar la versión y datos existentes y diagnosticar el código del PackageManager. Si la nueva versión inicia pero no puede leer claves, política o diario, detener captura y conservar archivos; no regenerar claves ni limpiar datos. Si el esquema nuevo ya escribió, no intentar instalar directamente una versión con versionCode inferior ni abrir datos nuevos con código viejo. Preparar una corrección hacia adelante o build de recuperación con el **mismo certificado** y versionCode superior, que reconozca ambos esquemas y preserve IDs/ACK. Solo ensayar un retorno a versión anterior con migración inversa y conciliación completa verificadas en laboratorio. El procedimiento físico corresponde a W7.

## Adenda W2-R2

En laboratorio, preparar una cola pendiente, política Corporate firmada y pausa `OPEN`; actualizar in-place sin limpiar datos, reiniciar offline y comprobar mismo ID de incidente, identidad, KeyStore, política y digest de pendientes. Después de ACK validado, comprobar resolución <70 % y captura solo si sigue autorizada. Repetir con política revocada y copia antigua: no debe reactivarse. Verificar el Application ID, versionCode y certificado histórico antes de asignar versión final. No instalar APK en equipos operativos ni modificar ManageEngine.

**W2 implementa solo la migración de almacenamiento en laboratorio.** No firmar, instalar ni distribuir APK release. Antes de una actualización in-place inspeccionar el Motorola Moto G06 administrado con autorización de laboratorio: package/versionName/versionCode efectivos, digest del certificado de firma, estado ManageEngine, permisos, política gestionada, claves AndroidKeyStore, preferencias, identidad, archivos cifrados, sesiones y pendientes. El reporte histórico de v1.0.7.8/versionCode 15 no sustituye esta lectura. `versionName=1.0.8` es objetivo futuro; versionCode definitivo debe superar instalado y respetar historial de publicación. La fuente actual Corporate sigue 1.0.7.7/versionCode 14.

## Ensayo in-place (W6/W7)

1. Instalar la APK anterior **firmada con la misma identidad autorizada** en piloto registrado, sin desinstalarla.
2. Crear datos cifrados y pendientes sin ACK, incluidos v1/v2/v3 cuando aplique; registrar IDs, digests, orden, timestamps, clave accesible y conteos.
3. Cortar Internet, cerrar/reiniciar proceso y actualizar in-place con ManageEngine piloto. Comprobar `com.geops.corporate`, firma, versionCode creciente, identidad, credenciales, política y permisos.
4. Leer diario v2 migrado; comparar IDs/digests y pendientes sin pérdida. Repetir con interrupciones antes/durante/después del manifiesto, escritura, compactación y envío. El archivo v1 permanece hasta gate de limpieza explícito.
5. Recuperar Internet; conciliar cada ID antiguo contra ACK y filas del servidor PostgreSQL/PostGIS de laboratorio. Repetir ACK perdido/parcial, duplicado y fuera de orden.
6. Verificar captura durante desconexión y recuperación, sin generar fixes ficticios. Ejecutar prueba física de 48 h antes de PASS.
7. Probar un fallo de migración/clave/almacenamiento: detener progresión, conservar archivo anterior y diagnóstico. **No** reinstalar un APK v1 sobre un directorio v2 con nuevas posiciones: leería estado obsoleto. Reversión exige migración inversa/conciliación de todos los IDs nuevos y un procedimiento de restauración ensayado, sin borrar datos.

## Gates

Firma autorizada igual a la instalada; versionCode superior; mismo package/tenant/identidad; claves intactas; pendientes exactamente conservados; API/ACK compatibles; política Corporate y Personal sin regresión; ManageEngine actualización in-place ensayada; plan de recuperación probado; autorización explícita posterior para piloto y distribución. W2 no inspecciona ni modifica dispositivo/tenant operativo; la compatibilidad release sigue `PENDING_VERIFICATION`.
