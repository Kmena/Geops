# SPEC-07 W4-R2 — Alive consolidado, cierre de laboratorio

**Estado:** `SPEC07_W4_R2_PARTIAL_LAB`. **Rama:** `codex/spec07-adaptive-gps-v108`. **Base:** `dec61f18018e37b4552ce0b764bc722280688959`. El contrato combinado y la reducción de solicitudes están demostrados en loopback y JVM. Persisten ensayos de proceso/reinicio, fallo de respuesta HTTP real en Android y cadencia física; por ello no se declara PASS global.

## Contrato y ACK

`POST /v4/device/gps/batches` acepta `diagnostic_snapshot` opcional dentro del PoP existente. El GPS mantiene su parseo, límite de 256 KiB para eventos, batch ID, digest y ACK. El servidor confirma Alive mediante `diagnostic_ack` de secuencia/boot y GPS mediante `accepted_event_ids`/`duplicate_event_ids` por separado. Un diagnóstico inválido produce `diagnostic_error` y no bloquea un lote GPS válido. En 202, Alive puede quedar confirmado mientras el ID GPS permanece pendiente. En replay de la misma solicitud ambos recibos son idempotentes. El outbox Android conserva Alive hasta validar su propio `snapshot_id` y `accepted_event_ids`; el journal GPS no se quita por ese recibo. El endpoint `/v1/device/diagnostics/snapshots` permanece para Alive sin GPS, fallback y APK anteriores. v1/v2/v3 siguen sin nuevos campos obligatorios.

`BatchSync` adjunta solo el snapshot ya preparado en el outbox cifrado; el worker mantiene `UploadDrainGate` durante el drenaje Alive para evitar envíos paralelos. Si un servidor previo rechaza el campo opcional con 422 sin IDs GPS inválidos, se reintenta el mismo GPS sin Alive y se conserva el snapshot. La consolidación no transforma Alive en trayectoria ni evidencia comercial.

## Medición

En PostGIS sintético con Fastify escuchando en `127.0.0.1`, el mismo escenario GPS+Alive requirió **2 solicitudes HTTP separadas** frente a **1 solicitud combinada**: **50 % menos solicitudes** para ese par. JSON de petición: **1.422 bytes separados** frente a **1.445 bytes combinados** (**23 bytes más**). Esta cifra excluye cabeceras PoP, TLS, TCP y retransmisiones; no demuestra ahorro total de bytes ni frecuencia física. Alive-only conserva una solicitud. La integración GPS mixta cerró **89 aserciones**, incluidas autenticación v4, recibos independientes, replay, 202 parcial, diagnóstico inválido y clientes legacy. El wire JVM validó que un ACK Alive no retira GPS pendiente y que un ACK GPS sin `diagnostic_ack` no retira Alive. La suite raíz, build y lint se registran en el cierre de ejecución.

## Gates independientes

```ini
SPEC07_W4_R2_STATUS=SPEC07_W4_R2_PARTIAL_LAB
ALIVE_GPS_CONSOLIDATION=PASS_LOOPBACK_AND_JVM
ALIVE_ONLY_TRANSMISSION=PRESERVED_LEGACY_ENDPOINT
COMBINED_ACK_INTEGRITY=PASS_SYNTHETIC
PARTIAL_ACK_RECOVERY=PASS_SYNTHETIC_202
LEGACY_CONTRACT_COMPATIBILITY=PASS_SYNTHETIC
LEGACY_COMPATIBILITY=PASS_SYNTHETIC
HTTP_REQUEST_REDUCTION=50_PERCENT_EQUIVALENT_PAIR_LOOPBACK
HTTP_PAYLOAD_BYTES_REDUCTION=NO_COMBINED_PLUS_23_BYTES
COMMERCIAL_EVIDENCE_PRESERVATION=PASS_JVM_AND_POSTGIS
W4_REGRESSION_VALIDATION=PARTIAL_LAB_PENDING_ANDROID_INTERRUPTION
```

Quedan pendientes pérdida real de respuesta, reinicio durante transmisión, concurrencia Android foreground/job bajo Doze, medición completa de cabeceras/TLS y ejecución física. Ninguna APK fue instalada ni se modificaron dispositivos, MDM, SPEC-06, staging o producción.

## Cierre de pruebas

La suite raíz completó **190 pruebas sin fallos**. `npm run build` pasó; `npm run lint` pasó con 38 advertencias ya existentes y `npm run security:scan` revisó 1.330 archivos sin hallazgos. La regresión JVM `combinedAliveWireTest`, `compactWireTest`, `movementFilterTest` y `storagePauseTest` pasó. Android Corporate y Personal completaron **24 tests unitarios sin fallos**, builds debug y lint de ambos flavors. La preparación combinada respeta 600 s entre snapshots ordinarios; instalación, ciclo de vida o un incidente de almacenamiento pueden adelantar el envío.
