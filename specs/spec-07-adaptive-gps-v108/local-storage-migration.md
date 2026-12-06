# Almacenamiento local y preservación

## Adenda W2-R2

El diario AES-GCM y la migración legacy W2 no cambian de formato ni borran pendientes. Una instalación que abra el diario crea un control de pausa de 8 KiB en dos ranuras cifradas antes de capturar; la ausencia de dicho archivo antes de W2-R2 equivale a estado inicial. Si un archivo existente no tiene ninguna ranura autenticable, el inicio falla cerrado. Se conservan IDs, payloads, timestamps, claves y `checkpoint.bak` durante actualización in-place. La verificación del checkpoint ahora calcula el digest mientras descifra en flujo, sin otro `AgentState` completo.

La eliminación maliciosa del archivo de pausa no es detectada por el archivo mismo; falta un marcador independiente para cerrar esa ruta. Se necesita prueba de actualización y de disco físicamente lleno en laboratorio.

La base W1 usa `EncryptedFileAgentStore` (AES-GCM, AndroidKeyStore, archivo por dispositivo, esquema 1), `AgentStateFiles.resolve` para legados, escritura temporal con fsync/rename atómico y límites 10 000 registros/32 MiB. La cola incluye payload, ID, wireVersion, intentos, retryAfter y cuarentena. No se observó borrado por antigüedad de 48 h. La autorización offline de 12 h es una política de **nueva captura** distinta de la conservación de pendientes.

## Implementación W2 en laboratorio

`JournalAgentStore` incorpora un diario v2 cifrado append-only con segmentos de 4 MiB y checkpoints. La primera apertura descifra v1 con la misma clave, escribe/verifica el checkpoint, publica manifiesto y marcador; conserva v1 intacto. Un corte previo al manifiesto reintenta desde v1; uno posterior reabre v2. Cada transacción de captura se agrega como frame autenticado y sincronizado. ACK válido retira IDs explícitos; la compactación verifica un nuevo checkpoint antes de seleccionar su generación. Límite seleccionado 100 000 registros/128 MiB activos y reserva física de 64 MiB, con umbrales 70/85/95/100 %.

La referencia de movimiento >50 m y la permanencia W3 **no se implementan en W2**. Los payloads originales se conservan para que cualquier clasificación futura sea aditiva. Un corte parcial del último frame se recorta hasta el último confirmado; corrupción GCM o clave ausente falla cerrado. Las pruebas y límites se detallan en [w2-migration-design.md](w2-migration-design.md), [w2-migration-test-report.md](w2-migration-test-report.md) y [w2-storage-full-policy.md](w2-storage-full-policy.md).

**Gate de actualización in-place aún pendiente:** comprobar en la APK realmente instalada identidad, firma, versionCode, alias y formato; ejecutar piloto de laboratorio con pendientes y reconciliación PostGIS antes de release. Ninguna desinstalación es vía de migración. Un APK anterior no puede leer el diario v2 después de nuevas escrituras sin migración inversa ensayada.
