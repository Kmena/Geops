# W2-R1 — conciliación de posiciones pendientes y revocaciones

El dispositivo conserva `event_id`, payload original, timestamp de captura, precisión, `capture_anchor_id`, versión de asignación y wire version. Un 401/403 o respuesta sin ACK no elimina registros. El servidor exige identidad y tenant activos, revisión entregada, coordenadas/precisión válidas, controles de tiempo e idempotencia; la continuidad Corporate solo se aplica a entregas marcadas por el backend y firmadas. El límite de 12 h continúa para entregas Personal/v1.

## Clasificación auditable

| Estado | Criterio | Acción |
|---|---|---|
| VÁLIDA | Prueba Corporate auténtica de esa instalación/tenant y revisión conocida al capturar; no consta revocación aplicada localmente; validaciones de ingesta satisfechas | Aceptar con ID/timestamp original; ACK idempotente |
| RECHAZADA | Manipulación, identidad/tenant erróneos, evidencia posterior a revocación verificablemente aplicada o contrato inválido | Rechazo explícito; conservar en cola/cuarentena local y registrar código, sin ACK de borrado |
| PENDIENTE_REVISIÓN | Posición legacy >12 h sin prueba persistente, intervalo de revocación emitida pero aún no recibida, reloj/retención ambiguos | Mantener sin reescribir; revisión restringida con evidencia de entrega y tiempos de emisión, recepción verificable y aplicación |

Una revocación remota emitida mientras el equipo está desconectado no prueba recepción. Su `server_time` es emisión; `corporateReceivedAtMs` y `corporateRevocationAppliedAtMs` locales son evidencia de recepción/aplicación, pero el backend todavía no recibe un ACK de aplicación independiente. La ingesta posterior a revocación remota de un dispositivo ya inactivo conserva el rechazo explícito; no se fuerza aceptación de registros dudosos. Para resolverlos se necesita una operación de conciliación supervisada, autorizada por privacidad y tenant, con decisiones por ID, evidencia íntegra y auditoría. La API actual no incluye esa operación; `PENDING_REVIEW` es un gate, no una aceptación tácita.

Antes/después de migración, recuperación o compactación se comparan conteo y SHA-256 por `id|payload|timestamp|wireVersion`. Los registros legacy afectados por `offline_not_after` no reciben una autorización nueva retroactiva. Ningún filtro de movimiento, cambio de timestamps, regeneración de IDs ni eliminación por edad forma parte de W2-R1.
