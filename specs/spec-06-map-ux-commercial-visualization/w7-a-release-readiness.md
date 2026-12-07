# W7-A · Decisión de preparación

**`SPEC06_W7_A_STAGING_BLOCKED`.** El inventario de solo lectura del 7 de diciembre de 2026 confirmó staging saludable en 0042. Se conservó el SHA activo `97e1b26f07b92cad8f4377e328075ce5f66893d4` y el HEAD de candidatura `554614115cfd6dcd026cbe5d6b732c336a2c904e` en `codex/spec06-map-ux-commercial-visualization`. La excepción concedida permite evaluar staging bajo sus condiciones de seguridad y recuperación.

1. El acceso al controlador verifica salud e imágenes, pero no la separación de producción, redes, volúmenes, credenciales, colas y alcance de los dispositivos. El inventario Docker privilegiado pide contraseña.
2. El ledger reportado está en 0042. El API activo requiere un ledger exacto y perdería readiness sobre 0044. Un respaldo fresco verificable y una recuperación ensayada que preserve GPS posterior al respaldo siguen pendientes.
3. La candidata exacta diverge del SHA activo y omite correcciones GPS Corporate que staging ya sirve. La revisión debe preservar el manejo de ventanas `MISSED` autorizadas, los diagnósticos tardíos de arranque y el estado de alerta hasta que exista evidencia de una captura nueva.

**Recomendación para la próxima decisión.** Mantener la versión activa. Para retomar W7-A hacen falta un SHA reconciliado con autorización de revisión, un inventario privilegiado de aislamiento y un ensayo de respaldo y recuperación para el salto 0042→0044. El inventario y el ensayo requieren un operador con acceso habilitado al canal protegido. [Preflight](w7-a-staging-preflight.md) · [Línea base](w7-a-staging-baseline.md) · [Manifiesto](w7-a-deployment-manifest.md) · [Respaldo y rollback](w7-a-backup-rollback.md).

| Control | Resultado W7-A |
| --- | --- |
| `STAGING_ISOLATION` | `BLOCKED` |
| `STAGING_RESOURCE_VALIDATION` | `PARTIAL` |
| `STAGING_BASELINE` | `PARTIAL` |
| `BACKUP_VALIDATION` | `BLOCKED` |
| `ROLLBACK_READINESS` | `BLOCKED` |
| `MIGRATION_VALIDATION` | `PARTIAL` · prefijo y checksums verificados por fuente; aplicación pendiente |
| `ARTIFACT_INTEGRITY` | `NOT_RUN` |
| `STAGING_DEPLOYMENT` | `BLOCKED` |
| `WORKER_DISABLED_VALIDATION` | `NOT_RUN` · sin activación durante W7-A; falta verificar el inventario efectivo |
| `FUNCTIONAL_MAP_VALIDATION` | `NOT_RUN` |
| `CHROMIUM_22_CHECKS` | `NOT_RUN` |
| `GPS_ACK_DISTRIBUTED` | `NOT_RUN` |
| `GPS_ACK_SYNCHRONIZED` | `NOT_RUN` |
| `GPS_BURST_RECOVERY` | `NOT_RUN` |
| `GPS_ACK_LOSS_RECOVERY` | `NOT_RUN` |
| `GPS_DATA_INTEGRITY` | `NOT_RUN` en staging |
| `MAP_HTTP_500_VALIDATION` | `NOT_RUN` |
| `MAP_HTTP_503_VALIDATION` | `NOT_RUN` |
| `WAL_PERFORMANCE_VALIDATION` | `NOT_RUN` |
| `SOAK_120_MIN_CONTINUOUS` | `NOT_RUN` |
| `STAGING_OBSERVATION_48H` | `NOT_RUN` |
| `SPEC07_ISOLATION` | `PASS` · alcance comprobado en Git y operación de solo lectura |
| `PRODUCTION_RELEASE_READINESS` | `BLOCKED` |

```ini
W6_R5_STATUS=PARTIAL
STAGING_DEPLOYMENT_AUTHORIZED=YES_CONDITIONAL
PRODUCTION_DEPLOYMENT_AUTHORIZED=NO
OPERATIONAL_WORKER_ENABLED=NO
COMMERCIAL_FIELD_CALIBRATION=PENDING_FIELD
W7_B_AUTHORIZED=NO
APK_MODIFIED=NO
SPEC07_MODIFIED=NO
DEVICE_UPDATE_AUTHORIZED=NO
```

`OPERATIONAL_WORKER_ENABLED=NO` expresa la autorización y configuración exigida para W7-A. El estado real del proceso figura por separado como pendiente de comprobación. No hubo publicación, migración, respaldo nuevo, restauración ni cambios de infraestructura. Los resultados de laboratorio W6-R5 conservan su alcance original. [Funcional](w7-a-functional-validation.md) · [Rendimiento](w7-a-performance-report.md) · [Ensayo continuo](w7-a-soak-report.md) · [Observación](w7-a-observation-report.md).
