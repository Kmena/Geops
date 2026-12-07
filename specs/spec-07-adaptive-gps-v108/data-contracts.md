# Contratos y compatibilidad

## Propuesta W3 de evidencia compacta (sin wire operativo)

El snapshot diagnóstico existente (schema 1) admite opcionalmente `gps.last_valid_observation_at` en UTC. Android lo envía desde la última observación persistida; API lo valida y `GPS_CAPTURE_STALE` prefiere esa hora, conservando fallback a `last_capture_at` para APK anteriores. No contiene coordenadas ni acredita visita. La cola de posiciones y su wire v3 permanecen sin cambios.

Para activar el filtro, el contrato futuro debe transportar un lote versionado de observaciones originales con un encabezado compartido de instalación, tenant, sesión, asignación, política y ancla, y entradas individuales con `event_id`, timestamp/elapsed originales, latitud, longitud, precisión y clasificación de calidad. El backend debe autenticar el lote, validar cada entrada con las mismas reglas de v3, preservar digest e idempotencia por ID y confirmar solo entradas persistidas. El worker SPEC-06 debe recibir observaciones para cruces <50 m, jornadas y permanencia de 600 s, incluso si no producen punto de trayectoria. Una geometría de geozona desconocida en Android impide descartar esas coordenadas. No se agrupan huecos de GPS como permanencia ni se usan heartbeat/supuestos temporales. Ninguna posición legacy se reescribe. El nuevo wire y su ingesta **no están implementados**; `LOCATION` v3 permanece intacto.

## Adenda W2-R2

El snapshot autenticado `/v1/device/diagnostics/snapshots` admite `storage_incident` opcional: UUID del incidente, estado `OPEN|RECOVERING|RESOLVED`, timestamps originales, causa cerrada y pendientes al abrir. El backend valida el objeto, lo guarda en el snapshot inmutable y genera el hallazgo `GPS_EXTENDED_DEAD_TIME_STORAGE_FULL` mientras esté abierto. El ACK actual confirma el snapshot, no una transición crítica individual; un contrato de alerta de primera clase sigue pendiente.

No se cambió el wire GPS ni su semántica de ACK. El ACK de revocación aplicada y el recibo separado de cuarentena ambigua son diseños pendientes en [w2-r2-revocation-ack-contract.md](w2-r2-revocation-ack-contract.md) y [w2-r2-ambiguous-evidence-reconciliation.md](w2-r2-ambiguous-evidence-reconciliation.md).

## Extensión W2-R1 Corporate

`GET /v3/device/config` conserva `schema_version: 2` y añade, solo para Corporate MDM, `tenant_id`, `corporate_decision` (`AUTHORIZE`, `REVOKE`, `NO_CHANGE`), `corporate_continuity: true` y `corporate_proof` con `algorithm: RS256`, payload JSON original en base64url y firma sobre `GEOPS-CORPORATE-POLICY-V1\n` seguida de los bytes originales. La verificación móvil usa una clave pública fijada en el APK y compara todos los campos interpretados con el payload firmado. La respuesta `/v2/device/config` anterior no añade esos campos y conserva el límite de 12 h. Una política sin prueba válida no autoriza continuidad persistente.

`gps_policy_delivery` conserva `offline_not_after` para v1/Personal y agrega `corporate_continuity`, decisión, payload y firma originales. La ingesta v3 solo ignora el límite temporal de entrega y de revisión para una entrega marcada Corporate; conserva identidad, instalación, tenant, revisión, reloj relativo por boot, geometría e idempotencia. Una revocación firmada emitida después del ancla impide aceptar bajo esa ancla posiciones fechadas desde la emisión; las anteriores se evalúan con su contrato original. Las posiciones rechazadas quedan pendientes en la cola local; una operación de conciliación supervisada para evidencia ambigua anterior a W2-R1 continúa pendiente.

## Contratos aditivos W3-R1 + W4

`GET /v1/admin/client-capabilities` expone `limits.min_radius_m=60`; `POST .../geofences` exige radio >=60 m para cada revisión nueva. Lectura de revisiones antiguas <60 m permanece válida; la auditoría es de solo lectura. Los diagnósticos v1 admiten campo opcional `signal_kind=ALIVE`, hora/precisión de referencia de trayectoria, estado de movimiento, observaciones válidas recientes y pendiente más antiguo, sin coordenadas. El ACK existente por `snapshot_id`/secuencia conserva deduplicación y no genera posición. Las posiciones v1/v2/v3 y los diagnósticos anteriores no cambian. `POST /v4/device/gps/batches` comparte sesión y asignación en el wire, mantiene cada fix exacto y expande a v3 bajo PoP/TLS; véase `w4-backend-ingestion-contract.md`. Un futuro lote comercial compacto deberá preservar IDs, timestamps, coordenadas, precisión, boot/ancla, asignación y política por observación o mediante cabecera común verificable; su ACK deberá cubrir todos los IDs persistidos antes de purgar bytes locales. El v4 actual no implementa ese tipo comercial ni su persistencia local.

## Evento local y wire

`event_id` y `installation_id/device_id` identifican de forma estable cada evidencia; `captured_at` es hora de fix y `received_at` es hora de servidor. Mantener `client_session_id`, assignment/policy revision, precisión, boot/ancla cuando el contrato actual lo exige. Agregar clasificación de movimiento/permanencia como metadato versionado, sin alterar el significado de LOCATION anterior. Una evidencia de permanencia incluye coordenada original, precisión y timestamp; no repetir una coordenada antigua para rellenar intervalos. Se conserva el wireVersion de cada pendiente tras actualizar.

El contrato actual de `BatchSync` usa `batch_id`, `persisted_at`, `accepted_event_ids`, `duplicate_event_ids`. El servidor confirma solo eventos efectivamente persistidos o duplicados de igual identidad/payload. El cliente cruza esos IDs con el lote enviado y elimina únicamente reconocidos; faltantes quedan pendientes con el mismo ID. ACK perdido/interrupción provocan replay idempotente. ACK fuera de lote o inconsistente se rechaza. Sesiones v1 y location v2/v3 existentes no se reinterpretan.

## SPEC-06

`position_event` y `commercial-extra-visits.ts` leen fixes originales ordenados por `captured_at,event_id` y evalúan geozona/600 s acumulados dentro de jornada explícita, vínculo dispositivo/agente y sesión. El nuevo umbral de movimiento solo reduce **puntos de recorrido presentados** si la evidencia de permanencia sigue llegando al motor. La salida/entrada de geozona <50 m, huecos GPS, cambios de jornada y posición tardía deben producir el mismo crédito que el algoritmo vigente. No sintetizar tiempo entre fixes ni usar heartbeat como GPS. `TrackProjection` de SPEC-06 simplifica la visualización y conserva discontinuidades; última referencia de movimiento, último fix válido y última comunicación son tres tiempos distintos. La frescura de comunicación debe calibrarse para sync 600 s, mientras la frescura GPS sigue basada en callbacks/fixes.

## Contrato de heartbeat propuesto

`heartbeat_id`, identidad, `apk_version`, `observed_at`, `last_callback_at`, `last_valid_fix_at`, `capture_state`, `movement_state`, `provider_state`, `network_state`, `service_state`, `permission_state`, `pending_count`, `oldest_pending_at`, `last_ack_at`, `battery_percent`. Cada campo opcional distingue desconocido de falso/cero. Reusar endpoint de diagnóstico si soporta semántica e idempotencia; si no, contrato aditivo versionado y gate API/Web. El servidor expone comunicación observada, no diagnóstico de apagado inferido.
