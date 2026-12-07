# W7-A · Manifiesto de despliegue

La preparación posterior de la candidata integrada y del puente se registra en el [manifiesto W7-A-R1](w7-a-r1-release-manifest.md). Este archivo conserva la decisión del preflight original.

**`ARTIFACT_INTEGRITY=NOT_RUN` · `STAGING_DEPLOYMENT=BLOCKED`.** Registro de auditoría. La autorización de staging es condicional.

| Campo | Valor |
| --- | --- |
| Rama fuente | `codex/spec06-map-ux-commercial-visualization` |
| HEAD final de W6-R5 | `554614115cfd6dcd026cbe5d6b732c336a2c904e`, worktree limpio al inicio |
| Commits W6-R5 | `5e7fd78`, `d52c956`, `58f86e8`, `c83d50e` y `5546141` |
| SHA de staging conservado | `97e1b26f07b92cad8f4377e328075ce5f66893d4` |
| Esquema esperado de la candidata | 0044, SHA-256 del ledger `b98eabec52ff000081619a1c6b36baa0e517c303f64e1e2d6c9f62c251d76e01` |
| Build W7-A, API/Web y digests candidatos | Sin emitir. La imagen API del rollback de W6-R5 fue local, con origen `c83d50e` y schema 0044 en ambos lados. |

Se comprobó el destino histórico GHCR y la existencia de pipelines de publicación ligados a sus propias ramas y SHA. La consulta de GitHub Actions para el evento `push` del SHA W6-R5 devolvió cero ejecuciones. Los resultados de lint, typecheck, tests, OpenAPI, seguridad, build y PostGIS de W6-R5 se conservan como evidencia local. El pipeline W7-A queda pendiente de una candidata compatible, su publicación autorizada y los gates de staging. [Calidad de W6-R5](../../output/spec06-w6-r5/quality.json) · [PostGIS de W6-R5](../../output/spec06-w6-r5/postgis-regressions.json) · [Comparación del ledger](../../output/spec06-w7-a/ledger-comparison.json).

El SHA de staging `97e1b26` contiene cambios de recuperación Corporate en configuración GPS, manejo de `MISSED_START`, salud y monitor de continuidad. La base común es `84367b3`. Las correcciones llegaron después a la rama de staging. Sustituir la API por esa revisión volvería a ocultar ciertas ventanas `MISSED` autorizadas y podría cerrar alertas sin una captura reciente. Un SHA reconciliado requiere revisión específica de compatibilidad con las APK vigentes. [Decisión de preparación](w7-a-release-readiness.md).
