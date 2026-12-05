# SPEC-06 W5 — automatización, mapa y calidad en laboratorio

Fecha: 2026-12-04. Rama `codex/spec06-map-ux-commercial-visualization`. Base W5 `0f933d4`. Todos los datos y contenedores de integración son sintéticos y desechables (`geops_verify_*`, PostGIS en loopback). No se inició W6/W7 ni se modificó un servicio, base, APK, MDM o infraestructura operativa.

**Actualización W6-R1.** `SPEC06_W5_PARTIAL` se mantiene. La matriz de GPS y mapa completa y la regresión de worker aportan medición y cobertura funcional. El rendimiento absoluto y relativo y la capacidad sostenida bajo carga mixta dejan abierto el criterio de aceptación. La recuperación supervisada hasta 0044 está cubierta por W6. [Benchmark W6-R1](w6-r1-benchmark.md) · [Recuperación W6](w6-recovery-and-rollback.md).

## Resultado

**Estado global: `SPEC06_W5_PARTIAL`.** La automatización, el recorrido extenso y el cierre funcional R2 tienen evidencia de laboratorio. No se midió la matriz completa obligatoria de ingestión GPS, API/SQL y navegador bajo carga mixta, y la recuperación supervisada sigue fijada en 0042. No hay base para `PASS_LAB` global ni para promoción.

| Criterio | Estado | Evidencia o límite |
| --- | --- | --- |
| `R2_FUNCTIONAL_CLOSURE` | `PASS_LAB` | Casos persistidos de cambio de dispositivo/jornada, 5+5 minutos, visita sin ruta, evidencia insuficiente, captura recibida tarde, replay y aislamiento; API/PostGIS y dos capturas R2 nuevas. |
| `OFF_ROUTE_VISIT_AUTOMATION` | `PASS_LAB` | Worker separado confirma visita C después del commit GPS; barrido de sedes afectadas, ventana de consolidación de 60 s y cola PostgreSQL. |
| `COMMERCIAL_JOB_IDEMPOTENCY` | `PASS_LAB` | Clave vendedor+fecha+tenant, generación, revisiones inmutables, replay sin segunda visita y 100 trabajos concurrentes sin duplicados. |
| `COMMERCIAL_JOB_RECOVERY` | `PASS_LAB` | Trabajo persistente tras reinicio, lease vencido y reintento; el código limita a cinco intentos. El agotamiento completo de cinco fallos no se ensayó. |
| `GPS_INGESTION_COMPATIBILITY` | `PARTIAL` | Ruta de ingestión y ACK sin cambios; regresiones de contrato/GPS. Falta medición directa de latencia ACK, persistencia, throughput, duplicados y retraso con worker activo. |
| `GPS_TRACK_COMPLETENESS` | `PASS_LAB` | 6.022 posiciones del intervalo visibles como trazo completo simplificado; cinco escenarios API hasta 100.000. Más de 200.000 o demasiados cortes declaran vista parcial, nunca completa. |
| `GPS_TRACK_SIMPLIFICATION` | `PASS_LAB` | Orden, extremos y cortes temporal/espacial/sesión/calidad conservados; originales paginados de 100. Sin map matching ni cambio de evidencia. |
| `REAL_API_RENDERING` | `PASS_LAB` | Chromium con API real y PostGIS; estados comerciales y 6.022 puntos. No se repitió render de navegador para cada escala hasta 100.000. |
| `CONCURRENCY_VALIDATION` | `PASS_LAB` | 1/10/25/50/100 vendedores, cinco procesadores, posiciones tardías, backpressure y reintento en PostGIS. No representa mezcla operacional simultánea completa. |
| `PERFORMANCE_VALIDATION` | `PARTIAL` | Cinco escalas HTTP/SQL y plan espacial, muestras frías/calientes y memoria; faltan métricas obligatorias de ingestión y carga mixta, p95 representativo y memoria pico. |
| `VISUAL_VALIDATION` | `PASS_LAB` | Cuatro capturas W5 en Chromium, incluidos dos escenarios R2 faltantes, recorrido largo y móvil; controles por teclado. |
| `REGRESSION_VALIDATION` | `PASS_LAB` | Suite general, seis suites SPEC-03/R1 (401 checks), R2 (27), W5 (18), GPS 48/37/72/73, inventario MDM, contratos, OpenAPI, lint, typecheck y build aprobados. La recuperación 0043/0044 se evalúa por separado. |
| `SCHEMA_0043_RECOVERY_READINESS` | `BLOCKED_W6` | Manifiesto de recuperación permanece en 0042; [plan W6](w5-recovery-audit.md). La migración normal 0042→0043→0044 sí pasó en base poblada. |
| `OPERATIONAL_ISOLATION` | `PASS_LAB` | Guardas de worker exigen `GEOPS_COMMERCIAL_AUTO_EVALUATION=lab`, `GEOPS_DATA_MODE=synthetic` y nombre exacto de base descartable; no hay wiring en el servicio operativo. |

W3 y W4 continúan **`SPEC06_W3_PARTIAL`** y **`SPEC06_W4_PARTIAL`** de laboratorio. W5 completa las dos capturas que faltaban a W3 y los escenarios funcionales R2 de W4, pero no aporta la matriz integral de render/heap a las cinco escalas, detalle adaptado a zoom, actualización incremental de última posición ni la calibración comercial de campo. La geometría planificada sigue siendo esquemática. Esto no revoca las comprobaciones ya aprobadas de W1–W4.

## Arquitectura y resultados funcionales

La [auditoría técnica](w5-architecture-audit.md) identificó `visit_evaluation_job` y `FOR UPDATE SKIP LOCKED` como patrón reutilizable. Una visita adicional no tiene `assignment_id`, así que la migración [0044](../../apps/api/src/db/migrations/0044_spec06_commercial_extra_jobs.sql) añade una cola específica y la marca `position_event.commercial_scan_at`. El [worker](../../apps/api/src/commercial-extra-worker.ts) lee solo capturas confirmadas, busca geozonas vigentes mediante `ST_DWithin`, agrupa por tenant/vendedor/fecha y sedes, y hace upsert de un único trabajo por contexto. La marca persistente evita perder un commit tardío que un cursor por `received_at` omitiría. `RUNNING` usa lease y token; una nueva posición incrementa la generación y obliga a recalcular al terminar la ejecución anterior. Hay máximo cinco intentos, backpressure a 1.000 trabajos y cinco procesadores en la prueba concurrente. `tick()` expone pendientes, edad del más antiguo, barridos, contextos, procesados, fallos y backpressure. El comando separado `commercial-extra-worker-main.ts` exige tres guardas de laboratorio. El umbral 60 s es hipótesis, sin calibración de carga ni SLA.

Las pruebas R2/W5 conservan 600 segundos de permanencia, intervalos comerciales autorizados, trazabilidad de dos dispositivos vinculados durante la jornada, ausencia de ruta con visita adicional, falta de evidencia explícita y aislamiento del cumplimiento A/B. La captura recibida después de la jornada se atribuye por hora de captura. Revocar la jornada quita la proyección actual sin borrar historia; una nueva jornada vuelve a encolar. La invocación administrativa R2 sigue disponible para diagnóstico. No se toca el ACK ni el protocolo APK.

La [proyección GPS](w5-track-preview.openapi.yaml) añade `GET /v1/admin/devices/{device_id}/locations/preview` bajo el mismo RBAC, tenant y motivo auditable. El servidor lee como máximo 200.001 originales en un intervalo de 24 h, selecciona hasta 5.000 puntos visuales y marca explícitamente `complete`, `simplified`, `total_count` o `at_least_count`. Esta versión no adapta el detalle al zoom y lee hasta 200.000 filas en memoria API; ambas son limitaciones de escalabilidad. La Web solicita primero la proyección y conserva `/locations` paginado para originales. No se alteran posiciones ni resultados comerciales.

## Escala, SQL y navegador

Los artefactos reproducibles son [escala API](../../output/performance/spec06-w5-scale.json), [concurrencia](../../output/performance/spec06-w5-concurrency.json), [plan espacial](../../output/performance/spec06-w5-spatial-plan.json), [SQL R2](../../output/performance/spec06-r2-sql.json) y [navegador](../../output/playwright/spec06-w5/browser-result.json). PostGIS se limitó a 1 CPU y 1 GiB. Cada escala HTTP tiene tres repeticiones: una primera fría y dos calientes. Sus p95 son exploratorios (`n=3`), no referencias operativas. La muestra fría de 50/1.000 resultó más rápida que las calientes; se reporta tal cual y se atribuye prudentemente a variación del host, no a una mejora por caché.

| Sedes / posiciones | Proyección completa fría / mediana caliente ms | Puntos visuales / bytes | RSS API MiB |
| ---: | ---: | ---: | ---: |
| 50 / 1.000 | 568,5 / 1.120,4 | 1.000 / 368.134 | 94,1 |
| 650 / 10.000 | 1.722,3 / 435,1 | 3.334 / 1.223.714 | 122,0 |
| 650 / 100.000 | 771,9 / 715,0 | 3.450 / 1.266.288 | 288,4 |
| 2.000 / 50.000 | 508,3 / 478,5 | 3.335 / 1.224.081 | 247,8 |
| 5.000 / 100.000 | 876,0 / 899,7 | 3.450 / 1.266.288 | 344,2 |

En 5.000/100.000, el catálogo completo fue 1.362.724 bytes, mediana 388,6 ms y 40 sentencias SQL en 10 páginas; la **primera página** GPS fue 27.710 bytes y mediana 148,1 ms. Son operaciones distintas. La proyección necesitó 8 sentencias por consulta en esta medición final. El plan con 5.000 geozonas de `geography(Point,4326)` usó GiST, 331 bloques compartidos en caché, cero lecturas y 14,064 ms en una captura sintética; no predice costo de todos los contextos. El benchmark R2 de siete recomputaciones calientes dio mediana 350,58 ms, 91 sentencias SQL acumuladas y 2.849,43 ms agregados; el host mostró `COMMIT` variable, de modo que no se puede atribuir la diferencia con 22,56 ms históricos a la selección espacial. En la misma corrida el contenedor PostGIS registró 0,16 % de CPU y 211,5 MiB al final, no un pico.

La concurrencia agregó sucesivamente 1/9/15/25/50 vendedores hasta 1/10/25/50/100, con 11 posiciones por vendedor, cinco procesadores y cero fallos. El tiempo total de fixture, barrido y evaluación fue 6,1/27,6/40,1/59,7/121,0 s por etapa; no equivale a latencia individual de evaluación. Una ola posterior añadió una posición tardía a **cada uno de los 100** vendedores: 100 contextos/100 trabajos procesados en 26,8 s, sin visitas duplicadas. El ensayo incluyó fallo y reintento, lease, backpressure y dos ventanas comerciales de 5 minutos; CPU Node por etapa y RSS de 53,3–60,6 MiB constan en el JSON. La cola debió procesarse sin esperar los 60 s mediante adelanto de `next_attempt_at` controlado por la prueba; por ello los tiempos no miden la latencia real de consolidación.

Chromium midió un trazo de 6.022 puntos originales simplificado a 3.045, con carga inicial de 438 ms, respuestas HTTP de dos refrescos de 279/300 ms, heap JS de 27,3 MiB, 60 solicitudes HTTP (18 API), 3.514.431 bytes transferidos y 25 trazos SVG renderizados. Tres clics de zoom tardaron 618 ms incluidos retardos deliberados del test. Son muestras exploratorias de un solo escenario, no una medición de fluidez ni un p95. La captura móvil exige que el recorrido y el contexto comercial verificado estén a la vista, y que no haya desbordamiento horizontal.

Las cuatro capturas [W5](../../output/playwright/spec06-w5) usan Chromium, Vite, API y PostGIS reales de laboratorio, sin interceptores HTTP:

| Escenario | Captura |
| --- | --- |
| Vendedor sin ruta y sede C adicional verificada | [15 — sin ruta](../../output/playwright/spec06-w5/15-sin-ruta-visita-adicional-verificada-api.png) |
| Sede B no verificable por evidencia insuficiente | [16 — no verificable](../../output/playwright/spec06-w5/16-visita-no-verificable-api.png) |
| Más de 6.000 posiciones, trazo visual y originales paginados | [17 — recorrido extenso](../../output/playwright/spec06-w5/17-recorrido-extenso-y-originales-api.png) |
| Mapa y recorrido en 390 px, controles por teclado | [18 — móvil](../../output/playwright/spec06-w5/18-recorrido-extenso-movil.png) |

## Límites y gate siguiente

Faltan latencia/throughput GPS con el worker activo, antigüedad y tiempo de actualización comercial repetidos, carga mezclada de supervisores y actualizaciones, CPU/locks/conexiones pico, tiempos de desplazamiento y actualización incremental del mapa, detalle adaptado al zoom, y navegador a 100.000 posiciones. El límite de 200 sedes afectadas por barrido y 5.000 posiciones por evaluación comercial protege el laboratorio, pero necesita partición y ensayo para jornadas densas. No se afirma ahorro económico: [costos](w5-cost-analysis.md) identifica series para Cost Explorer y CloudWatch.

La recuperación 0043/0044 es gate obligatorio de W6 y la promoción sigue prohibida. [Auditoría de recuperación](w5-recovery-audit.md) explica la incompatibilidad del manifiesto 0042, checksums y ensayos supervisados requeridos. El trabajo se detiene al cierre de W5.

## Regresiones y omisiones explícitas

`npm run test`, `npm run lint`, `npm run typecheck`, `npm run contracts:check` y `npm run build` terminaron con código 0. Lint reportó 38 advertencias previas; Vite avisó por un chunk de 584,32 kB. El primer build Web chocó con `spawn EPERM` del sandbox; al ejecutarlo con permiso para subprocesos compiló sin error. El fragmento OpenAPI W5 validó con SwaggerParser. En PostGIS se repitieron las seis suites SPEC-03/R1, R2, worker W5, 0042→0043→0044 poblada, GPS policy/health/operations/events e inventario MDM. Chromium W5 pasó 12 checks con cuatro capturas reales; las pruebas anteriores de W1–W4 siguen en sus informes.

No se ejecutaron el ensayo de recuperación supervisada 0043/0044 (gate W6), estrés de ACK con worker activo, navegador de 100.000 posiciones, ni una simulación operativa de supervisores/actualizaciones/recepción GPS simultáneos. No se atribuye rendimiento a producción o a la prueba de campo.
