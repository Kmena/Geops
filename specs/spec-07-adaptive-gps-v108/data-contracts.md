# Contratos y compatibilidad

## Evento local y wire

`event_id` y `installation_id/device_id` identifican de forma estable cada evidencia; `captured_at` es hora de fix y `received_at` es hora de servidor. Mantener `client_session_id`, assignment/policy revision, precisión, boot/ancla cuando el contrato actual lo exige. Agregar clasificación de movimiento/permanencia como metadato versionado, sin alterar el significado de LOCATION anterior. Una evidencia de permanencia incluye coordenada original, precisión y timestamp; no repetir una coordenada antigua para rellenar intervalos. Se conserva el wireVersion de cada pendiente tras actualizar.

El contrato actual de `BatchSync` usa `batch_id`, `persisted_at`, `accepted_event_ids`, `duplicate_event_ids`. El servidor confirma solo eventos efectivamente persistidos o duplicados de igual identidad/payload. El cliente cruza esos IDs con el lote enviado y elimina únicamente reconocidos; faltantes quedan pendientes con el mismo ID. ACK perdido/interrupción provocan replay idempotente. ACK fuera de lote o inconsistente se rechaza. Sesiones v1 y location v2/v3 existentes no se reinterpretan.

## SPEC-06

`position_event` y `commercial-extra-visits.ts` leen fixes originales ordenados por `captured_at,event_id` y evalúan geozona/600 s acumulados dentro de jornada explícita, vínculo dispositivo/agente y sesión. El nuevo umbral de movimiento solo reduce **puntos de recorrido presentados** si la evidencia de permanencia sigue llegando al motor. La salida/entrada de geozona <50 m, huecos GPS, cambios de jornada y posición tardía deben producir el mismo crédito que el algoritmo vigente. No sintetizar tiempo entre fixes ni usar heartbeat como GPS. `TrackProjection` de SPEC-06 simplifica la visualización y conserva discontinuidades; última referencia de movimiento, último fix válido y última comunicación son tres tiempos distintos. La frescura de comunicación debe calibrarse para sync 600 s, mientras la frescura GPS sigue basada en callbacks/fixes.

## Contrato de heartbeat propuesto

`heartbeat_id`, identidad, `apk_version`, `observed_at`, `last_callback_at`, `last_valid_fix_at`, `capture_state`, `movement_state`, `provider_state`, `network_state`, `service_state`, `permission_state`, `pending_count`, `oldest_pending_at`, `last_ack_at`, `battery_percent`. Cada campo opcional distingue desconocido de falso/cero. Reusar endpoint de diagnóstico si soporta semántica e idempotencia; si no, contrato aditivo versionado y gate API/Web. El servidor expone comunicación observada, no diagnóstico de apagado inferido.
