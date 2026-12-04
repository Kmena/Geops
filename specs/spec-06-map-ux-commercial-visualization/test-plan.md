# Plan de pruebas y gates

**W0 ejecuta solo validación documental.** Los casos siguientes son obligatorios para W1–W6 y no se marcan aprobados aquí. Fixtures sintéticos se rotulan y se aíslan de entornos operativos.

| ID | Nivel | Casos principales | Wave |
| --- | --- | --- | --- |
| T01 | Unitario | Orden por captura, desempate, deduplicación, posición tardía y recepción demorada. | W1 |
| T02 | Unitario | Segmentos: sesión, >umbral, coordenada inválida, precisión baja, salto espacial, 0/1 punto; causa y conservación de fuente. | W1 |
| T03 | Unitario | Flechas por zoom, separación mínima, orden cronológico y ausencia sobre huecos. | W1 |
| T04 | Componente | Línea sin puntos por defecto; extremos/edad; activar puntos y tabla diagnóstica sin alterar geometría. | W1–W2 |
| T05 | Componente | Selector de capas, leyenda, navegación, seguimiento pausado por interacción, fallback sin teselas y foco/teclado. | W2 |
| T06 | Unitario | Mapeo exhaustivo de estados, provisionalidad, desconocido, campos ausentes, filtros y prioridad visual. `NOT_VISITED` no aparece sin fuente definitiva. | W3–W4 |
| T07 | Componente | Pines por estado, selección, detalle, geozona con radio autorizado, cluster, zoom y coordenadas coincidentes. | W3–W4 |
| T08 | Integración | Permisos GPS/comerciales, 401/403/429, error/cursor, ausencia catálogo, cambio dispositivo/período, cancelación y no duplicar peticiones. | W1–W4 |
| T09 | Integración | Plan esquemático vs geometría autorizada; superposición con trazo; sin inferencia de visita ni off-route por proximidad. | W4 |
| T10 | E2E | Histórico, última conocida, puntos, clientes, filtros, geozonas, clustering, ruta planificada con fixtures, GPS sin comercio. | W6 |
| T11 | Visual | Escritorio, móvil, pantalla completa, zoom bajo/alto, 650 clientes, recorrido extenso, seleccionado, huecos, vacío y temas existentes. | W5–W6 |
| T12 | Rendimiento | Cuatro escenarios, p50/p95, memoria, HTTP/teselas, pan/zoom y degradación explícita al límite API. | W5–W6 |
| T13 | Regresión | Suites GPS Web, clientes/rutas/compliance, MDM Web, contratos GPS, typecheck, lint, build y diff de alcance. | W6 |

## Criterios particulares

- Un punto recibido tarde entra entre capturas previas; no cambia hora de captura ni crea hueco por retraso de transmisión.
- Un salto incierto no aparece azul continuo. El mapa y la tabla nombran la razón; ninguna visita cambia por la visualización.
- Recorrido histórico nunca muestra “actual” sin política de frescura aprobada.
- Capa comercial sin permiso no revela nombres, IDs ni conteos. Ausencia de datos muestra “No disponible” o vacío correcto, no cero inventado.
- Con dos sedes en las mismas coordenadas se pueden seleccionar ambas; un cluster informa cantidad y no colapsa identidad.
- Un resultado provisional conserva su etiqueta y revisión; `INSUFFICIENT_EVIDENCE` no se representa como incumplimiento.
- Una carga GPS que supera 5.000 puntos declara límite y pide acotar período; no se etiqueta trazo parcial como completo.

## CI/CD propuesto

Reutilizar scripts `npm run lint`, `npm run typecheck`, `npm run test --workspace @geops/web`, `npm run contracts:check` y `npm run build`; añadir pruebas específicas de mapas y E2E al pipeline existente cuando se implemente. El gate visual compara capturas aprobadas por viewport/tema con revisión humana de cambios intencionales. Un job de benchmark aislado publica métricas, no despliega. `git diff --check` y lista de rutas modificadas verifican que no cambiaron Android, GPS backend, MDM o migraciones. Los gates de W7 se detallan en [rollout-rollback.md](rollout-rollback.md).

## Gates R2

Ejecutar `scripts/run-spec06-r1-integration.ps1 -OnlyR2` para migración limpia, jornada ausente, 9/10 min, idempotencia, RBAC, proyección y escenario A/B/C. Ejecutar `scripts/run-spec03-wave5-browser-e2e.ps1 -OnlyR2` para Chrome con API/PostGIS reales y capturas sin interceptores. Conservar la regresión de seis suites R1, pruebas Web/API, lint, typecheck, OpenAPI y build. El informe R2 enumera cada caso no cubierto como pendiente; ninguna captura fixture acredita integración real.
