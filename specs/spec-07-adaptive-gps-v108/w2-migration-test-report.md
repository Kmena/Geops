# W2-F/G — pruebas de migración

`storageWave2MigrationMatrix` terminó `BUILD SUCCESSFUL` en JDK 17 con almacenamiento descartable. Cada fixture v1 se cifró, inventarió y comparó por lista completa y SHA-256 antes y después de abrir el diario v2 con **la misma clave**. El fichero v1 quedó byte a byte intacto.

La matriz se repitió tras la comprobación final de reserva física y terminó exit 0; el caso de 10 000 tardó 2 229 ms frente a 1 403 ms en la primera corrida, muestra de variación del host de laboratorio.

| Pendientes v1 | Bytes v1 | Migración | Reapertura/digest |
|---:|---:|---:|---|
| 0 | 405 | 455 ms | PASS |
| 100 | 32 986 | 285 ms | PASS |
| 1 000 | 328 187 | 526 ms | PASS |
| 2 880 | 948 587 | 605 ms | PASS |
| 10 000 | 3 298 189 | 1 403 ms | PASS |

El arnés también cortó la migración después del checkpoint, antes del manifiesto; después del manifiesto, antes del marcador; la compactación antes de elegir la generación nueva; y el anexo después de `fsync` pero antes de responder al llamador. Los cuatro escenarios reabrieron con el conteo y orden esperado (100/100/100/101). El marco ya sincronizado puede reaparecer tras un corte aunque el llamador no haya recibido éxito; su ID estable permite el reintento idempotente.

La prueba de reserva física de W2 rechazó una migración v1 cuando no había margen para el checkpoint v2 y verificó que el ciphertext legacy seguía byte a byte intacto. Tras restablecer la capacidad, la migración reabrió el ID pendiente original.

Las colas de 21 600, 43 200 y 54 000 se construyeron en **v2** y se verificaron por digest en el benchmark; la última repitió con exit 0 en `agent-capacity-final.log`. V1 no podía contenerlas. El caso 86 400 falló por memoria durante compactación y no constituye una migración legacy. No se ejecutó upgrade in-place con la APK Corporate 1.0.7.8 instalada: falta su artefacto y certificado verificable. Fuente: `output/spec07-w2-results/storage-migration-synthetic-final.log`, `storage-benchmark.log`, `storage-margin-exploratory.log` y `agent-capacity-final.log`.
