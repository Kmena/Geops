# Matriz MAP → tareas → waves → pruebas

`PENDIENTE` significa una wave futura; `PASS LAB` indica comprobación con datos sintéticos en W1/W2. Las partes W5/W6 siguen pendientes aunque la funcionalidad W1/W2 haya pasado.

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
