# SPEC-07 — Captura GPS adaptativa y sincronización resiliente

**W7-A autorizado y cerrado como `SPEC07_W7_A_PARTIAL` (7 diciembre 2026):** se recuperó el procedimiento debug Corporate de SPEC-04 y el almacén persistente original; la APK histórica v16 coincide byte por byte con la extraída del Moto G06, y su certificado coincide con v15. La verificación de build firmado está en [w7-a-signing-recovery-report.md](w7-a-signing-recovery-report.md). El código 17 sigue sin asignarse mientras falte el historial de publicación/reserva de ManageEngine. Backend v4, ensayo in-place y autorización de W7-B/C/D siguen pendientes; no se instaló ni publicó APK.

**W6 autorizado y cerrado como `SPEC07_W6_PARTIAL_LAB` (7 diciembre 2026; verificación ADB posterior):** la prueba JVM de respuesta perdida/reapertura cifrada conserva IDs y ACK independientes; el backend sin v4 conserva pendientes y no degrada evidencia. El Moto G06 conectado tiene Corporate **1.0.7.9/versionCode 16**; el debug local 1.0.7.7/14 tiene certificado distinto. El usuario eligió 1.0.7.9 como base real, pero in-place sigue bloqueado hasta firma candidata compatible, máximo publicado, backend v4 y ensayo autorizado. Véanse [w6-integration-report.md](w6-integration-report.md), [upgrade-safety-plan.md](upgrade-safety-plan.md) y [field-test-plan.md](field-test-plan.md). W7/W8, APK definitiva, instalación, MDM y despliegues no están autorizados. Las menciones inferiores de “W6 no autorizado” son históricas.

**W4-R2 + W5 autorizados en laboratorio (7 diciembre 2026):** wire v4 adjunta opcionalmente el Alive cifrado existente y devuelve ACK de diagnóstico independiente del ACK GPS. El watchdog usa tiempo monotónico y umbrales provisionales 120/180/300/600 s desde la última lectura válida; reintenta con cooldown y evalúa GPS/Network como alternativas a Fused. Véanse [w4-r2-final-report.md](w4-r2-final-report.md) y [w5-final-report.md](w5-final-report.md). W6–W8, instalación, release, MDM, staging y producción siguen sin autorización. Las notas siguientes son históricas.

**W4-R1 en laboratorio (7 diciembre 2026):** se añadió evidencia comercial compacta durable y el filtro >50 m está activado en Corporate debug; v4 tag 2 y la vista comercial preservan cada observación para SPEC-06. Las pruebas sintéticas y los gates restantes figuran en [w4-r1-final-report.md](w4-r1-final-report.md). No hay APK release, despliegue, modificación MDM ni W5 autorizados. Las notas anteriores debajo son históricas.

**W3-R1 + W4 autorizados en laboratorio (7 diciembre 2026):** radio comercial mínimo 60 m, evidencia compacta/filtro, transmisión nominal 600 s, Alive, recuperación y jitter. El estado verificable consta en [w3-r1-final-report.md](w3-r1-final-report.md) y [w4-final-report.md](w4-final-report.md). W2 sigue `PARTIAL_LAB`; W5, release, dispositivos operativos y despliegues no están autorizados. Los párrafos históricos siguientes describen el cierre de cada wave anterior.

**W3 autorizado en laboratorio (7 diciembre 2026):** el propietario autorizó explícitamente captura adaptativa y filtro >50 m pese a W2 `PARTIAL_LAB`. La implementación actual clasifica movimiento y persiste la referencia en el diario cifrado; conserva cada `LOCATION` original mientras se define y valida un contrato compacto de evidencia comercial. No se ha activado la reducción de trayectoria. Véase [w3-final-report.md](w3-final-report.md). La transmisión sigue en 300 s, Alive Signal nuevo no se implementó y W4 no está autorizado. Las frases históricas de W0–W2 que dicen “W3 no autorizado” describen su estado al cierre de aquellas waves.

**W2-R2 en laboratorio:** pausa de captura por almacenamiento agotado, incidente local cifrado, contrato de diagnóstico aditivo, marca de política Corporate y optimización de verificación de checkpoint. El estado sigue parcial hasta cerrar antirollback transaccional, ACK de revocación aplicada, evidencia ambigua restringida, alerta crítica remota y márgenes de memoria. Véanse [w2-r2-release-gates.md](w2-r2-release-gates.md) y [w2-r2-final-report.md](w2-r2-final-report.md). No hay autorización para W3, instalación ni despliegue.

**Estado:** W1 `SPEC07_W1_PASS_LAB`; W2 de persistencia/capacidad/migración autorizado y en validación de laboratorio. Base SPEC-06 `18ebe13bda2c0af489cf0f76e0ea0a6cc16c60d2`, GPS v16 `9fbc315a27ce6fa3dedba1768d81885c37342581`. Objetivo futuro: GEOPS Corporate 1.0.8. W3, APK candidata, instalación y despliegue no autorizados.

## Índice

- [w3-r1-final-report.md](w3-r1-final-report.md): radio mínimo 60 m y gates de evidencia compacta/filtro.
- [w3-r1-geofence-minimum-radius.md](w3-r1-geofence-minimum-radius.md), [w3-r1-legacy-geofence-audit.md](w3-r1-legacy-geofence-audit.md), [w3-r1-compact-commercial-evidence.md](w3-r1-compact-commercial-evidence.md), [w3-r1-commercial-equivalence-report.md](w3-r1-commercial-equivalence-report.md), [w3-r1-filter-activation-report.md](w3-r1-filter-activation-report.md): decisiones y pruebas W3-R1.
- [w4-final-report.md](w4-final-report.md): estados finales W4; [w4-regression-report.md](w4-regression-report.md): pruebas; [w4-jitter-benchmark.md](w4-jitter-benchmark.md): distribución medida.
- [w4-transmission-design.md](w4-transmission-design.md), [w4-alive-signal-contract.md](w4-alive-signal-contract.md), [w4-connectivity-recovery.md](w4-connectivity-recovery.md), [w4-backend-ingestion-contract.md](w4-backend-ingestion-contract.md): contratos W4.
- [w4-storage-reduction-report.md](w4-storage-reduction-report.md), [w4-network-reduction-report.md](w4-network-reduction-report.md), [w4-capacity-preliminary-report.md](w4-capacity-preliminary-report.md), [w4-data-integrity-report.md](w4-data-integrity-report.md): mediciones y límites.

- [w3-final-report.md](w3-final-report.md): estado parcial y gates W3.
- [w3-capture-audit.md](w3-capture-audit.md), [w3-adaptive-capture-design.md](w3-adaptive-capture-design.md), [w3-movement-filter-contract.md](w3-movement-filter-contract.md), [w3-reference-persistence-design.md](w3-reference-persistence-design.md): flujo, distancia y referencia.
- [w3-gps-quality-review.md](w3-gps-quality-review.md), [w3-provider-recovery-report.md](w3-provider-recovery-report.md), [w3-commercial-evidence-design.md](w3-commercial-evidence-design.md), [w3-geofence-compatibility-report.md](w3-geofence-compatibility-report.md): calidad, recuperación y dependencia comercial.
- [w3-storage-reduction-benchmark.md](w3-storage-reduction-benchmark.md), [w3-memory-profile.md](w3-memory-profile.md), [w3-data-integrity-report.md](w3-data-integrity-report.md), [w3-test-matrix.md](w3-test-matrix.md), [w3-regression-report.md](w3-regression-report.md): evidencia y límites medidos.

- [spec.md](spec.md): alcance y criterios.
- [AUDIT.md](AUDIT.md): evidencia de repositorio y dependencias.
- [SDD.md](SDD.md): arquitectura, estados y secuencias.
- [design.md](design.md): captura, movimiento, sincronización, heartbeat y recuperación.
- [data-contracts.md](data-contracts.md): contratos y SPEC-06.
- [local-storage-migration.md](local-storage-migration.md): cola y migración.
- [upgrade-safety-plan.md](upgrade-safety-plan.md): actualización in-place y MDM.
- [performance-plan.md](performance-plan.md): carga y mediciones.
- [field-test-plan.md](field-test-plan.md): protocolo físico.
- [test-plan.md](test-plan.md): pruebas y gates.
- [decisions.md](decisions.md): aprobado frente a pendiente.
- [tasks.md](tasks.md): waves.
- [traceability.md](traceability.md): GPS-001–020.
- [rollout-rollback.md](rollout-rollback.md): promoción futura.

## W1 — consolidación y evidencia

- [w1-branch-divergence-audit.md](w1-branch-divergence-audit.md), [w1-integration-matrix.md](w1-integration-matrix.md) y [w1-integration-strategy.md](w1-integration-strategy.md): divergencia y estrategia.
- [w1-baseline-before.md](w1-baseline-before.md) y [w1-baseline-after.md](w1-baseline-after.md): pruebas independientes y consolidadas.
- [w1-integration-report.md](w1-integration-report.md) y [w1-regression-report.md](w1-regression-report.md): commits, cobertura e incidencias.
- [w1-migration-report.md](w1-migration-report.md), [w1-offline-storage-review.md](w1-offline-storage-review.md), [w1-security-review.md](w1-security-review.md) y [w1-performance-baseline.md](w1-performance-baseline.md): datos, seguridad y capacidad.

Los problemas medidos en SPEC-06 W6-R2 y los huecos de captura reportados permanecen abiertos.

## W2 — persistencia y migración

- [w2-storage-audit.md](w2-storage-audit.md), [w2-storage-architecture.md](w2-storage-architecture.md), [w2-storage-sizing.md](w2-storage-sizing.md) y [w2-capacity-benchmark.md](w2-capacity-benchmark.md): estado anterior, diseño y capacidad.
- [w2-migration-design.md](w2-migration-design.md), [w2-migration-test-report.md](w2-migration-test-report.md), [w2-data-integrity-report.md](w2-data-integrity-report.md), [w2-recovery-test-report.md](w2-recovery-test-report.md): migración y conservación.
- [w2-storage-full-policy.md](w2-storage-full-policy.md), [w2-offline-authorization-review.md](w2-offline-authorization-review.md), [w2-security-threat-model.md](w2-security-threat-model.md), [w2-mdm-upgrade-compatibility.md](w2-mdm-upgrade-compatibility.md): límites y seguridad.
- [w2-performance-report.md](w2-performance-report.md), [w2-regression-report.md](w2-regression-report.md), [w2-final-report.md](w2-final-report.md): resultados y estados.
