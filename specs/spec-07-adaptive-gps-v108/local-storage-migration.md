# Almacenamiento local y preservación

La base usa `EncryptedFileAgentStore` (AES-GCM, AndroidKeyStore, archivo por dispositivo, esquema 1), `AgentStateFiles.resolve` para legados, escritura temporal con fsync/rename atómico y límites 10 000 registros/32 MiB. La cola incluye payload, ID, wireVersion, intentos, retryAfter y cuarentena. No se observó borrado por antigüedad de 48 h; `PolicyEngine` sí limita autorización offline a 12 h en la base SPEC-06. No confundir ambos mecanismos. La ampliación de captura offline exige revisión de autorización, no un cambio casual de retención.

## Migración propuesta, bloqueada hasta W6

1. Inventariar en la APK **instalada** identidad, package, versionCode, firma, alias de Keystore, ruta de archivo, esquema y conteo/digest de pendientes; no exportar secretos.
2. Copia cifrada de recuperación en entorno de laboratorio y prueba de restauración según permisos; manifest de `event_id`, wireVersion y digest por payload.
3. Migrador incremental que lee esquema 1, conserva bytes lógicos de cada pendiente/ID/orden y agrega campos opcionales de clasificación y referencia; escribir esquema nuevo atómicamente. Nunca derivar IDs nuevos para pendientes.
4. Ante corte antes del rename, leer esquema anterior; ante corte después, leer nuevo; ambos deben producir el mismo conjunto de pendientes. Si clave falta o el archivo falla autenticación, detener y diagnosticar, no crear cola vacía.
5. La referencia de movimiento se inicializa de la última posición cualificada confirmable, con procedencia marcada; si no puede reconstruirse, queda desconocida hasta nuevo fix sin borrar historia.
6. ACK parcial/atrasado tras migración elimina solo IDs reconocidos. Reintentos mantienen payload original y hora de captura.
7. Al acercarse a capacidad, emitir alertas 70/90 % ya existentes y medir proyección para 48 h y >48 h. Al agotarse capacidad, error visible y recuperación autorizada; nunca poda silenciosa. Revisar la política de diagnósticos de 24 h por separado de posiciones.

**Gate:** igualdad exacta de multiconjunto de IDs/digests antes/después, identidad y claves disponibles, pruebas de interrupción en cada punto, backlog anterior conciliado con servidor real de laboratorio. Ninguna desinstalación es vía de migración.
