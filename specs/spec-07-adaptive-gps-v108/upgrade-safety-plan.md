# Protocolo de actualización segura Corporate 1.0.8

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
