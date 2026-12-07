# Diseño de captura, movimiento, sync y telemetría

## Adenda W3 — reconciliación del diseño anterior

La instrucción W3 sustituye el alcance anterior de W3 que incluía sync 600 s; esa frecuencia y Alive Signal pasan a W4. Se implementó en laboratorio `MovementFilter` con Haversine y referencia durable en el mismo commit del fix. La decisión de calidad <100 m es conservadora y coincide con el gate de visita servidor, sin reescribir el fix. La persistencia de cada fix original continúa hasta demostrar equivalencia comercial de un contrato compacto. Por tanto las reducciones de la clasificación sombra no son reducciones reales del diario, API o PostGIS.

## Captura y calidad

El foreground service autorizado mantiene la solicitud de 60 s sin `minDistance=50m`. Por callback: registrar hora de recepción y hora original de fix; verificar política/ventana, boot y ancla monotónica; rechazar timestamp antiguo/futuro y coordenadas inválidas; registrar razón. La base ya rechaza fixes >120 s y precisión >10 km, pero esto no equivale a precisión adecuada para movimiento o geozona. Añadir una decisión de calidad separada. Velocidad y saltos incompatibles son evidencia de sospecha, no permiso de reescribir captura. Un fix antiguo no refresca `last_valid_fix`. Se medirá precisión del Moto G06 para aprobar umbrales.

## Movimiento y permanencia

Calcular distancia geográfica en metros entre fix cualificado y **última referencia de movimiento persistida** (Haversine o PostGIS equivalente probado). Si `distance > 50 m` y la incertidumbre permite confirmar movimiento, persistir nuevo punto y actualizar referencia en la misma escritura atómica. Si `<=50 m`, conservar referencia y persistir fix original como evidencia de permanencia. Ante calidad ambigua, persistir evidencia con `quality_state` y no acreditar movimiento ni permanencia comercial automáticamente. Referencia inicial se obtiene del primer fix cualificado; reinicio la recupera del estado. Histeresis/corroboración de saltos queda sujeta a calibración. La evaluación de geozona usa cada fix válido y la geometría de geozona, nunca solo el umbral de movimiento. En primera implementación no compactar: los fixes originales existentes y nuevos conservan `event_id`, `captured_at`, precisión y orden.

## Sincronización

Periódica: 600 s objetivo con fase estable derivada de identidad para distribuir 25 dispositivos. Extraordinaria: al recuperar Internet utilizable o fix válido tras pérdida GPS, solicitar pronto; un gate reúne disparos coincidentes y evita trabajos concurrentes. Reintento: backoff con jitter acotado; no usar la fase periódica para retrasar recuperación. Backlog: lotes limitados, pausa justa y progreso por ACK parcial. `NETWORK_TYPE_ANY` hace que Android programe solo con red que satisfaga su criterio; el monitor combina callbacks y sweep persistido. Wi-Fi conectado, VALIDATED y endpoint GEOPS alcanzable son observaciones distintas. Un probe usa TLS normal, timeout acotado y nunca elimina cola por fallo. Los parámetros de fase, jitter, lote y timeout se calibran en laboratorio. El envío nunca toma el lock de captura durante HTTP.

## Recuperación de proveedor

Registrar por separado última solicitud, callback, fix válido y fix persistido. Propuesta de laboratorio: advertir a 120 s sin válido, verificar/renovar solicitud a 180 s, evaluar proveedor alternativo a 300 s y alertar a 600 s. Comparar ausencia de callback con callbacks inválidos/antiguos; revisar permisos/proveedor/FGS antes de renovar. Limitar intentos por boot, cooldown y backoff; cancelar listener anterior antes de registrar otro; transición controlada de vuelta a Fused. Registrar recuperación solo tras fix nuevo válido, y solicitar sync una vez si la red sirve. La rama GPS v16 ya contiene política Fused 12 min y trial alterno de 180 s; debe integrarse y probarse, no borrarse sin revisión.

## Heartbeat y diagnóstico

Reusar `LifecycleDiagnostics`/`DiagnosticOutbox` cuando contrato y ACK permitan 600 s. Un heartbeat transporta identidad, versión, estado de captura/movimiento/proveedor/red/servicio/permisos, últimas horas de callback y fix válido, antigüedad de última posición, pendiente/oldest, último ACK y batería cuando disponibles. No duplicar coordenada si ya está en lote GPS; el campo de última posición solo se envía bajo permiso/contrato explícito. Sin red, guardar evento idempotente y enviar al recuperar. El heartbeat no aporta segundos de permanencia comercial. Diagnósticos equivalentes a CALLBACK_RECEIVED, FIX_ACCEPTED/REJECTED, MOVEMENT, STATIONARY, PERSISTED, PROVIDER_RECOVERY, NETWORK, UPLOAD y ACK, con contador acotado, muestreo y razones; sin coordenadas ni secretos en logs. Retener evidencia temporal suficiente para huecos de 7–10 min durante ensayo.

## Personal y MDM

El código compartido solo admite cambios que respeten `WORK_WINDOW` Personal frente a `CONTINUOUS` Corporate, permisos y apagado fuera de jornada. Mantener `com.geops.corporate` y `com.geops.personal` distintos. La política MDM puede diferir del repositorio: inspeccionar en piloto antes de afirmar el intervalo real.
