# SPEC-06 W3/W4-R1 — cierre de laboratorio

Fecha: 2026-12-04. Base: `320295f`. Rama: `codex/spec06-map-ux-commercial-visualization`.

## Resultado

| Wave | Estado | Pendiente que impide PASS completo |
| --- | --- | --- |
| W3 R1 | `SPEC06_W3_R1_PARTIAL` | El catálogo multisedes y el mapa se conectaron a API/PostGIS reales, pero faltan las doce capturas solicitadas, el escenario comercial integral y medición del navegador con API real en las cinco escalas. |
| W4 R1 | `SPEC06_W4_R1_PARTIAL` | El backend no emite visitas verificadas fuera de ruta. Falta una ventana comercial autorizada, reconciliación y un escenario persistido A visitada/B pendiente/C fuera de ruta en el mapa GPS. |

| Capacidad | Estado R1 |
| --- | --- |
| `MULTI_SITE_CATALOG` | `PASS_LAB` |
| `OFF_ROUTE_VISIT_PROJECTION` | `BLOCKED_POLICY` |
| `REAL_API_INTEGRATION` | `PARTIAL` |
| `POSTGIS_INTEGRATION` | `PASS_LAB` |
| `VISUAL_VALIDATION` | `PARTIAL` |
| `PERFORMANCE_VALIDATION` | `PARTIAL` |
| `OPERATIONAL_ISOLATION` | `PASS_LAB` |

## Causas y cambios

`listClients` seleccionaba `client_site` con `LEFT JOIN LATERAL ... ORDER BY created_at,id LIMIT 1`; el DTO de cliente conservaba una sola sede. No se perdían datos en PostgreSQL. Se preservó `/v1/admin/clients` para sus consumidores `ClientCatalog` y `RouteCatalog` y se añadió `GET /v1/admin/catalog-map/sites`, una fila por establecimiento activo, con cursor `(client_id,site_id)`, límite 1–500, permiso `visit.catalog.read`, tenant autorizado y la última geozona propia. El contrato [OpenAPI R1](r1-map-sites.openapi.yaml) se validó; no hubo migración ni tabla nueva. La Web pagina sedes en bloque, descarta coordenadas inválidas, no consulta N+1 y ofrece actualización manual. Los puntos KMZ candidatos no se convierten en sedes.

El evaluador de visitas solo procesa `assignment_visit`. Un establecimiento sin parada carece de visita evaluada y de ventana autorizada. `outside_credited_s` significa tiempo fuera de la geozona de la parada, no visita a otra sede. R1 separa `ASSIGNED`, `NOT_ASSIGNED` y `UNKNOWN`, y distingue clientes, sedes y paradas en indicadores. `OFF_ROUTE_VERIFIED` no se crea desde GPS, cercanía o polyline; queda en fixtures sintéticos hasta decidir jornada/fecha, agente/dispositivo vigente, zona horaria, sede/geozona vigente, calidad GPS, 600 segundos acreditables y reconciliación tardía. Se prefiere proyectar el estado desde una evaluación del backend, sin enum redundante. [Decisión detallada](r1-off-route-decision.md).

El navegador real reveló un fallo adicional: al llegar sedes sin posiciones GPS, Leaflet no tenía centro ni zoom y el clustering lanzaba `Set map center and zoom first`. El mapa ahora se centra en las sedes autorizadas cuando aún no existe vista GPS. El E2E lo reprodujo y verificó la corrección.

## Integración PostGIS y regresiones

`run-spec06-r1-integration.ps1` creó `geops_verify_*` en un contenedor exclusivo `--rm`, aplicó las migraciones de la candidata y ejecutó seis suites: clientes 76, rutas 76, agenda 70, evaluación 41, vínculo agente/dispositivo y GPS persistido 62, cumplimiento 76; **401 comprobaciones** en total. La suite de navegador SPEC-03 creó Frontend y API GEOPS locales con esa clase de PostGIS sintético y pasó 97 checks de clientes, rutas, agenda y cumplimiento en escritorio/móvil. Esa suite usa un interceptor solo para ensayar su estado de error; el E2E R1 de mapa no usa interceptores ni mocks HTTP. Las regresiones adicionales de política GPS (48), salud (37) y operaciones (72) pasaron.

El E2E R1 creó por API un cliente con sedes A/B/C y tres geozonas de radios distintos, verificó las tres filas y coordenadas en el nuevo endpoint, una sola fila en `/clients`, refrescó el catálogo en la pantalla GPS, observó tres pines, abrió la tarjeta de A y activó la capa de geozonas: 9 checks. El escenario no tiene visitas evaluadas ni posiciones de ese dispositivo; la interfaz muestra estado de ruta desconocido y cero posiciones, correctamente, en vez de inventar una visita.

Web: 90/90 pruebas. API: 85/85 pruebas unitarias de fundamento, MDM, visitas, cookie y continuidad. `npm run lint`, typecheck API/Web, build API/Web, validación OpenAPI R1 y `npm run contracts:check` salieron con código 0. Lint conserva 38 advertencias del repositorio. El build Web advierte un chunk mayor de 500 kB; no es fallo de compilación.

## Capturas reales

Las capturas se tomaron en Chromium contra Vite, Fastify y PostGIS sintéticos, sin sustitución HTTP. El origen de teselas externo no estuvo disponible en el laboratorio; los pines, tarjeta y geozonas usan datos persistidos, pero el fondo cartográfico se ve liso.

| Archivo | Evidencia |
| --- | --- |
| [01-multisedes-api.png](../../output/playwright/spec06-r1/01-multisedes-api.png) | Tres establecimientos del mismo cliente y conteo `3 sedes visibles`. |
| [02-tarjeta-api.png](../../output/playwright/spec06-r1/02-tarjeta-api.png) | Tarjeta contextual de sede A, sin ruta ni visita inferida. |
| [03-geozonas-api.png](../../output/playwright/spec06-r1/03-geozonas-api.png) | Capa de geozonas habilitada para las tres sedes. |

Quedan pendientes las capturas solicitadas de visitado, pendiente, incumplimiento, no verificable, provisional, clustering denso, ruta planificada frente a GPS observado y fuera de ruta verificada. Las 16 capturas previas de W3/W4 son de fixtures frontend y no se presentan como evidencia de API real. La captura morada depende de la decisión comercial pendiente.

## Rendimiento API/PostGIS

`spec06-r1-performance.mjs` usó las cinco cardinalidades en una base PostGIS sintética. Cada par se persistió y se comprobó por `count(*)`. Se midieron tres lecturas HTTP reales del catálogo completo y tres primeras páginas GPS de 100 puntos por escenario; mediana/p95 son descriptivos con `n=3`. El contenedor PostGIS se limitó a 1 CPU y 1 GiB. `SQL` es el número instrumentado de sentencias PostgreSQL de la lectura completa del catálogo, incluidas autenticación y acceso. Los bytes son el cuerpo total del catálogo y la primera página GPS, respectivamente.

| Sedes / GPS | Catálogo HTTP ms med/p95 | Solicitudes / SQL | Catálogo bytes | GPS primera página ms med/p95 | GPS bytes | RSS API MiB |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 50 / 1.000 | 24,4 / 25,7 | 1 / 4 | 13.307 | 49 / 52,9 | 27.910 | 85,2 |
| 650 / 10.000 | 45,3 / 58,8 | 2 / 8 | 175.724 | 40 / 44 | 27.910 | 89,6 |
| 650 / 100.000 | 39 / 41,9 | 2 / 8 | 175.724 | 6.291,4 / 6.777,7 | 27.910 | 73,2 |
| 2.000 / 50.000 | 88,7 / 697,2 | 4 / 16 | 543.580 | 2.973,1 / 3.073,7 | 27.910 | 80,1 |
| 5.000 / 100.000 | 305,8 / 391,7 | 10 / 40 | 1.362.724 | 92,7 / 406,1 | 27.910 | 89,7 |

PostGIS al final de la medición: 199,5 MiB de 1 GiB; la CPU instantánea tras la carga fue 1,13 %, no representa el pico. El catálogo mantiene una sentencia de sedes/geozonas por página, además de las consultas de autenticación y acceso. La lectura GPS muestra fuerte variabilidad a 50.000–100.000 eventos; el endpoint comprueba alcance con una unión sobre `position_event` antes de la consulta paginada. Se requiere `EXPLAIN ANALYZE` y repetición controlada antes de atribuir la causa. La política del usuario impide alterar el servicio GPS operativo durante R1.

Las cifras de navegador de las cinco escalas en [W3/W4](w3-w4-lab-report.md) usaron fixtures y permanecen como referencia separada. R1 aún no mide render, actualización comercial, heap del navegador ni tiempo extremo a extremo de descargar 100.000 puntos desde API real. Tampoco desglosa tiempo de cada sentencia PostgreSQL ni consumo pico de CPU y memoria de todos los servicios; `PERFORMANCE_VALIDATION` permanece parcial. No se extrapolan estas cifras a AWS.

## Aislamiento y próximos puntos de decisión

Los scripts crearon únicamente contenedores con nombre propio, bases `geops_verify_*` y puertos loopback; el benchmark limitó recursos y retiró su contenedor. No se detuvo ni reinició ningún contenedor preexistente. No se modificó APK, captura GPS, MDM, ManageEngine, base operativa, `main`, staging o producción. No se inició W5.

Para cerrar W4 se requiere aprobar la ventana comercial y la política de evaluación fuera de ruta, luego producir un resultado backend con evidencia de 600 segundos y reconciliación por hora de captura. Para cerrar W3/W4 con PASS completo faltan el escenario A/B/C con visitas persistidas, doce capturas reales y medición extrema a extremo de navegador/API/SQL en las cinco escalas.
