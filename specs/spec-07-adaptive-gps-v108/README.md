# SPEC-07 — Captura GPS adaptativa y sincronización resiliente

**Estado:** W0 documental aprobado; W1 de consolidación `SPEC07_W1_PASS_LAB` con límites de rendimiento y campo documentados. Base SPEC-06 `18ebe13bda2c0af489cf0f76e0ea0a6cc16c60d2`, GPS v16 `9fbc315a27ce6fa3dedba1768d81885c37342581`. Objetivo futuro: GEOPS Corporate 1.0.8. W2, APK candidata, instalación y despliegue no autorizados.

## Índice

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
