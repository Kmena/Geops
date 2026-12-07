# SPEC-07 W2 — cierre de laboratorio

## Resultado

**`SPEC07_W2_PARTIAL`**. La cola AES-GCM v2 con diario segmentado, checkpoint y ACK protegido conservó 54 000 posiciones sintéticas (43 200 + 25 %) en 27,53 MiB de checkpoint dentro de cuota activa de 128 MiB. La migración v1 de 0–10 000, los cortes simulados y la recuperación de almacenamiento lleno pasaron. No se autoriza release ni W3: persiste una discrepancia de autorización offline local/servidor, falta el artefacto/certificado Corporate instalado y no hay validación de memoria, espacio ni actualización in-place en Moto G06. La exploración 86 400 falló por memoria durante compactación.

## Arquitectura y evidencia

Diario append-only de frames AES-GCM con AAD y secuencia, segmentos de 4 MiB, checkpoint por generación, manifiesto atómico y v1 intacto. `BatchSync` elimina solo IDs con ACK durable validado; la cola rechaza borrado/cambio de contenido sin él. Tope 100 000 registros/128 MiB y reserva física de 64 MiB. Al llenarse, la nueva lectura se informa como `BUFFER_UNAVAILABLE`, sin adelantar captura ni sobrescribir pendientes; tras un ACK válido puede reanudarse. Véanse [arquitectura](w2-storage-architecture.md), [integridad](w2-data-integrity-report.md), [recuperación](w2-recovery-test-report.md) y [política de lleno](w2-storage-full-policy.md).

Dos mediciones de 54 000 tuvieron p50/p95/p99 de persistencia 400/917/1 064 y 358/756/862 ms; reapertura 1 495 y 10 501 ms; compactación 6 367 y 18 775 ms. La arquitectura anterior en 9 000 registró 1 956/3 062/3 483 ms. Son corridas independientes en contenedor, no medición Moto; [rendimiento](w2-performance-report.md). Migración 10 000 en 1 403 ms, digest e IDs conservados; [matriz](w2-migration-test-report.md).

La revisión [offline](w2-offline-authorization-review.md) recomienda mantener 12 h mientras seguridad decide y alinear la evaluación v2 del cliente con la ingesta del servidor. **Capacidad para guardar** 30 días no equivale a permiso de capturar durante 30 días. Para Corporate, certificado y versionCode realmente instalados faltan: [ManageEngine](w2-mdm-upgrade-compatibility.md) queda `PENDING_VERIFICATION`. Personal conserva jornada y OFF fuera de ella. SPEC-06 conserva el payload y la regla comercial 600 s; no se implementaron 50 m, envío 600 s ni Alive Signal nuevo.

La [regresión local](w2-regression-report.md) pasó: 17 unitarias Corporate, Personal `NO-SOURCE`, 85 API, 91 Web, siete suites GPS/PostGIS, ocho comerciales/worker, 44 migraciones, builds debug, lint, typecheck, contratos y escáner. CI remoto, actualización MDM real y dispositivo Moto G06 quedaron fuera de este laboratorio. El primer benchmark comercial bajo carga falló por p95; en base limpia y sin Gradle simultáneo pasó 955/835/1 118 ms para 1/7/31 días.

## Estados obligatorios

```ini
SPEC07_W2_STATUS=SPEC07_W2_PARTIAL
GPS_STORAGE_AUDIT=PASS_LAB
GPS_STORAGE_ARCHITECTURE=PASS_LAB
GPS_STORAGE_30D_CAPACITY=PASS_LAB_SYNTHETIC
GPS_STORAGE_60D_EXPLORATORY=FAIL_OOM_512M
GPS_STORAGE_ENCRYPTION=PASS_LAB
GPS_STORAGE_FULL_HANDLING=PASS_LAB
GPS_STORAGE_COMPACTION=PASS_LAB_54000
GPS_PENDING_DATA_INTEGRITY=PASS_LAB
GPS_ACK_SAFE_DELETION=PASS_LAB
GPS_LEGACY_QUEUE_MIGRATION=PASS_LAB
GPS_MIGRATION_INTERRUPTION_RECOVERY=PASS_LAB
GPS_REBOOT_RECOVERY=PASS_LAB_SIMULATED
GPS_CLOCK_MANIPULATION_PROTECTION=PASS_LAB_EXISTING
GPS_OFFLINE_AUTHORIZATION_12H_REVIEW=COMPLETE
GPS_OFFLINE_AUTHORIZATION_POLICY=PENDING_SECURITY_DECISION
GPS_CORPORATE_STORAGE_COMPATIBILITY=PASS_LAB_DEBUG
GPS_PERSONAL_STORAGE_COMPATIBILITY=PASS_LAB_DEBUG
GPS_MDM_UPGRADE_COMPATIBILITY=PENDING_VERIFICATION
GPS_STORAGE_PERFORMANCE=PARTIAL_LOW_END_UNMEASURED
SPEC06_COMMERCIAL_COMPATIBILITY=PASS_LAB
REGRESSION_TEST_STATUS=PASS_LOCAL_WITH_LIMITS
SPEC06_W6_R3_STATUS=PENDING
COMMERCIAL_FIELD_CALIBRATION=PENDING_FIELD
GPS_50M_FILTER_IMPLEMENTED=NO
GPS_600S_TRANSMISSION_IMPLEMENTED=NO
GPS_NEW_ALIVE_SIGNAL_IMPLEMENTED=NO
APK_V108_RELEASE_READY=NO
APK_V108_INSTALLED=NO
MANAGEENGINE_MODIFIED=NO
OPERATIONAL_DATA_MODIFIED=NO
OPERATIONAL_WORKER_ENABLED=NO
STAGING_DEPLOYMENT_AUTHORIZED=NO
PRODUCTION_DEPLOYMENT_AUTHORIZED=NO
SPEC07_W3_AUTHORIZED=NO
```

## Puertas siguientes

Resolver explícitamente la autorización offline v2 y su contrato de ingesta; obtener la APK/certificado realmente instalados; probar upgrade in-place y 54 000 pendientes en hardware exclusivo de laboratorio con perfilado de memoria/espacio/batería. La regresión PostGIS/comercial, la comprobación final de reserva física y el rebuild/lint de ambos flavors pasaron. W3 requiere autorización independiente. Ningún dispositivo operativo, ManageEngine, staging, producción, dato operativo o worker comercial operativo fue intervenido en W2.
