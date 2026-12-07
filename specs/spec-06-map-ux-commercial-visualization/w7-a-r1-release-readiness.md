# W7-A-R1 · Preparación de la candidata

**`SPEC06_W7_A_R1_PARTIAL`.** El puente de recuperación y la candidata pasan el ensayo de migración y recuperación en laboratorio. El aislamiento de staging y el respaldo fresco siguen bloqueados. La ráfaga local de 25 dispositivos pasó 2 s de ACK p95 y el ensayo de reconexión mantuvo íntegros los datos. La validación de rendimiento en staging permanece pendiente.

La rama `codex/spec06-w7-a-integrated-release` parte de `554614115cfd6dcd026cbe5d6b732c336a2c904e`. Las imágenes de laboratorio corresponden a la revisión funcional `57e62fddab0de45a8378e362d9c49802c59e85f7`. La línea operativa continúa en `97e1b26f07b92cad8f4377e328075ce5f66893d4`, esquema 0042.

La preparación de la candidata no otorga autorización para retomar el despliegue. El inventario privilegiado de staging y el respaldo fresco permanecen condicionados al operador autorizado. [Inventario](w7-a-r1-staging-isolation.md) · [Respaldo](w7-a-r1-backup-validation.md).

| Entregable | Registro |
| --- | --- |
| Auditoría, matriz, integración | [Divergencia](w7-a-r1-branch-divergence-audit.md) · [Matriz](w7-a-r1-capability-matrix.md) · [Integración](w7-a-r1-integration-report.md) |
| Ledger, puente y ensayo | [Reconciliación](w7-a-r1-migration-reconciliation.md) · [Diseño](w7-a-r1-recovery-design.md) · [Ensayo](w7-a-r1-recovery-lab-report.md) |
| Verificación y plan futuro | [Regresiones](w7-a-r1-gps-regression.md) · [Manifiesto](w7-a-r1-release-manifest.md) |

| Control | Estado |
| --- | --- |
| `BRANCH_DIVERGENCE_AUDIT` | PASS |
| `GPS_ACTIVE_FIXES_PRESERVED` | PASS en código y regresiones específicas, con clientes de laboratorio |
| `SPEC06_FEATURES_PRESERVED` | PASS de integración de fuente, PostGIS y Chromium |
| `INTEGRATED_RELEASE_CANDIDATE` | PASS_LAB. API y Web fijados por digest local. |
| `MIGRATION_RECONCILIATION` | PASS para el prefijo histórico y los dos SQL aditivos |
| `SCHEMA_COMPATIBILITY` | PASS_LAB. Equivalente activo acepta 0042 y rechaza 0044, candidata y puente disponibles en 0044. |
| `RECOVERY_IMAGE_READINESS` | PASS_LAB. API y Web disponibles con el ledger exacto y puerta abierta. |
| `ROLLBACK_0042_TO_TARGET_VALIDATION` | PASS_LAB. RTO 40,31 s y RPO de cero posiciones aceptadas. |
| `POST_MIGRATION_GPS_PRESERVATION` | PASS_LAB. 20/20 posiciones y 4/4 recibos al reinstalar. Se verificaron los reenvíos sin duplicados. |
| `GPS_REGRESSION_VALIDATION` | PARTIAL. Integridad completa en las dos reconexiones. ACK p95 de 3,80 y 4,86 s, con 15 respuestas cartográficas HTTP 503 en la segunda. |
| `SPEC06_REGRESSION_VALIDATION` | PASS. 22 comprobaciones requeridas, 15 comerciales y 12 de recorrido. |
| `STAGING_ISOLATION` | BLOCKED por autenticación privilegiada y acreditación comparativa pendientes |
| `FRESH_BACKUP_VALIDATION` | BLOCKED por acceso y aislamiento de staging |
| `STAGING_DEPLOYMENT_READINESS` | BLOCKED |
| `SPEC07_ISOLATION` | PASS |
| `OPERATIONAL_ISOLATION` | PASS para el alcance de R1. El inventario privilegiado pendiente mantiene abierto su propio control. |

```ini
W6_R5_STATUS=PARTIAL
STAGING_DEPLOYED=NO
STAGING_MIGRATED=NO
PRODUCTION_DEPLOYMENT_AUTHORIZED=NO
OPERATIONAL_WORKER_ENABLED=NO
COMMERCIAL_FIELD_CALIBRATION=PENDING_FIELD
W7_B_AUTHORIZED=NO
APK_MODIFIED=NO
SPEC07_MODIFIED=NO
```

El estado real del worker en staging se verificará en el inventario. La fase de laboratorio conserva el worker apagado.

Para retomar W7-A, el operador autorizado debe completar el inventario, certificar la separación, verificar un respaldo fresco mediante restauración descartable y comprobar que el procedimiento protegido puede activar el puente 0044. La promoción, la migración real y las pruebas nominales de staging requieren la autorización explícita siguiente. [Manifiesto futuro](w7-a-r1-release-manifest.md).
