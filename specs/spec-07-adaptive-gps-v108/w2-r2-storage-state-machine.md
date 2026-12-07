# W2-R2 — Máquina de estados de almacenamiento

| Estado lógico | Disparador | Acción |
|---|---|---|
| `STORAGE_NORMAL` | Uso <70 % | Captura según política. |
| `STORAGE_WARNING` / `STORAGE_HIGH` / `STORAGE_CRITICAL` | 70 / 85 / 95 % por bytes o registros | Aviso existente; no borrar ni detener antes de fallo de admisión. |
| `STORAGE_EXHAUSTED` | Primer rechazo de admisión por registros, bytes o reserva física | Persistir incidente `OPEN` con causa, conteo e inicio. |
| `CAPTURE_PAUSED_STORAGE` | Incidente durable `OPEN` | Desregistrar listener; conservar foreground y subida. |
| `STORAGE_RECOVERING` | Bajada de pendientes tras ACK | Compactar sin borrar pendientes; comprobar ambos límites y reserva. |
| `CAPTURE_RESUMED` | <70 % y política/Android permiten captura | Persistir `RESOLVED`; `tick()` puede registrar GPS. |

El identificador del incidente permanece estable desde `OPEN` hasta `RESOLVED`; otro intento durante la pausa devuelve el mismo. El control de 8 KiB tiene dos ranuras cifradas, nonce nuevo por transición, AAD con dispositivo e instalación, secuencia y `fsync`. Una escritura interrumpida conserva la ranura válida anterior; si ninguna autentica, se falla cerrado. Un archivo local eliminado completamente no puede distinguirse de una instalación nueva mediante el archivo solo: es un riesgo de rollback local pendiente de una marca independiente de AndroidKeyStore.

El scheduler de ventanas cancela el arranque GPS mientras la pausa está abierta; el job de subida puede resolverla tras ACK y volver a conciliar la ventana. Android todavía puede restringir el arranque del foreground service en segundo plano; se necesita prueba física.
