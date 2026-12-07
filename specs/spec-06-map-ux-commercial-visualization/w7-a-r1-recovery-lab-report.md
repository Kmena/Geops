# W7-A-R1 · Ensayo de recuperación de laboratorio

El arnés usa una red Docker propia, identidades sintéticas, puertos de host en `127.0.0.1` y una base desechable. Construye y comprueba imágenes locales por id de configuración. Usa PostgreSQL 18/PostGIS 3.6 fijado al mismo digest de referencia de staging. El API ejecuta su entry point normal y verifica la puerta externa. El worker comercial no forma parte del stack.

El ensayo arranca en 0042, crea posiciones v3 y datos de clientes y rutas, respalda y restaura una copia separada, y realiza mantenimiento supervisado hacia 0044. La secuencia de imágenes es API/Web equivalente a staging, candidata, puente con Web de referencia e integrada de nuevo. El arnés exige HTTP 503 del API anterior sobre 0044, verifica HTTP 200 al iniciar el puente y comprueba el OID de la misma base durante toda la secuencia.

Cada etapa envía cinco posiciones por PoP. El puente y la reinstalación repiten un lote de la candidata con un nonce nuevo y exigen el ACK anterior completo. La conciliación contrasta el ID, fecha de captura, evidencia de reloj, dispositivo, coordenadas, precisión y cada recibo durable. Se comprueban `fsync`, `synchronous_commit` y `full_page_writes`. La marca comercial debe seguir vacía. [Arnés](../../scripts/run-spec06-w7-a-r1-recovery.ps1) · [Driver GPS](../../apps/api/test/spec06-w7-a-r1-gps.mjs).

Los primeros arranques se detuvieron durante la provisión de la base vacía con el CLI histórico. El diagnóstico comprobó el destino aislado y el arnés preparó 0042 con el gestor de migraciones incluido en la imagen activa y un timeout mayor para esa provisión. Luego se corrigió una colisión del nombre del comando de prueba con un alias PowerShell. El cambio supervisado 0042→0044 usa el CLI intacto y las verificaciones de mantenimiento originales. [Primer intento](../../output/spec06-w7-a-r1/recovery-initial.json) · [Diagnóstico de la conexión](../../output/spec06-w7-a-r1/recovery-cli-initialization.json) · [Inicialización del arnés](../../output/spec06-w7-a-r1/recovery-harness-initialization.json).

El respaldo inicial 0042 se restauró en otra base de laboratorio. Verificó una copia de 401.910 bytes, SHA-256 `d5bf43784899242b6e2c28e6f5caf3d2e5945804c49df773e3e8713eaf41b428`, con los mismos 42 registros de migración, cinco posiciones, un recibo, un cliente y una ruta. El dump tardó 1,55 s y la restauración 7,84 s. El CLI verificó el destino y aplicó exactamente dos migraciones. El API y la Web integrados alcanzaron disponibilidad en 0044, con el mismo OID de la base. [Evidencia del ensayo](../../output/spec06-w7-a-r1/recovery.json).

| Etapa sobre la base de servicio | Readiness API | Posiciones ACK y persistidas | Recibos durables | Resultado funcional |
| --- | --- | ---: | ---: | --- |
| Versión equivalente a staging sobre 0042 | HTTP 200 | 5 | 1 | Web, un cliente y una ruta. |
| Candidata sobre 0044 | HTTP 200 | 10 | 2 | Web, cliente, ruta, mapa y preview con 10 posiciones. |
| API anterior directamente sobre 0044 | HTTP 503 esperado | — | — | Readiness rechazó el ledger incompatible. |
| Puente API y Web equivalente a staging sobre 0044 | HTTP 200 | 15 | 3 | Cliente, ruta y nuevo lote GPS. El reenvío devolvió el ACK exacto de la candidata. |
| Candidata reinstalada sobre 0044 | HTTP 200 | 20 | 4 | Cliente, ruta, mapa y preview con 20 posiciones. El mismo reenvío volvió a devolver el ACK intacto. |

**`ROLLBACK_0042_TO_TARGET_VALIDATION=PASS_LAB`**. El RTO fue de **40,31 s** desde el inicio del puente hasta confirmar disponibilidad de API y Web, lecturas autenticadas y un ACK firmado. El RPO observado fue de **cero posiciones aceptadas y cero recibos perdidos**. El puente conservó las cinco posiciones de 0042 y las cinco ya aceptadas en 0044, sumó otras cinco y la reinstalación agregó las cinco finales. Se conservaron las coordenadas, los tiempos, la evidencia del reloj y la identidad de cada evento. El reenvío no creó filas ni recibos duplicados. El mismo OID se conservó en las cuatro etapas, con 44 migraciones al final y cero actividad de evaluación comercial. [Readiness, datos y tiempos](../../output/spec06-w7-a-r1/recovery.json).
