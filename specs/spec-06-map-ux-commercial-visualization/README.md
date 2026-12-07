# SPEC-06 — Mapa y visualización comercial

**Estado de laboratorio `SPEC06_W6_R5_PARTIAL`.** Base original auditada `84367b3` (`codex/mdm-diagnostics-wave0`). Rama de trabajo `codex/spec06-map-ux-commercial-visualization`. Actualización 2026-12-06. [Cierre W6-R5](w6-r5-lab-report.md).

Esta especificación diseña una vista de supervisión que reúne el recorrido GPS y, cuando existen datos autorizados, clientes, rutas y resultados de visitas. W5 añadió evaluación comercial automática aislada en laboratorio. La autorización W6 cubre recuperación y validación en ese laboratorio. W7 requiere autorización propia.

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

W1–W2, W3–W4, R1, R2 y W5 tienen informes separados en este directorio. El informe W6 revisa cada wave previa, la recuperación 0044 y la aptitud para una eventual promoción controlada en W7. [Informe W6](w6-lab-report.md) · [Recuperación y rollback](w6-recovery-and-rollback.md).

W6-R1 añade el perfil de recepción GPS, la matriz reproducible de carga mixta y las evidencias comerciales de Chromium. La autorización sigue limitada al laboratorio. [Benchmark](w6-r1-benchmark.md) · [Guía de diagnóstico y calibración](w6-r1-operator-guide.md).

W6-R2 mide la captura de referencia de 60 s y la transmisión de lotes cada 300 s, con carga de mapa, reconexiones y candidatas visual y comercial evaluadas por separado. [Metodología de capacidad](w6-r2-capacity-method.md) · [Cierre W6-R2](w6-r2-lab-report.md).

W6-R3 coordina la arquitectura de GPS v1.0.8 con SPEC-07, reduce SQL de ingesta y vuelve a medir los fallos del mapa y la entrega de lotes en PostGIS. [Auditoría](w6-r3-audit.md) · [Integración con SPEC-07](w6-r3-spec07-integration.md).

W6-R4 califica el backend y el mapa en laboratorio. Conciliación, reconexiones y rollback aprobados en sus ensayos. W7-A y W7-B quedan bloqueadas por sus propios resultados de latencia, disponibilidad o drenaje. [Auditoría HTTP](w6-r4-http-audit.md) · [Decisiones y evidencia](w6-r4-lab-report.md).

W6-R5 corrige esperas de conexión del mapa y reduce el trabajo de recepción GPS. La verificación contrasta nominal, recuperación de ACK, Chromium y exposición sostenida con el worker apagado. [Informe W6-R5](w6-r5-lab-report.md).
