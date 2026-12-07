# SPEC-07 W3 — Cierre incremental de laboratorio

**Estado:** `SPEC07_W3_PARTIAL_LAB`. **W2 consolidado:** `PARTIAL_LAB`. La autorización W3 de 7 diciembre 2026 permite avanzar pese al estado W2; no autoriza release, instalación, MDM, staging, producción ni W4.

## Resultado

Haversine y clasificación >50 m implementados en sombra; primera referencia calificada y avances quedan en metadatos AES-GCM del mismo commit que su `LOCATION`. La referencia sobrevive ACK/reapertura JVM. Precisión ≥100 m deja movimiento desconocido; el fix original sigue persistido. UI y contrato diagnóstico API distinguen última observación válida de última captura; la alerta `GPS_CAPTURE_STALE` usa la primera cuando está disponible. `ProviderRecoveryPolicy` conserva los umbrales v16 y ahora usa última observación válida, de modo que callbacks inválidos no ocultan pérdida GPS; nunca usa última posición persistida. El filtro de descarte **no está activado**: SPEC-06 evalúa cada fix original y un cruce <50 m puede cambiar geozona. No hay contrato compacto ni prueba de equivalencia; activar descarte ahora arriesgaría evidencia comercial.

La proyección sombra en reposo 24 h clasifica 1 de 1.440 fixes como trayectoria (99,93 % teórico); la reducción **real** de `LOCATION` es 0 %. Movimiento 2/4/8/12 h proyecta 121/241/481/721 referencias de 1.440. El delta de bytes/escrituras no se midió y puede subir por metadatos; los payloads GPS transmitidos no se redujeron. No se midió ahorro HTTP ni AWS. El criterio ≥99 % real en reposo **no se cumple** y W3 no puede cerrar PASS.

## Calidad, continuidad y límites

La cola, timestamps, IDs, wire versions, autorización Corporate/Personal, almacenamiento W2 y sync 300 s permanecen intactos. No hay señal de pérdida de pendientes en pruebas JVM; faltan digest completo de capacidad, reboot Android y equivalencia comercial PostGIS. El watchdog no se modificó y no hay prueba física de GPS perdido/retornado. Memoria W2 sigue sin margen 25 %; W3 sombra no reduce backlog. Moto G06 y MDM siguen pendientes.

Pruebas locales: `movementFilterTest`, `syntheticTest`, `corporateContinuityTest`, `storagePauseTest`; Android Corporate unitario y ambos builds debug; API/Web unitarias, typecheck, build, lint y escáner de secretos pasaron. Lint conserva 38 advertencias previas. PostGIS sintético aplicó 45 migraciones y pasó ingesta mixta (70 aserciones) y continuidad (52); el contenedor/volumen se retiraron. Es regresión del contrato vigente, no prueba de equivalencia comercial W3. No se instaló APK ni se desplegó.

## Gates y recomendación

Completar contrato compacto autenticado y validación por observación, ACK/idempotencia, persistencia en PostGIS y equivalencia SPEC-06 (600 s, geozonas <50 m, jornada y huecos) antes de habilitar descarte; después medir reducción real, memoria, GPS recovery y builds/fixtures físicos. Mantener los gates W2 de antirollback transaccional, doble falla, ACK de revocación, evidencia ambigua, alerta crítica, firma/in-place, memoria y Moto G06. **No iniciar W4** hasta autorización expresa.

## Estados

```ini
SPEC07_W3_STATUS=SPEC07_W3_PARTIAL_LAB
SPEC07_W2_CONSOLIDATED_STATUS=PARTIAL_LAB
GPS_CAPTURE_AUDIT=PASS_CODE_REVIEW
GPS_50M_FILTER_IMPLEMENTED=SHADOW_ONLY
GPS_DISTANCE_CALCULATION=PASS_JVM
GPS_FIRST_VALID_POSITION=PASS_JVM_REFERENCE
GPS_MOVEMENT_REFERENCE_PERSISTENCE=PASS_JVM
GPS_REFERENCE_REBOOT_RECOVERY=PENDING_ANDROID
GPS_REFERENCE_ACK_INDEPENDENCE=PASS_JVM
GPS_MOVEMENT_ACCUMULATION=PASS_JVM
GPS_STATIONARY_CLASSIFICATION=PASS_JVM_SHADOW
GPS_MOVEMENT_CLASSIFICATION=PASS_JVM_SHADOW
GPS_NOISE_FILTERING=PARTIAL_LAB
GPS_PROVIDER_RECOVERY=PASS_UNIT_VALID_OBSERVATION_WITH_V16_TIMING
GPS_STALE_DETECTION_COMPATIBILITY=PASS_UNIT_LOCAL_API_WITH_FIELD_LIMITS
GPS_FALSE_STALE_ALERT_PREVENTION=PENDING_SERVER_CONTRACT
GPS_OFFLINE_CAPTURE_COMPATIBILITY=PASS_EXISTING_REGRESSION
GPS_CORPORATE_CONTINUITY=PASS_EXISTING_REGRESSION
GPS_PERSONAL_RESTRICTIONS=PASS_EXISTING_REGRESSION
GPS_STORAGE_FULL_PAUSE_PRESERVED=PASS_EXISTING_REGRESSION
GPS_STORAGE_AUTOMATIC_RESUME_PRESERVED=PASS_EXISTING_REGRESSION
GPS_LEGACY_PENDING_DATA_PRESERVED=PASS_EXISTING_REGRESSION
GPS_PENDING_DATA_INTEGRITY=PASS_JVM_WITH_LIMITS
GPS_TRAJECTORY_REDUCTION=ZERO_REAL_SHADOW_PROJECTION_ONLY
GPS_TOTAL_RECORD_REDUCTION=NOT_MEASURED_NO_FILTER
GPS_STORAGE_BYTES_REDUCTION=NOT_MEASURED_NO_FILTER
GPS_TRANSMISSION_BYTES_REDUCTION=0_PERCENT
GPS_MEMORY_DIAGNOSTIC=PARTIAL_CODE_REVIEW
GPS_MEMORY_RESIDUAL_RISK=OPEN_W2
COMMERCIAL_EVIDENCE_CONTRACT=DESIGNED_NOT_IMPLEMENTED
COMMERCIAL_600S_RULE_PRESERVED=UNCHANGED_INPUT
COMMERCIAL_GEOFENCE_CROSSING_COMPATIBILITY=PENDING_POSTGIS_EQUIVALENCE
COMMERCIAL_FIELD_CALIBRATION=PENDING_FIELD
SPEC05_MDM_COMPATIBILITY=UNCHANGED_PENDING_OPERATIONAL
SPEC06_COMMERCIAL_COMPATIBILITY=STRUCTURAL_ONLY
REGRESSION_TEST_STATUS=PARTIAL_LAB
W2_POLICY_ANTI_ROLLBACK_GATE=OPEN
W2_POLICY_DOUBLE_FAILURE_GATE=OPEN
W2_REVOCATION_ACK_GATE=OPEN
W2_AMBIGUOUS_EVIDENCE_GATE=OPEN
W2_CRITICAL_ALERT_GATE=OPEN
W2_MEMORY_GATE=OPEN
SPEC06_W6_R3_STATUS=PENDING
GPS_600S_TRANSMISSION_IMPLEMENTED=NO
GPS_NEW_ALIVE_SIGNAL_IMPLEMENTED=NO
APK_V108_RELEASE_READY=NO
APK_V108_INSTALLED=NO
MANAGEENGINE_MODIFIED=NO
OPERATIONAL_DATA_MODIFIED=NO
OPERATIONAL_WORKER_ENABLED=NO
STAGING_DEPLOYMENT_AUTHORIZED=NO
PRODUCTION_DEPLOYMENT_AUTHORIZED=NO
SPEC07_W4_AUTHORIZED=NO
```
