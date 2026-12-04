# SPEC-06 W3/W4-R2 — cierre de laboratorio

Fecha: 2026-12-04. Rama: `codex/spec06-map-ux-commercial-visualization`. Base verificada: `1276873` (cinco commits R1, árbol limpio antes de R2). Todo el escenario usa datos sintéticos y PostGIS descartable.

## Resultado

| Wave | Estado | Motivo |
| --- | --- | --- |
| W3 R2 | `SPEC06_W3_R2_PARTIAL` | Catálogo multisedes, selección, geozonas, estados y API real comprobados. La matriz de 16 capturas todavía no incluye una visita no verificable ni vendedor sin ruta con visita adicional en navegador; la medición integral de render/heap a las cinco escalas sigue incompleta. |
| W4 R2 | `SPEC06_W4_R2_PARTIAL` | La visita adicional C se evalúa y se proyecta desde backend con 600 s autorizados sin alterar el 50 % de la ruta A/B. Faltan escenarios R2 persistidos de cambio de dispositivo, dos intervalos de 5 minutos y medición a escala de la evaluación espacial; no se automatizó su invocación tras cada recepción GPS. |

| Criterio | Estado | Evidencia y límite |
| --- | --- | --- |
| `WORKDAY_POLICY` | `PASS_LAB` | D-22 registra 600 s acumulados, jornada explícita y aislamiento de ruta/GPS. |
| `WORKDAY_SOURCE` | `PASS_LAB` | Migración 0043: vendedor, fecha local, zona IANA, intervalos UTC, revocación. Fuente administrativa nueva y mínima porque la auditoría no halló una fuente laboral previa; sin ventana, no se acredita. No hay recurrencia ni calendario HR. |
| `MULTI_SITE_CATALOG` | `PASS_LAB` | A/B/C del mismo cliente persisten como tres sedes independientes; `/clients` conserva su DTO. |
| `OFF_ROUTE_VISIT_EVALUATION` | `PARTIAL` | C: 9 min incompleta, décimo minuto tardío completado, sin ruta inicialmente; usa `evaluateDwell`, vínculos temporales, sesión GPS, geozona y hora de captura. Faltan casos R2 persistidos enumerados arriba. |
| `OFF_ROUTE_VISIT_PROJECTION` | `PASS_LAB` | `GET /commercial-extra-visits` entrega solo evaluaciones `COMPLETED`; morado se deriva sin guardar un segundo estado visual. |
| `VISIT_IDEMPOTENCY` | `PASS_LAB` | Replay `created=0`, `unchanged=1`; dos revisiones inmutables muestran 9→10 min sin visita duplicada. |
| `ROUTE_COMPLIANCE_ISOLATION` | `PASS_LAB` | API `/compliance`: A completada, B en curso, C adicional; 1/2 = 50 %. Indicador adicional separado. |
| `REAL_API_INTEGRATION` | `PASS_LAB` | Chromium, Vite y Fastify leen PostGIS real del laboratorio sin interceptores HTTP en R2. |
| `POSTGIS_INTEGRATION` | `PASS_LAB` | Migración 0043 aplicada desde esquema 0042 poblado y en instalación limpia desechable; integración R2 y catálogo ejecutadas. |
| `RBAC_VALIDATION` | `PASS_LAB` | Actor sin permisos obtiene 403 en recomputación y lectura; la API exige tenant y permisos por operación. |
| `VISUAL_VALIDATION` | `PARTIAL` | Capturas reales A/B/C, tarjeta, geozonas, ruta/GPS, ausencia de jornada, pantalla completa y fuera de ruta sin visita. Ver matriz de abajo. |
| `MAP_TILE_VALIDATION` | `PASS_LAB` | OSM cargó en Chromium sin cambiar proveedor ni seguridad; algunas solicitudes canceladas por zoom. La indisponibilidad R1 fue intermitente en este laboratorio, no se atribuye a DNS/proveedor sin más diagnóstico. |
| `PERFORMANCE_VALIDATION` | `PARTIAL` | Cinco escalas API/SQL de catálogo y primera página GPS; consulta espacial con `EXPLAIN`, siete recomputaciones calientes. Faltan descarga completa GPS y render extremo a extremo por límite Web de 5.000 puntos. |
| `REGRESSION_VALIDATION` | `PASS_LAB` | Web 91/91, API 85/85, seis suites R1 PostGIS (401 checks), R2 (27), MDM inventario PostGIS, navegador SPEC-03/R1 (106 checks), GPS policy/health/operations (48/37/72), contratos, lint, typecheck y build pasaron. Ensayos históricos de recuperación siguen fijados en 0042 y no se incluyen en este estado. |
| `OPERATIONAL_ISOLATION` | `PASS_LAB` | Solo contenedores `--rm` con base `geops_verify_*`, puertos loopback y datos sintéticos. Sin cambios a APK, captura, MDM, bases o servicios operativos, `main`, staging o producción. No se inició W5. |

## Implementación y contratos

La auditoría [R2-A](r2-workday-audit.md) separa `agent_device_link` (identidad temporal), `route_assignment` (planificación), `gps_policy_revision` (captura) y la nueva `commercial_workday_window` (autorización comercial). La migración [0043](../../apps/api/src/db/migrations/0043_spec06_commercial_workdays.sql) agrega ventanas `[inicio,fin)`, historial de evaluaciones e intervalos acreditados, y puntero de revisión actual. Una jornada dividida usa varias ventanas; el inicio en zona IANA fija la fecha comercial aunque termine al día siguiente. Se bloquean intervalos superpuestos y la ausencia de jornada queda explícita.

`POST /v1/admin/commercial-workdays`, revocación/listado, `POST /v1/admin/commercial-extra-visits/recompute` y `GET /v1/admin/commercial-extra-visits` están descritos en [OpenAPI R2](r2-commercial-extra.openapi.yaml). La evaluación requiere intervención administrativa, revisión de algoritmo aprobada y motivo auditable. La revisión técnica sin calibración solo se habilita en `geops_verify_*` con modo sintético. La identidad lógica conservadora es vendedor+sede+fecha comercial; no inventa frecuencia de eventos ni convierte presencia en venta. El API Web consulta un lote por dispositivo/período y preserva rutas y permisos existentes.

El evaluador preselecciona candidatos con PostGIS `ST_DWithin` en metros, acota 200 sedes y 5.000 posiciones por ventana, y reutiliza continuidad, precisión, sesión y barreras de `evaluateDwell`. Las parejas GPS acreditadas simultáneamente a varias sedes se marcan ambiguas. Las lecturas previas de evaluaciones se agrupan en una consulta para evitar N+1 en replay; una revisión modificada todavía inserta sus intervalos por sede. El límite protege el laboratorio, pero no demuestra escalabilidad de jornadas densas.

La migración es aditiva y no altera tablas GPS/MDM. Para revertir código a R1, retirar los endpoints y la proyección de R2, conservar las tablas y el historial inactivos, y usar el respaldo del entorno para restaurar si hiciera falta. Eliminar tablas con auditoría exige una operación de datos aprobada aparte; el rollback no debe hacerlo automáticamente. La prueba `spec06-r2-migration-upgrade.mjs` instaló 0042, persistió vendedor, cliente y sede, aplicó solo 0043, verificó integridad y readiness. La instalación limpia se verificó por los runners R2.

## Pruebas de integración y escenarios

El runner R2 creó Web, API y PostGIS sintéticos con usuarios, vendedor, dispositivo, vínculo, sesión, cliente, sedes, ruta, visitas, jornada y posiciones persistidas. La prueba R2 ejecutó 27 checks; el catálogo previo, 76. La corrida conjunta ejecutó las seis suites R1 (76+76+70+41+62+76 = 401 checks) y luego R2 (27), sin falla. El escenario A/B/C verificó A verde, B amarillo y C morado desde respuestas backend; el cuarto sitio D aporta un fuera de ruta sin visita. La API rechazó lectura/recomputación sin permiso y mantuvo 50 % de cumplimiento planificado. Las posiciones tardías se acreditaron según captura; un replay no generó visita adicional.

La suite de permanencia existente cubrió 5+5 y otras acumulaciones, huecos, duplicados, zonas superpuestas y límites; estas pruebas son unitarias y **no sustituyen** sus variantes persistidas específicas de R2. La prueba R2 persistida cubrió 9→10 min, sin ruta, sin jornada, medianoche, intervalos divididos, superposición rechazada, fecha local inválida y límite exacto `[inicio,fin)`. No se ejecutaron como E2E R2 el cambio de dispositivo, revocación de vínculo, cambio de vendedor, zona IANA con cambio DST, KMZ candidato, cobertura no verificable ni cierre definitivo de ventana. Mantenerlos como pendientes evita confundir la reutilización de reglas con su integración completa.

| Comprobación | Resultado | Motivo si incompleta |
| --- | --- | --- |
| R1 PostGIS (seis suites) + R2 (27 checks), migración 0042→0043, MDM inventario | `PASS` | Datos y contenedores sintéticos. |
| Web 91/91, API 85/85, contratos, OpenAPI R2, lint, typecheck, build | `PASS` | Lint conserva 38 advertencias previas; build avisa por chunk Web de 580,9 kB. |
| Chromium R2, 15 checks/14 capturas | `PASS` | Cobertura visual completa queda pendiente en dos escenarios. |
| Chromium SPEC-03 y R1, 106 checks; GPS policy/health/operations, 48/37/72 | `PASS` | Escritorio y 390 px; seis suites PostGIS se repitieron en el runner integral. |
| Cambio de dispositivo/vendedor, DST, KMZ candidato y no verificable como integración R2 | `SKIP` | No se construyeron fixtures persistidos independientes en esta iteración; sin evidencia no se declaran aprobados. |
| Descarga y render completos de 10.000–100.000 puntos por la Web actual | `BLOCKED` | Contrato actual termina en 5.000 puntos/50 páginas y período API de 24 h. |
| Ensayos históricos de recuperación fijados en 0042 | `SKIP` | Requieren una revisión separada del proceso de mantenimiento antes de una promoción de 0043. |

## Capturas reales y teselas

Las 14 imágenes de [output/playwright/spec06-r2](../../output/playwright/spec06-r2) provienen de Chromium con API/PostGIS sintéticos reales, sin interceptores; el E2E pasó 15 checks. [Resultado del navegador](../../output/playwright/spec06-r2/browser-result.json) registra checks y solicitudes de teselas.

| Escenario solicitado | Evidencia |
| --- | --- |
| 1. Cliente multisedes; 2. A/B/C independientes | [01](../../output/playwright/spec06-r2/01-multisedes-api.png), [02](../../output/playwright/spec06-r2/02-verde-amarillo-morado-api.png) |
| 3. Programada verificada; 4. Pendiente; 8. Provisional | [03](../../output/playwright/spec06-r2/03-visita-programada-verificada-api.png), [04](../../output/playwright/spec06-r2/04-visita-pendiente-api.png) |
| 5. Fuera de ruta sin visita; 6. Adicional verificada | [13](../../output/playwright/spec06-r2/13-fuera-de-ruta-sin-visita-api.png), [05](../../output/playwright/spec06-r2/05-visita-adicional-api.png) |
| 7. No verificable | Pendiente de escenario API real. |
| 9. Tarjeta; 10. Geozonas; 11. Clustering | [06](../../output/playwright/spec06-r2/06-tarjeta-adicional-api.png), [07](../../output/playwright/spec06-r2/07-geozonas-api.png), [09](../../output/playwright/spec06-r2/09-clustering-api.png) |
| 12. Ruta y recorrido; 13. Sin ruta con adicional | [10](../../output/playwright/spec06-r2/10-ruta-y-recorrido-api.png); sin ruta con adicional validado por API, captura pendiente. |
| 14. Sin jornada; 15. Indicadores separados; 16. Pantalla completa | [11](../../output/playwright/spec06-r2/11-sin-jornada-api.png), [08](../../output/playwright/spec06-r2/08-indicadores-api.png), [14](../../output/playwright/spec06-r2/14-pantalla-completa-api.png) |

En la última ejecución exitosa, 72 de 72 solicitudes OSM recibieron respuesta; una ejecución anterior tuvo dos `net::ERR_ABORTED` al cambiar zoom. Se observó fondo real y atribución, sin desactivar seguridad. Las capas Leaflet siguen evaluadas separadamente del servicio externo. No hay evidencia suficiente para explicar de forma única la falla intermitente de teselas vista en R1.

## Rendimiento medido

PostGIS desechable limitado a 1 CPU/1 GiB. [Resultados estructurados](../../output/performance/spec06-r2-api-postgis.json): catálogo completo por HTTP real y primera página GPS de 100 puntos, tres repeticiones por escenario. Mediana/p95 con `n=3` son descriptivos; no son SLA. La cifra de GPS **no** representa descarga de las 10.000–100.000 posiciones.

| Sedes / GPS persistidos | Catálogo med/p95 ms | Solicitudes / SQL catálogo | Bytes catálogo | GPS 1ª página med/p95 ms | RSS API MiB |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 50 / 1.000 | 21,8 / 26,5 | 1 / 4 | 13.307 | 40,2 / 44,9 | 84,7 |
| 650 / 10.000 | 42,1 / 58,1 | 2 / 8 | 175.724 | 36,1 / 36,7 | 89,4 |
| 650 / 100.000 | 37,2 / 38,4 | 2 / 8 | 175.724 | 684,5 / 724,7 | 74,8 |
| 2.000 / 50.000 | 98,5 / 127,2 | 4 / 16 | 543.580 | 436,3 / 524,6 | 81,1 |
| 5.000 / 100.000 | 309,7 / 323,5 | 10 / 40 | 1.362.724 | 721,1 / 731,6 | 88,8 |

El benchmark R2 [SQL y plan](../../output/performance/spec06-r2-sql.json) midió `n=7` recomputaciones calientes del caso C: 22,56/63 ms mediana/p95, 84 sentencias en total (12 por ejecución), mediana/p95 por sentencia 1,32/6,62 ms, 212,85 ms agregados, CPU API 63 ms acumulados y RSS 53,4 MiB. `EXPLAIN (ANALYZE, BUFFERS)` del candidato sintético de tres sedes tardó 11,93 ms, con 499 bloques cacheados y cero lecturas. El plan pequeño hizo nested loop; **no prueba** uso GiST ni costo con miles de candidatos. PostGIS tras la carga: 196,8 MiB/1 GiB y CPU instantánea 0,11 %, sin medición de pico.

R1 informó 305,8 ms de mediana para 5.000 sedes; R2 dio 309,7 ms con método parecido, pero otra base y estado de caché. No se atribuye la diferencia de 3,9 ms a una regresión. El cargador Web sigue limitado a 5.000 puntos/50 páginas y la API a un período máximo de 24 h. Quedan sin medir con API real: carga GPS completa a las cinco escalas, render inicial, actualización GPS/comercial, heap JS, CPU pico de servicios, SQL individual de todos los endpoints, frío/caliente en navegador y tiempo extremo a extremo. No se extrapola el laboratorio a costos AWS.

## Riesgos y decisiones pendientes

La recomputación adicional es explícita y administrativa; falta un disparador controlado por nueva posición o un proceso incremental antes de una operación continua. La revisión de algoritmo técnica no habilita visitas operativas hasta contar con calibración y aprobación. El límite 200 candidatos/5.000 posiciones exige un diseño de ventanas afectadas o partición para jornadas densas. `maintenance-recovery.ts` y los ensayos históricos de restore aún fijan su objetivo en esquema 0042: una eventual promoción de 0043 requerirá revisar y ensayar ese proceso de recuperación bajo su propia autorización antes de operar; R2 no modificó ese servicio. W5 requiere autorización separada y definición de umbrales con estas brechas a la vista.
