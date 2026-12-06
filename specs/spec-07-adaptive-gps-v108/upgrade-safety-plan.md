# Protocolo de actualización segura Corporate 1.0.8

**Bloqueado en W0.** No construir, firmar, instalar ni distribuir APK. Antes de W7 inspeccionar el Motorola Moto G06 administrado con autorización de laboratorio: package/versionName/versionCode efectivos, digest del certificado de firma, estado ManageEngine, permisos, política gestionada, claves AndroidKeyStore, preferencias, identidad, archivos cifrados, sesiones y pendientes. El reporte histórico de v1.0.7.8/versionCode 15 no sustituye esta lectura. `versionName=1.0.8`; versionCode definitivo debe superar instalado y respetar historial de publicación. La base documental aún declara versionCode 8/1.0.7.1.

## Ensayo in-place (W6/W7)

1. Instalar la APK anterior **firmada con la misma identidad autorizada** en piloto registrado, sin desinstalarla.
2. Crear datos cifrados y pendientes sin ACK, incluidos v1/v2/v3 cuando aplique; registrar IDs, digests, orden, timestamps, clave accesible y conteos.
3. Cortar Internet, cerrar/reiniciar proceso y actualizar in-place con ManageEngine piloto. Comprobar `com.geops.corporate`, firma, versionCode creciente, identidad, credenciales, política y permisos.
4. Leer archivo migrado; comparar IDs/digests y pendientes sin pérdida. Repetir con interrupciones antes/durante/después de escritura y durante envío.
5. Recuperar Internet; conciliar cada ID antiguo contra ACK y filas del servidor PostgreSQL/PostGIS de laboratorio. Repetir ACK perdido/parcial, duplicado y fuera de orden.
6. Verificar captura durante desconexión y recuperación, sin generar fixes ficticios. Ejecutar prueba física de 48 h antes de PASS.
7. Probar un fallo de migración/clave/almacenamiento: detener progresión, conservar archivo anterior y diagnóstico; recuperación por reinstalación **sin borrar datos** solo si se demuestra compatibilidad de downgrade o procedimiento de restauración ensayado. No prometer rollback APK automático.

## Gates

Firma autorizada igual a la instalada; versionCode superior; mismo package/tenant/identidad; claves intactas; pendientes exactamente conservados; API/ACK compatibles; política Corporate y Personal sin regresión; ManageEngine actualización in-place ensayada; plan de recuperación probado; autorización explícita posterior para piloto y distribución. W0 no inspecciona dispositivo ni tenant.
