# W2-R1 — verificación ManageEngine e in-place no destructiva

**Estado:** `PENDING_VERIFICATION`. En el repositorio no se encontró una APK Corporate anterior verificable. La fuente conserva `com.geops.corporate`, `versionCode 14`, `versionName 1.0.7.7`; esos valores no prueban qué está instalado. No se asigna versionCode final ni se firma/instala release.

## Evidencia requerida, sin intervenir dispositivos operativos

1. Obtener de la fuente autorizada el historial de publicación y el artefacto APK instalado, con hash SHA-256 y cadena de custodia. Inspeccionar el manifiesto y certificado público con `apksigner verify --print-certs` y `aapt dump badging`; registrar applicationId, versionName, versionCode, huella del certificado y permisos. Nunca extraer claves privadas.
2. Registrar mediante consulta de solo lectura del inventario autorizado el applicationId, versión, firma, identidad del dispositivo, tenant, estado MDM y política instalada. Contrastar con los valores de la APK y con el pin público Corporate. La falta de ManageEngine no se interpreta como revocación local.
3. Verificar que una actualización in-place preserve nombre de paquete y certificado, incremente versionCode respecto del historial real y conserve AndroidKeyStore, identidad de instalación, cola y copia firmada de política. El pin público debe corresponder a la clave privada del backend configurada fuera del repositorio. Si la autoridad cambia de clave, ensayar una transición con confianza en ambas claves antes de retirar la anterior; sustituir el pin de golpe invalidaría la última política offline.

## Ensayo exclusivo de laboratorio, cuando exista artefacto y dispositivo autorizado

Preparar una instalación previa con política Corporate válida y cola sintética pendiente. Anotar conteo, IDs, SHA-256 de `id|payload|timestamp|wireVersion`, identidad, alias de AndroidKeyStore, versión y firma. Desconectar Internet; aplicar la actualización in-place de laboratorio sin borrar datos; reiniciar; comprobar que captura continúa con la política firmada, que principal/respaldo y clave siguen accesibles y que los pendientes conservan digest. Corromper la copia principal solo en un fixture de laboratorio y comprobar recuperación desde respaldo autenticado. Reconectar; renovar sesión API, consultar política/revocación, conciliar con ACK idempotente y comparar conteos/digests. Registrar límites Android de arranque/FGS y espacio físico. No ejecutar esta secuencia en equipos operativos.

**Puertas abiertas:** certificado/versionCode instalados, compatibility real ManageEngine, acceso físico Moto G06, actualización in-place, clave de firma Corporate provista por operación de forma segura. W2-R1 no autoriza despliegue ni W3.
