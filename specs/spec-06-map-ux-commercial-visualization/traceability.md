# Matriz MAP → tareas → waves → pruebas

La primera tabla registra el estado histórico al cierre de W2. Las secciones posteriores actualizan R1, R2 y W5; `PASS LAB` significa comprobación con datos sintéticos. W5 está parcial y W6 sigue pendiente.

| Requisito | Tareas | Wave | Pruebas | Estado al cierre de W2 |
| --- | --- | --- | --- | --- |
| MAP-001 | B01–B02, F02 | W1/W5 | T01/T02/T04/T12 | W1 PASS LAB; W5 pendiente |
| MAP-002 | B05 | W1 | T04/T08/T10 | W1 PASS LAB; integración futura pendiente |
| MAP-003 | B03 | W1 | T03/T10/T11 | W1 PASS LAB; ampliación visual futura pendiente |
| MAP-004 | B04, C02 | W1/W2 | T04/T05/T10 | W1/W2 PASS LAB; E2E futuro pendiente |
| MAP-005 | B01–B02 | W1 | T01/T02/T11 | W1 PASS LAB; ampliación visual futura pendiente |
| MAP-006 | C01/C03 | W2 | T05/T08/T10 | W2 PASS LAB; integración futura pendiente |
| MAP-007 | D01/D02 | W3 | T06/T07/T08 | PENDIENTE |
| MAP-008 | D02/E01 | W3/W4 | T06/T07/T08 | PENDIENTE |
| MAP-009 | D02/D03 | W3 | T06/T07/T11 | PENDIENTE |
| MAP-010 | D03/F02 | W3/W5 | T07/T10/T12 | PENDIENTE |
| MAP-011 | D04 | W3 | T07/T10 | PENDIENTE |
| MAP-012 | E02/E04 | W4 | T06/T07/T08/T10 | PENDIENTE |
| MAP-013 | E03 | W4 | T09/T10/T11 | PENDIENTE |
| MAP-014 | E02/E04 | W4 | T06/T08/T10 | PENDIENTE |
| MAP-015 | C02/C04 | W2 | T05/T10/T11 | W2 PASS LAB; ampliación visual futura pendiente |

G01–G04 de W6 integran todos los requisitos y T13 comprueba regresión. H01–H04 de W7 son controles de promoción, no funcionalidades MAP nuevas. La evidencia W1/W2 está en [w1-w2-lab-report.md](w1-w2-lab-report.md).

## Estado tras la ejecución autorizada W3/W4

| Requisitos | Evidencia W3/W4 | Límite que impide PASS completo |
| --- | --- | --- |
| MAP-007, MAP-009, MAP-010, MAP-011 | Capa de sedes, prioridad, clustering, selección y geozonas; T06/T07 y capturas 01–10. | El catálogo masivo solo expone primera sede; las demás se consultan a demanda. Candidatos KMZ sin listado global. |
| MAP-008, MAP-012, MAP-014 | Estados, filtros, búsqueda, detalle e indicadores por asignación; T06/T08 y capturas 02–04, 08–09, 12–15. | Fuera de ruta verificada depende de un resultado explícito aún no emitido; integración real no ensayada. |
| MAP-013 | Ruta planificada morada esquemática junto a GPS azul; T09 y captura 11. | Sin itinerario vial; dashboard no expone geometría de calles. |
| MAP-003 | Flechas de dirección cubiertas con prueba geométrica aislada. | Sin modificación de comportamiento de W1. |

El estado de laboratorio es `SPEC06_W3_PARTIAL` y `SPEC06_W4_PARTIAL`; las pruebas sintéticas y de contrato no sustituyen W6 ni autorización operativa. Detalle en [w3-w4-lab-report.md](w3-w4-lab-report.md).

## Corrección W3/W4-R1

| Requisitos | Cambio R1 | Evidencia | Límite pendiente |
| --- | --- | --- | --- |
| MAP-007, MAP-009, MAP-010, MAP-011 | Contrato `/v1/admin/catalog-map/sites` con una fila por sede, geozona propia y cursor; Web pagina sedes y permite actualización manual. | OpenAPI R1; 76 comprobaciones de catálogo en PostGIS, pruebas de adaptador, permisos y paginación. | Capturas del mapa GPS conectado a la API y medición extrema a extremo. |
| MAP-008, MAP-012, MAP-014 | Proyección explícita de asignación por sede; conteos de clientes, sedes y paradas separados. | Pruebas unitarias R1 y suites de evaluación/cumplimiento PostGIS. | `OFF_ROUTE_VERIFIED` no lo emite el backend; falta política de ventana autorizada. |
| MAP-013 | Sin cambio de geometría planificada. | Regresión Web y suite de agenda. | No hay itinerario vial ni validación integral nueva de ruta planificada frente a GPS. |

R1 no inicia W5 ni modifica el APK, el servicio GPS operativo, MDM o las bases operativas. El detalle de los gates y de las pruebas pendientes consta en [r1-lab-report.md](r1-lab-report.md).

## Trazabilidad R2

| Requisito | Implementación | Evidencia |
| --- | --- | --- |
| Jornada comercial autorizada | `commercial_workday_window`, API de autorización/revocación, D-22. | Prueba de ausencia de jornada, creación, lectura y RBAC PostGIS. |
| Permanencia adicional de 600 s | `CommercialExtraVisitService` + `evaluateDwell`, vínculo temporal agente/dispositivo. | Caso de 9 y 10 minutos, captura tardía, repetición e historial. |
| Multisedes y cumplimiento | `assignment_visit` A/B, evaluación C independiente y `/compliance`. | Escenario sintético A verde, B pendiente, C morado, 50% sobre 2 paradas. |
| Mapa comercial | `/commercial-extra-visits` + adaptador Leaflet y tarjeta. | Prueba Web y capturas reales R2 según informe. |

Los estados individuales y pruebas omitidas constan en [r2-lab-report.md](r2-lab-report.md); W3/W4-R2 cierran como `PARTIAL` de laboratorio, sin habilitación operativa.

## Trazabilidad W5

| Requisito o gate | Implementación W5 | Evidencia y límite |
| --- | --- | --- |
| MAP-001, MAP-003, MAP-005 | Proyección GPS visual completa por intervalo de hasta 24 h, cortes, inicio/final y originales paginados. | API PostGIS, prueba geométrica y Chromium con más de 6.000 posiciones; detalle por zoom y última posición incremental aún no se implementan. |
| MAP-007–MAP-011 | Sedes multisitio, geozonas y pines conservados. | Catálogo PostGIS, plan espacial de 5.000 geozonas y dos capturas R2 faltantes. La matriz de cinco escalas no se reprodujo completa en el navegador. |
| MAP-008, MAP-012–MAP-014 | Evaluación automática de visita adicional y lectura comercial por contexto; ruta y cumplimiento siguen independientes. | Worker PostGIS, cambio de dispositivo/jornada, sin ruta, evidencia insuficiente, recepción tardía, idempotencia y E2E real. La geometría planificada sigue siendo esquemática. |
| F01–F05 y W5-B–H | Escalas API, concurrencia, estados visuales, costo, accesibilidad y regresiones. | [Informe W5](w5-lab-report.md), [auditoría técnica](w5-architecture-audit.md) y [costos](w5-cost-analysis.md); algunas métricas de ingestión y navegador quedan pendientes. |
| W5-I / W6 | Recuperación supervisada de esquema 0043/0044. | [Auditoría de recuperación](w5-recovery-audit.md): el manifiesto sigue en 0042; gate de W6 sin ejecutar. |

W5 aporta nueva evidencia a W3 y W4, pero sus criterios de medición integral y geometría/detalle todavía impiden declarar cierre completo. Mantener `SPEC06_W3_PARTIAL` y `SPEC06_W4_PARTIAL` hasta los gates indicados en el informe W5.

## Trazabilidad W6

| Requisitos y pruebas | Evidencia nueva | Límite de aceptación |
| --- | --- | --- |
| MAP-001–006, MAP-015 · T01–T05, T10–T12 | Cinco escalas Chromium, extremos, orden, hueco explícito, completitud, dos páginas originales y medidas de zoom/arrastre. | El refresco vuelve a consultar el intervalo y no mide actualización incremental. |
| MAP-007–011 · T06/T07/T11/T12 | Catálogo filtrado y clustering hasta 5.000 sedes con API real. Capturas de referencia W5 para geozonas y visita no verificable. | Candidatos KMZ y aceptación integral de rendimiento quedan abiertos. |
| MAP-008, MAP-012–014 · T06/T08/T09/T13 | Evaluaciones y cumplimiento por separado en R2/W5. Recuperación W6 prueba conservación de evidencia comercial, rutas y visitas. | Calibración y cambio de vendedor/revocación del vínculo en la UI no certificados. |
| W6-A, G01–G04 | Ledger 0044, respaldo y restauración, controles de identidad y rollback de la transacción interrumpida. | Un cambio de imagen compatible todavía requiere ensayo del paquete correspondiente. |
| W6-B/C/E y T12/T13 | Comparación de ACK por escala, carga mixta, métricas y ensayos de fallos. | La decisión de rendimiento y estabilidad queda en el [informe W6](w6-lab-report.md). |
| W6-F / H01–H04 | Evidencias vinculadas al código de laboratorio. | Promoción requiere cumplir gates y autorización posterior de W7. |

## Trazabilidad W6-R4

| Requisito | Evidencia |
| --- | --- |
| R4-A/B · HTTP 500 y 503 | [Clasificación histórica por ruta, diagnóstico reproducido y correcciones](w6-r4-http-audit.md). La lectura de catálogo prueba recuperación ante adquisición y cancelación PostgreSQL. |
| R4-C/D/E · Admisión, GPS y PostgreSQL | [Comparación de pool compartido y 3+2](w6-r4-http-audit.md#ensayo-con-las-mismas-cinco-conexiones). [Operaciones por lote y durabilidad](w6-r4-lab-report.md#cambios-de-rendimiento). |
| R4-F · Reenvío de 375 posiciones | [Conciliación por ID, timestamp y recibo](w6-r4-lab-report.md#conciliación-de-375-posiciones). |
| R4-G/H/I/J · Capacidad, ráfagas y worker | [Informe de capacidad y decisiones de promoción](w6-r4-lab-report.md). La calibración física conserva el estado `PENDING_FIELD`. |
| R4-K · Validación visual | [API real, Chromium y registros de carga por ráfaga](../../output/playwright/spec06-w6-r4/results.json). |
| R4-L · Estabilidad, recuperación y rollback | [Evidencia del ciclo de imágenes](w6-r4-lab-report.md#rollback-de-imagen-y-recuperación). [Regresiones que conservan los contratos](w6-r4-lab-report.md#regresiones). |

## Trazabilidad W6-R5

| Criterio con el worker apagado | Evidencia |
| --- | --- |
| Lecturas del mapa y vista previa | [Ráfagas, causas HTTP y Chromium](w6-r5-lab-report.md#mapa-en-chromium-y-regresiones-de-api). |
| ACK p95 ≤ 2 s con 25 dispositivos | [Matriz nominal escalonada y simultánea](w6-r5-lab-report.md#matriz-nominal-con-el-worker-apagado) y [prueba continua](w6-r5-lab-report.md#estabilidad-continua-con-el-worker-apagado). |
| Posiciones, fechas de captura y recibos durables | [Conciliación de ACK y recuperación](w6-r5-lab-report.md#correcciones-e-integridad). |
| Compatibilidad y reversión | [Reversión de imagen local](w6-r5-lab-report.md#reversión-local-con-el-worker-apagado). |
