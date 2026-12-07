# SPEC-07 W4-R1 — Cierre de laboratorio

**Fecha:** 7 diciembre 2026. **Estado:** `SPEC07_W4_R1_PARTIAL_LAB`. W3 y W4 consolidados permanecen `PARTIAL_LAB`; W2 permanece `PARTIAL_LAB`. La implementación activa efectivamente el filtro >50 m en Corporate debug y preserva evidencia comercial exacta, pero Alive todavía viaja por un endpoint separado, el número de registros/escrituras por fix no disminuyó y faltan gates físicos y de W2. No corresponde declarar `PASS_LAB`, release ni instalación.

## Arquitectura y contrato

El Alive autenticado de diagnóstico conserva su outbox cifrado, secuencia y ACK; añade `gps.pending_commercial_evidence`. No crea trayectoria ni acredita permanencia. El detalle comercial viaja como tag 2 de wire v4 dentro del lote GPS autenticado, con tupla de nueve elementos (ID, timestamp, coordenadas, precisión, boot y anclaje temporal). `EVIDENCE` guarda exactamente el fix en el diario AES-GCM, recupera tras reapertura y compactación y solo sale de pendientes tras ACK individual. No se generan posiciones periódicas adicionales. El servidor exige entrega Corporate continua firmada, identidad y tenant coherentes; conserva las validaciones de sesión, anclaje y tiempo, y almacena tag 2 en `gps_compact_commercial_evidence`. La vista `gps_visit_observation` combina esta evidencia con `position_event` para SPEC-06; trayectoria y mapa siguen leyendo solo posiciones originales. La migración 0046 es aditiva.

La activación de descarte de trayectoria requiere simultáneamente `BuildConfig.DEBUG`, flavor Corporate, política Corporate MDM continua válida y wire v4. El flavor Personal y el valor predeterminado sin flag conservan `LOCATION` por cada fix. La referencia de movimiento persiste independientemente de ACK. La recuperación del proveedor GPS y la continuidad offline anteriores siguen aplicándose; no se verificaron físicamente en esta wave.

## Mediciones y equivalencia

| Indicador | Antes | Después W4-R1 | Alcance de evidencia |
|---|---:|---:|---|
| Trayectoria inmóvil ideal de 24 h, fix cada 60 s | 1.440 `LOCATION` | 1 `LOCATION` + 1.439 `EVIDENCE` | Simulación; **99,93 %** menos filas de trayectoria |
| Registros locales totales | 1.440 | 1.440 | **0 %** de reducción; 1 append/fsync por fix |
| Diario local AES-GCM | 2.123.391 bytes | 1.825.061 bytes | Benchmark JVM 512 MiB/tmpfs, **14,05 %** menos |
| Payload de 12 observaciones inmóviles | 5.501 bytes v3 | 2.525 bytes v4 | JSON fixture, **54,10 %** menos; excluye TLS, cabeceras y Alive |
| Tupla PostGIS | 301 bytes | 285 bytes | Misma observación; longitud de tupla |
| Tabla + índices PostGIS para 1.440 filas | 991.232 bytes | 679.936 bytes | Transacción sintética revertida; **31,41 %** menos |
| Solicitudes de lote GPS | 1 | 1 | **0 %** de reducción; Alive aparte |
| Escrituras locales por fix | 1 | 1 | **0 %** de reducción de operaciones; bytes físicos no medidos |

El fixture de controlador produjo `LOCATION`, `EVIDENCE`, `LOCATION` para fixes a 0/40/55 m de la referencia; Personal produjo tres `LOCATION`. La regla comercial de **600 s acumulados** no cambió. La suite pura confirmó 660 s estacionarios, interrupciones sin permanencia inventada y cruces inferiores a 50 m visibles con geozonas de 60 y 100 m. En PostGIS, SPEC-06 R2 completó **27/27** aserciones con datos legacy y **27/27** con evidencia compacta: 540 s incompletos, 600 s completos, visita extra y cumplimiento equivalentes. Coordenadas, precisión, IDs y timestamps originales se conservaron. La calibración física de geozonas continúa pendiente.

El benchmark local reabrió los **1.440 IDs** únicos por variante sin OOM. En la repetición instrumentada, p50/p95/p99 de persistencia fueron **0,783/1,664/2,584 ms** baseline y **0,433/0,736/0,884 ms** adaptativo; reapertura **470/171 ms**. El mayor heap usado muestreado fue **61,4/120,3 MB** y CPU del proceso **7,06/2,52 s**, respectivamente. La variante adaptativa corrió después de la baseline en el mismo proceso; el orden y la recolección de basura impiden atribuir esas diferencias de heap/CPU al formato. Un benchmark anterior dio p95 **7,988/1,368 ms**. No se midieron pico exacto, RSS Android, energía ni escritura flash real; estos valores no representan Moto G06. La capacidad preliminar del scheduler sintético fue **25 dispositivos/200 ventanas/2.137 ms**, **50/400/5.139 ms** y **100/800/10.902 ms**, con cuatro aserciones por escala. No prueba 100 móviles simultáneos ni ingesta/PoP extremo a extremo.

## Integridad y regresión

Las pruebas JVM verificaron recuperación del registro cifrado tras reapertura y compactación, persistencia de referencia y remoción solo tras ACK. La integración con entrega Corporate firmada guardó tag 2 con ID/timestamp intactos, cero `position_event` para ese ID y replay idempotente. La ruta rechazó tag 2 no Corporate. La migración 0046 pasó **46/46** en base PostGIS descartable y el upgrade 0042 poblado → 0046 conservó agente, cliente y sitio sintéticos. GPS mixto pasó **81** aserciones. Parser/Alive/equivalencia pasaron **16/16**; suite unitaria API, suite raíz de repositorio, typecheck, build raíz API/contracts/Web, lint, escáner de secretos y builds Corporate/Personal debug pasaron. No se instaló ninguna APK. La prueba de scheduler pasó 25/50/100 por separado. La regresión completa SPEC-05, GPS v16, Android físico, interrupciones de red/energía y concurrencia de captura/ACK/compactación siguen pendientes; ver [regresión](w4-r1-regression-report.md).

## Pendientes y recomendación

W2 conserva abiertos antirollback transaccional, confirmación durable de revocación aplicada, conciliación restringida de evidencia ambigua, alerta crítica remota y márgenes de memoria/almacenamiento y MDM físico. Para una autorización futura de W5, priorizar consolidar Alive y lote GPS en una solicitud autenticada con ACK separado, medir tráfico completo y escrituras flash, validar Moto G06 y cerrar los gates W2 antes de release. W5 no se inició.

**Rama:** `codex/spec07-adaptive-gps-v108`. **HEAD inicial:** `92c2baf31729dabe1f022810a466896aa7709766`. **Commit de cierre/HEAD final:** el commit que contiene este informe; hash verificado en la respuesta de cierre. **Worktree al inicio:** limpio; los cambios W4-R1 se entregan en esta rama. No se tocó `main`, ManageEngine, staging, producción, dispositivos ni datos operativos; no se activó el worker comercial operativo.

## Estados verificables

```ini
SPEC07_W4_R1_STATUS=SPEC07_W4_R1_PARTIAL_LAB
SPEC07_W3_CONSOLIDATED_STATUS=SPEC07_W3_PARTIAL_LAB
SPEC07_W4_CONSOLIDATED_STATUS=SPEC07_W4_PARTIAL_LAB
SPEC07_W2_CONSOLIDATED_STATUS=PARTIAL_LAB

GPS_50M_FILTER_IMPLEMENTED=YES
GPS_50M_FILTER_ENABLED_LAB=CORPORATE_DEBUG_SIGNED_POLICY_V4
GPS_PERIODIC_STATIONARY_TRAJECTORY_DISABLED=YES_LAB
GPS_MOVEMENT_REFERENCE_PERSISTENCE=PASS_JVM
GPS_PROVIDER_RECOVERY_COMPATIBILITY=PARTIAL_LAB

GPS_ALIVE_EXPANDED=PARTIAL_LAB_PENDING_EVIDENCE_COUNT
GPS_ALIVE_COMPACT_EVIDENCE=SEPARATE_AUTHENTICATED_V4_BATCH
GPS_ALIVE_TRANSMISSION_CONSOLIDATION=PENDING
GPS_ALIVE_NO_FAKE_TRAJECTORY=PASS_LAB

COMMERCIAL_COMPACT_EVIDENCE_DURABLE=PASS_JVM
COMMERCIAL_COMPACT_EVIDENCE_OFFLINE=PASS_JVM
COMMERCIAL_EVIDENCE_REBOOT_RECOVERY=PENDING_ANDROID
COMMERCIAL_EVIDENCE_ACK_INTEGRITY=PARTIAL_LAB
COMMERCIAL_EVIDENCE_EQUIVALENCE=PASS_SYNTHETIC_POSTGIS
COMMERCIAL_600S_RULE_PRESERVED=PASS_LAB
COMMERCIAL_GEOFENCE_CROSSING_COMPATIBILITY=PASS_SYNTHETIC
COMMERCIAL_GEOFENCE_MIN_RADIUS_60M=PRESERVED
COMMERCIAL_GEOFENCE_DEFAULT_RADIUS_100M=PRESERVED
COMMERCIAL_FIELD_CALIBRATION=PENDING_FIELD

GPS_TRAJECTORY_REDUCTION=99.93_PERCENT_IDEAL_24H_SIMULATED
GPS_TOTAL_RECORD_REDUCTION=0_PERCENT
GPS_LOCAL_STORAGE_BYTES_REDUCTION=14.05_PERCENT_JVM_TMPFS
GPS_BACKEND_STORAGE_REDUCTION=31.41_PERCENT_SYNTHETIC_1440_ROWS
GPS_PHYSICAL_WRITES_REDUCTION=UNMEASURED_OPERATIONS_UNCHANGED
GPS_TRANSMISSION_BYTES_REDUCTION=54.10_PERCENT_JSON_FIXTURE_ONLY
GPS_HTTP_REQUEST_REDUCTION=0_PERCENT_GPS_BATCH_ONLY_TOTAL_UNMEASURED

GPS_600S_TRANSMISSION=PARTIAL_LAB_NEW_POLICIES
GPS_JITTER_60S=PARTIAL_LAB
GPS_CONNECTIVITY_RECOVERY=PARTIAL_LAB_FOREGROUND
GPS_WIFI_WITHOUT_VALIDATED_RECOVERY=PARTIAL_LAB_FOREGROUND
GPS_LEGACY_PROTOCOL_COMPATIBILITY=PASS_LAB
GPS_PENDING_DATA_INTEGRITY=PARTIAL_LAB
GPS_PENDING_COMMERCIAL_EVIDENCE_INTEGRITY=PASS_JVM_POSTGIS
GPS_MEMORY_PROFILE=PARTIAL_JVM_SAMPLED_HEAP_NO_RSS

GPS_CAPACITY_25_DEVICES=PASS_SCHEDULER_SYNTHETIC
GPS_CAPACITY_50_DEVICES=PASS_SCHEDULER_SYNTHETIC
GPS_CAPACITY_100_DEVICES=PASS_SCHEDULER_SYNTHETIC

CORPORATE_OFFLINE_CONTINUITY=PARTIAL_LAB_PRESERVED
PERSONAL_RESTRICTIONS_PRESERVED=PASS_LAB
GPS_STORAGE_FULL_PAUSE_PRESERVED=PARTIAL_LAB_W2
GPS_STORAGE_AUTOMATIC_RESUME_PRESERVED=PARTIAL_LAB_W2
SPEC05_MDM_COMPATIBILITY=PENDING_FIELD
SPEC06_COMMERCIAL_COMPATIBILITY=PASS_SYNTHETIC_POSTGIS
REGRESSION_TEST_STATUS=PARTIAL_LAB

W2_CRITICAL_RELEASE_GATES=OPEN
SPEC06_W6_R3_STATUS=PENDING

APK_V108_RELEASE_READY=NO
APK_V108_INSTALLED=NO
MANAGEENGINE_MODIFIED=NO
OPERATIONAL_DATA_MODIFIED=NO
OPERATIONAL_WORKER_ENABLED=NO
STAGING_DEPLOYMENT_AUTHORIZED=NO
PRODUCTION_DEPLOYMENT_AUTHORIZED=NO
SPEC07_W5_AUTHORIZED=NO
```
