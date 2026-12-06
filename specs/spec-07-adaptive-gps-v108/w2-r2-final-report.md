# SPEC-07 W2-R2 — Informe de cierre de laboratorio

**Estado:** `SPEC07_W2_R2_PARTIAL_LAB`. **W2 consolidado:** `SPEC07_W2_PARTIAL_LAB`. Rama `codex/spec07-adaptive-gps-v108`; inicio W2-R2 `1cf94e52cb7059e9060d56fdc9203045c5ce76b5`. La documentación de este informe refleja el código del worktree; HEAD/commit final se registran al cerrar la ejecución. No se instaló APK ni se desplegó.

## Comportamiento alcanzado

Al primer fallo de persistencia por registros, bytes o reserva física, la APK guarda un incidente cifrado de control antes de retirar el listener GPS. La cola GPS permanece intacta y siguen disponibles el worker de transmisión y la consulta de política. La pausa se recupera tras proceso/reapertura en la prueba JVM; el scheduler evita despertares GPS mientras siga `OPEN/RECOVERING`. Tras ACK específicos, compactación y ocupación estrictamente <70 % por bytes y registros con margen físico, se persiste `RESOLVED`; la política y las condiciones Android vuelven a evaluarse antes de registrar GPS. Una prueba llenó 10.000 registros, no reanudó antes del ACK de 3.001 y conservó en orden los 6.999 restantes. La ruta de espacio físico recuperado sin ACK también está implementada, sin prueba física de disco lleno.

El incidente `GPS_EXTENDED_DEAD_TIME_STORAGE_FULL` conserva un solo UUID, inicio real y estados `OPEN/RECOVERING/RESOLVED` en dos ranuras AES-GCM de 4 KiB preasignadas. Una transición fuerza un snapshot diagnóstico; el contrato PoP existente conserva el ID/fechas y el backend muestra el hallazgo, incluso con telemetría stale. La UI MDM lo etiqueta como crítico. La integración PostGIS pasó 30 aserciones. **Falta** la alerta crítica de primera clase, su ACK por transición y la representación del hueco en mapa comercial.

La autoridad Corporate firmada mantiene continuidad offline de W2-R1, separada de sesión API; Personal conserva 12 h y jornada. Se añadió una marca de política aplicada en AndroidKeyStore con versiones y digest de semántica firmada; el test bloquea restaurar una política no revocatoria anterior. Persisten límites: ventana de caída entre commit del diario y marca, ausencia de respaldo independiente de la última actualización si checkpoint y diario fallan simultáneamente y falta de prueba física de Keystore/in-place. El piso de revocación W2-R1 sigue separado. **No se implementó** ACK de aplicación de revocación ni cuarentena restringida de evidencia ambigua; sus contratos y riesgos están en documentos W2-R2. Ningún pendiente se borra por estos estados.

## Memoria y capacidad

La verificación de checkpoint ahora autentica y calcula digest en flujo, sin cargar una segunda cola completa; `updateInternal` evita un mapa y listas temporales. Los tests de integridad pasaron. El objetivo de ≥25 % de margen **falló**: 54.000/256 MiB registró picos 251,85 y 249,93 MiB; 100.000/512 MiB registró 504,22 MiB (objetivos ≤192 y ≤384). No hubo OOM en esas corridas, pero 100.000 registros solo alcanzaron primero el límite de conteo para esa mezcla 70/20/10; no son capacidad garantizada con otros payloads ni en Moto G06. La corrida 100.000 cifró 97.615.120 bytes, tuvo pico temporal 173.266.318 bytes y conservó digest. Faltan matriz completa, tres repeticiones críticas, perfiles bajos y cortes por bytes/reserva; la cuota 128 MiB/100.000 y reserva 64 MiB no cambiaron.

## Regresión y límites

Pasaron `storagePauseTest`, `corporateContinuityTest`, `syntheticTest`, unitarias/builds debug finales Corporate/Personal, 8 pruebas de contrato diagnóstico, API unitaria, API/Web build y 91 pruebas Web. En PostGIS descartable pasaron diagnósticos (30), continuidad GPS (52) e ingesta mixta (70) aserciones. Detalle en [w2-r2-regression-report.md](w2-r2-regression-report.md). La base sintética se eliminó al detener su contenedor. No se activó worker comercial operativo. Los ensayos JVM no demuestran 30 días físicos, Moto G06, compatibilidad ManageEngine, firma de APK histórica ni actualización in-place.

## Decisión técnica

**No autorizar W3 ni release a partir de este informe.** Para solicitar W3: cerrar margen de memoria, antirollback transaccional y recuperación de doble falla; implementar y probar ACK de revocación aplicada, cuarentena restringida y alerta crítica remota; completar la matriz de capacidad, concurrencia/caídas y pruebas físicas/MDM con autorización separada. W3 requiere autorización explícita posterior.

## Estados de cierre

```ini
SPEC07_W2_R2_STATUS=SPEC07_W2_R2_PARTIAL_LAB
SPEC07_W2_CONSOLIDATED_STATUS=SPEC07_W2_PARTIAL_LAB
CORPORATE_OFFLINE_CONTINUITY=PASS_LAB_W2_R1
CORPORATE_LAST_VALID_POLICY=PARTIAL_LAB
CORPORATE_POLICY_ANTI_ROLLBACK=PARTIAL_LAB
CORPORATE_POLICY_BACKUP_RECOVERY=PASS_LAB_W2_R1
CORPORATE_POLICY_DOUBLE_FAILURE_RECOVERY=PENDING
CORPORATE_REVOCATION_PERSISTENCE=PASS_LAB_W2_R1
CORPORATE_REVOCATION_APPLICATION_ACK=PENDING
BACKEND_REVOCATION_ACK_ALIGNMENT=PENDING
AMBIGUOUS_EVIDENCE_QUARANTINE=PENDING
AMBIGUOUS_EVIDENCE_RECONCILIATION=PENDING
GPS_STORAGE_EXHAUSTION_POLICY=PARTIAL_LAB
GPS_CAPTURE_PAUSE_ON_STORAGE_FULL=PARTIAL_LAB
GPS_STORAGE_PAUSE_PERSISTENCE=PASS_JVM
GPS_EXTENDED_DEAD_TIME_ALERT=PARTIAL_LAB
GPS_EXTENDED_DEAD_TIME_ALERT_PERSISTENCE=PASS_JVM
GPS_EXTENDED_DEAD_TIME_ALERT_SYNC=PARTIAL_LAB
GPS_STORAGE_RECOVERY=PASS_JVM
GPS_CAPTURE_AUTOMATIC_RESUME=PARTIAL_LAB
GPS_STORAGE_HYSTERESIS=PASS_JVM
GPS_STORAGE_FULL_QUEUE_DRAIN=PARTIAL_LAB
GPS_STORAGE_QUOTA_UNCHANGED=YES
GPS_PENDING_DATA_INTEGRITY=PASS_SYNTHETIC
GPS_ACK_SAFE_DELETION=PASS_SYNTHETIC
GPS_STORAGE_MEMORY_OPTIMIZATION=FAIL_TARGET
GPS_STORAGE_54000_HEAP_256M=FAIL_HEADROOM_NO_OOM
GPS_STORAGE_100000_HEAP_512M=FAIL_HEADROOM_NO_OOM
GPS_STORAGE_MEMORY_HEADROOM=FAIL
GPS_STORAGE_OOM_STATUS=NO_OOM_IN_TESTED_CASES
GPS_STORAGE_MIXED_RECORDS=PARTIAL_LAB
GPS_STORAGE_CAPACITY_VALIDATION=PARTIAL_LAB
PERSONAL_12H_POLICY_PRESERVED=PASS_LAB
PERSONAL_WORKING_HOURS_PRESERVED=PASS_EXISTING_REGRESSION
CORPORATE_PERSONAL_ISOLATION=PASS_LAB
SPEC05_MDM_DIAGNOSTICS_COMPATIBILITY=PASS_LOCAL_WITH_LIMITS
SPEC06_COMMERCIAL_COMPATIBILITY=PASS_LOCAL_WITH_LIMITS
REGRESSION_TEST_STATUS=PARTIAL_LAB
GPS_MDM_SIGNATURE_VERIFICATION=PENDING
GPS_MDM_UPGRADE_COMPATIBILITY=PENDING
MOTO_G06_PHYSICAL_PERFORMANCE=PENDING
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
