# SPEC-06 — Mapa y visualización comercial

**Estado actual:** `SPEC06_W5_PARTIAL` de laboratorio; W3 y W4 siguen `PARTIAL`. **Base original auditada:** `84367b3` (`codex/mdm-diagnostics-wave0`). **Rama de trabajo:** `codex/spec06-map-ux-commercial-visualization`. **Fecha:** 2026-12-04.

Esta especificación diseña una vista de supervisión que reúne el recorrido GPS y, cuando existen datos autorizados, clientes, rutas y resultados de visitas. W5 añadió evaluación comercial automática aislada en laboratorio; no cambia captura GPS, ACK, MDM ni datos operativos. W6–W7 requieren autorización propia.

| Lectura | Documento |
| --- | --- |
| Alcance y resultado | [spec.md](spec.md) |
| Evidencia del repositorio | [AUDIT.md](AUDIT.md) |
| Requisitos MAP-001–015 | [requirements.md](requirements.md) |
| Arquitectura y contratos | [design.md](design.md), [SDD.md](SDD.md), [data-contracts.md](data-contracts.md) |
| Experiencia y wireframes | [ux-design.md](ux-design.md) |
| Decisiones y rendimiento | [decisions.md](decisions.md), [performance-plan.md](performance-plan.md) |
| Ejecución y verificación | [tasks.md](tasks.md), [test-plan.md](test-plan.md), [traceability.md](traceability.md), [rollout-rollback.md](rollout-rollback.md) |

**Autoridad de los datos:** SPEC-03 tiene catálogo, rutas y dashboard implementados y probados localmente, pero los resultados de visita son provisionales y la validación física sigue pendiente. SPEC-05 integra GPS/MDM en laboratorio. Los puntos del KMZ no se vuelven clientes por aparecer en el mapa. Esta SPEC no afirma que la base auditada esté desplegada en el entorno de la prueba de campo.

## Ejecución posterior

W1–W2, W3–W4, R1 y R2 tienen informes separados en este directorio. La ejecución autorizada W5 se documenta en [w5-lab-report.md](w5-lab-report.md), con [auditoría previa](w5-architecture-audit.md), [costos](w5-cost-analysis.md), [contrato cartográfico](w5-track-preview.openapi.yaml) y [gate de recuperación 0043/0044](w5-recovery-audit.md). Los estados de W3 y W4 se revisan de forma independiente en el informe W5. W6 y W7 no están autorizadas por esta ejecución.
