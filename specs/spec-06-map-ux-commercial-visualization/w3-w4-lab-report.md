# SPEC-06 W3/W4 — informe de laboratorio

Fecha: 2026-12-04. Rama: `codex/spec06-map-ux-commercial-visualization`. Referencia inicial: `94c2070`.

## Actualización W6-R1 · 2026-12-05

| Wave | Estado vigente | Evidencia |
| --- | --- | --- |
| W3 | `SPEC06_W3_PASS_LAB` | El catálogo masivo de sedes confirmado en W6 coexiste con una capa KMZ independiente. Chromium verificó activación opcional, elección de archivo, permisos, pertenencia, agrupación, selección y listas comerciales intactas. |
| W4 | `SPEC06_W4_PARTIAL` | Contexto comercial `PASS_LAB`. Chromium verificó dispositivo, fecha, rutas, revocación de jornada, reasignación de vendedor y ausencia de evidencia obsoleta. La calibración física continúa pendiente. |

[Resultado de Chromium y cinco capturas](../../output/spec06-w6-r1/browser/results.json) · [Cierre W6-R1](w6-r1-lab-report.md).

## Resultado en la entrega original W3/W4

| Wave | Estado | Motivo |
| --- | --- | --- |
| W3 | `SPEC06_W3_PARTIAL` | Capa, pines, clustering, selección y geozonas implementados y probados con fixtures. El listado masivo de clientes solo entrega su primera sede; faltan un contrato masivo de sedes y un listado autorizado de candidatos KMZ. |
| W4 | `SPEC06_W4_PARTIAL` | Estados, contexto, filtros, tarjeta, indicadores y paradas esquemáticas implementados. El backend actual no emite un resultado explícito de visita verificada fuera de ruta, y la integración comercial real no se probó contra servicios desplegados. |

La validación visual es de navegador real con **datos sintéticos**. La integración de los adaptadores con contratos existentes se validó por código, pruebas unitarias y compilación; no se ejecutó una prueba de extremo a extremo con catálogo/compliance operativos. No hay validación operativa.

## Implementación y contratos

- W3 reutiliza `GET /v1/admin/client-capabilities`, `GET /v1/admin/clients` paginado y, al seleccionar una sede, `GET /v1/admin/clients/:id/sites` y geozonas del catálogo. No consulta cada cliente individualmente. Solo se proyecta la primera sede del catálogo, las sedes de visitas autorizadas y las sedes adicionales del cliente seleccionado.
- W4 reutiliza `GET /v1/admin/compliance` paginado, su contexto de agente/dispositivo, asignación, visita, geozona histórica, provisionalidad y evaluación. Requiere `visit.result.read` y `visit.device.read` para asociar una ruta a un GPS; una relación ausente o ambigua queda como “Sin ruta verificable”. El frontend no evalúa permanencia ni infiere visitas por proximidad.
- El mapa mantiene grupos Leaflet separados para GPS, sedes, geozonas y conexión de paradas. La conexión morada discontinua es **esquemática**; el recorrido observado permanece azul continuo y los huecos GPS grises discontinuos. Los filtros y cambios de contexto conservan la instancia Leaflet.
- El adaptador usa `COMPLETED` → verificada, `PENDING`/`IN_PROGRESS` → pendiente y `NOT_VISITED` → incumplimiento solo con `provisional=false` y `non_compliance_enabled=true`. Evidencia insuficiente, sin atribución y permanencia incompleta permanecen no verificables. Estado futuro o no disponible queda desconocido. `OFF_ROUTE_VERIFIED` se ilustra únicamente con fixture; no se calcula desde geometría.
- La tarjeta muestra nombre, códigos, estado, provisionalidad, ruta, agente, ventana, observaciones acreditadas, permanencia, revisión de geozona y última evaluación cuando el contrato entrega datos. No llama “entrada” ni “salida” exacta a las observaciones.

## Capturas visuales

Los 16 PNG incluyen el rótulo **GEOPS · LABORATORIO SINTÉTICO**. Se generaron en Chromium mediante [capture-commercial.js](../../output/playwright/spec06/capture-commercial.js).

| # | Evidencia |
| ---: | --- |
| 01 | [GPS con clientes](../../output/playwright/spec06/01-gps-clients-fixture.png) |
| 02 | [Visitados y pendientes](../../output/playwright/spec06/02-visited-pending-fixture.png) |
| 03 | [Pines por estado](../../output/playwright/spec06/03-all-states-fixture.png) |
| 04 | [Fuera de ruta](../../output/playwright/spec06/04-outside-route-fixture.png) |
| 05 | [650 sedes](../../output/playwright/spec06/05-sites-650-fixture.png) |
| 06 | [Clusters en zoom bajo](../../output/playwright/spec06/06-clusters-low-zoom-fixture.png) |
| 07 | [Pines individuales en zoom alto](../../output/playwright/spec06/07-pins-high-zoom-fixture.png) |
| 08 | [Sede seleccionada](../../output/playwright/spec06/08-selected-client-fixture.png) |
| 09 | [Tarjeta contextual](../../output/playwright/spec06/09-context-card-fixture.png) |
| 10 | [Geozonas](../../output/playwright/spec06/10-geozones-fixture.png) |
| 11 | [Ruta planificada y observada](../../output/playwright/spec06/11-planned-observed-fixture.png) |
| 12 | [Filtro comercial](../../output/playwright/spec06/12-filters-fixture.png) |
| 13 | [Estado provisional](../../output/playwright/spec06/13-provisional-fixture.png) |
| 14 | [Catálogo vacío](../../output/playwright/spec06/14-empty-catalog-fixture.png) |
| 15 | [Sin ruta asignada](../../output/playwright/spec06/15-no-route-fixture.png) |
| 16 | [Pantalla completa](../../output/playwright/spec06/16-fullscreen-fixture.png) |

La vista de 650 sedes y las mediciones usan puntos ficticios. Algunas teselas pueden mostrar detalle desigual durante zoom por la carga de OpenStreetMap; la evidencia comercial no depende de esa tesela.

## Rendimiento combinado

Chromium en Vite local, tres navegaciones por escenario. `Inicial` mide desde navegación hasta host, panel y capa planificada montados y dos cuadros de animación. Los cambios se miden desde el clic sintético hasta DOM actualizado y dos cuadros. `Zoom` incluye una espera fija de 450 ms para animación, por lo que **no es tiempo puro de clustering**. Memoria es `performance.memory.usedJSHeapSize` tras `HeapProfiler.collectGarbage` con CDP en cada repetición. Mediana y p95 interpolado son descriptivos con `n=3`, no SLA.

| Sedes / GPS | Inicial ms med/p95 | GPS +1 ms med/p95 | Estado ms med/p95 | Filtro ms med/p95 | Zoom ms med/p95 | Heap MiB med/p95 | HTTP med | `/api/` |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 50 / 1.000 | 191 / 202,7 | 48,9 / 58,9 | 50,2 / 50,6 | 32,9 / 33,2 | 500,1 / 514,8 | 13,4 / 13,4 | 61 | 0 |
| 650 / 10.000 | 296 / 305 | 59,4 / 73,1 | 50,6 / 50,6 | 33,4 / 33,4 | 500,4 / 514,4 | 16,6 / 16,6 | 61 | 0 |
| 650 / 100.000 | 824 / 914 | 281,7 / 295,6 | 47 / 50,1 | 33,6 / 34 | 499,8 / 500,1 | 45,8 / 45,8 | 64 | 0 |
| 2.000 / 50.000 | 502 / 540,7 | 192,3 / 207 | 50,4 / 50,8 | 33,3 / 33,5 | 516,6 / 517 | 30,2 / 30,2 | 76 | 0 |
| 5.000 / 100.000 | 815 / 906,8 | 293,2 / 348,5 | 50,2 / 55,5 | 33,4 / 33,9 | 517,2 / 518,5 | 47,7 / 47,7 | 64 | 0 |

La referencia W1/W2 para 100.000 GPS fue 686 ms inicial, 359 ms al añadir una posición y 37,9 MiB de heap, en una corrida sintética distinta. Con 650 sedes/100.000 GPS, la mediana inicial fue 824 ms (+138), la actualización 281,7 ms (−77,3) y el heap 45,8 MiB (+7,9). Con 5.000 sedes/100.000 GPS fueron 815 ms (+129), 293,2 ms (−65,8) y 47,7 MiB (+9,8). Ambas corridas usaron GC explícito para el heap, pero las condiciones de navegación y la carga comercial difieren; hace falta un proceso fresco y entorno controlado antes de fijar un umbral.

La vista inicial ajusta el zoom al recorrido GPS completo: cuando el fixture contiene 10.000–100.000 puntos geográficamente extensos, las sedes se agrupan en un solo pin o quedan fuera del viewport. Por ello se midió también navegación centrada en sedes densas: 650 sedes/10.000 GPS mostró 49 clusters antes del zoom y 40 pines individuales después (644 ms zoom y 378 ms desplazamiento); 5.000 sedes/100.000 GPS mostró 9 clusters y luego 187 clusters visibles (646 ms zoom y 398 ms desplazamiento). Son mediciones únicas de interacción, no p95. En ambos casos hubo un solo host Leaflet. [Scripts de medición](../../output/playwright/spec06/benchmark-commercial.js) y [densidad](../../output/playwright/spec06/benchmark-clusters.js).

Las 61–76 solicitudes HTTP por navegación provinieron del laboratorio Vite y teselas; hubo 0 a `/api/` porque el fixture no consulta servicios. El código del catálogo pagina clientes y consulta sedes/geozonas solo al seleccionar; recibir una posición GPS no tiene dependencia que recargue el catálogo. El navegador confirmó 0 solicitudes API durante cambios sintéticos de GPS, ruta, filtro y dispositivo, y el host Leaflet siguió conectado. Esta evidencia no reemplaza una traza HTTP de integración real ni prueba latencia de servicios comerciales.

## Pruebas y gates

- Web: 85/85 pruebas, incluidas W3/W4, GPS, clientes, SPEC-03 Web y MDM Web. El adaptador cubre provisionalidad, no incumplimiento por ausencia de GPS, fecha/dispositivo, ruta, filtros, búsqueda y geozonas; clustering cubre coordenadas coincidentes y selección.
- API: 20/20 MDM OAuth, 55/55 fundamento/MDM/visitas, 2/2 cookie staging y 8/8 continuidad GPS. La geometría de flechas pendiente de W1 pasó 6/6 pruebas aisladas y conserva el límite de proyección de 400 flechas.
- `npm run lint`, `npm run typecheck`, `npm run contracts:check` y `npm run build --workspace @geops/web`: salida 0. Lint conserva 37 advertencias del repositorio; build advierte un chunk de 576 kB. No se cambió OpenAPI.
- Interacciones Chromium: ruta B, búsqueda, capa apagada, posición nueva, cambio de dispositivo, catálogo vacío y denegado, pantalla completa y persistencia del host Leaflet. El menú de capas quedó accesible sobre la tarjeta comercial. [Script de interacción](../../output/playwright/spec06/interaction-commercial.js).

## Límites y aislamiento

No se tocó APK, servicio GPS, ManageEngine, polling, base operativa, contenedores, staging, producción ni `main`. No se desplegó ni se cargaron clientes ficticios fuera del laboratorio local. Las capturas y benchmarks son sintéticos y la evaluación comercial sigue siendo autoridad del backend. W5, W6 y promoción quedan pendientes de autorización separada.
