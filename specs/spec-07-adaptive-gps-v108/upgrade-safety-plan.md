# Protocolo de actualización segura Corporate 1.0.8

## W7-A — actualización del preflight de firma (7 diciembre 2026)

Se recuperó el APK histórico v15 y el almacén debug persistente de SPEC-04 usado para v15/v16. La APK v16 conservada en el worktree histórico tiene el mismo SHA-256 que la instalada; ambas versiones presentan el mismo certificado v2 SHA-256 `539cc2a13063cc67a58749d96179e5b928dd1daef7e70bc21f4089f0a3374be8`. El debug local W6 con certificado distinto sigue siendo incompatible; solo un build con el mecanismo histórico y certificado resultante idéntico puede servir de base de firma para el preflight. Este hallazgo no valida todavía migración de datos ni actualización in-place. VersionCode 17 continúa sin asignar hasta leer el historial de publicación/reserva del MDM. Véase [w7-a-signing-recovery-report.md](w7-a-signing-recovery-report.md).

## W6 — preflight y recuperación, sin instalación (7 diciembre 2026)

La lectura ADB del Moto G06 confirmó **Corporate instalado 1.0.7.9/versionCode 16**, `com.geops.corporate`, certificado SHA-256 `539cc2a13063cc67a58749d96179e5b928dd1daef7e70bc21f4089f0a3374be8`. La APK instalada copiada en modo lectura tiene SHA-256 `c992c94be746792b527002c53a0f48ef0f825a459342b30fdc6a0d7c3bc7c3f8`. El debug local sigue `1.0.7.7`/14 y su certificado SHA-256 `d92df464b13ab2a23ef0d89ad6edfb20e6d1de7e66759a54bb3a6618c25036c8` **no coincide**, aunque ambos se llamen Android Debug. El usuario eligió 1.0.7.9/16 como base actual; 1.0.7.8/15 queda como referencia histórica no disponible. No se elige 17 ni otra versión final hasta constatar máximo publicado y firma candidata. La inspección no accedió a datos privados ni modificó el teléfono.

**Preflight obligatorio en laboratorio autorizado:** conservar el SHA-256 y certificado ya medidos de la APK instalada 1.0.7.9; confirmar el máximo versionCode publicado sin asumir que 17 esté libre; comprobar que el candidato usa `com.geops.corporate`, **el mismo certificado exacto** y un versionCode estrictamente mayor al máximo aplicable. Verificar que el backend de destino soporta `/v4/device/gps/batches` y el `diagnostic_snapshot` opcional. Sin firma candidata compatible, historial y backend, los gates de versión e in-place siguen bloqueados.

**Ensayo descartable:** usar como base una instalación autorizada de la APK 1.0.7.9 verificada; registrar dispositivo sintético y política firmada; generar LOCATION y EVIDENCE con IDs, timestamps y digests; dejar ACK pendiente y cortar Internet. Medir alias `geops-test-identity-v1` y `geops-test-state-v1` mediante acceso normal de la app, sin exportar claves. Actualizar in-place sin desinstalar ni limpiar; comprobar `geops_agent_identity`, política principal/respaldo, migración del almacenamiento anterior al diario `.w2`, referencia de movimiento, outbox Alive y ACK. Reiniciar proceso y sistema, recuperar red, conciliar cada ID con la API de laboratorio y registrar duplicados/cuarentena. El debug local de firma distinta no reemplaza este ensayo.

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
