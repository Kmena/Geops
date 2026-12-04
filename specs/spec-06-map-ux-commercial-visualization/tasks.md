# Tareas y secuencia por waves

Cada wave requiere revisión de alcance y autorización explícita posterior a W0. No se usan datos operativos para aprobar una wave de laboratorio.

| Wave | Tareas | Dependencia y salida |
| --- | --- | --- |
| W0 | A01 auditar código/SPEC-00/03/05/KMZ; A02 numeración y worktree; A03 requisitos, contratos, UX, riesgos, tests y trazabilidad; A04 commit documental. | Documentos consistentes; sin cambios runtime. |
| W1 | B01 extraer proyección GPS pura; B02 línea azul y cortes; B03 flechas; B04 extremos/edad; B05 puntos opcionales; B06 pruebas T01–T04. | Aprobación de umbrales visuales o valores de laboratorio rotulados; API actual intacta. |
| W2 | C01 controles/leyenda; C02 centrar/seguir/selección; C03 preferencias locales; C04 accesibilidad/fallback; C05 T05/T08. | W1; no pérdida de foco ni recarga Leaflet por toggle. |
| W3 | D01 adaptador de pines con fixtures; D02 tokens/prioridad; D03 clustering/coincidencias; D04 geozonas autorizadas; D05 T06/T07. | Fuente comercial/permiso definidos; sintético solo laboratorio. |
| W4 | E01 adaptador SPEC-03 de estado/provisionalidad; E02 filtros/detalle/resumen; E03 capa de paradas o geometría revisada; E04 permisos/errores; E05 T06–T09. | Política de mapeo aprobada; nunca cálculo de visitas Web. |
| W5 | F01 baseline 4 escenarios; F02 optimización acotada; F03 WCAG/teclado; F04 capturas/regresión visual; F05 T11/T12. | Umbrales medidos y acordados; informe de costos. |
| W6 | G01 integración Web/API en laboratorio aislado; G02 E2E/contratos/regresión GPS/MDM; G03 build/typecheck/lint; G04 evidencia y revisión de alcance. | T01–T13 aprobados; cero APK/DB operativa. |
| W7 | H01 paquete/CI; H02 canary/observabilidad; H03 rollback ensayado; H04 autorización explícita y promoción. | W6 y aprobación de release independiente; no se ejecuta en este encargo. |

## Dependencias externas

- Fuente de clientes y sedes autorizada; candidatos KMZ reconciliados por SPEC-03 antes de tratarlos como clientes.
- Política de frescura/“actual”, umbrales de discontinuidad y rendimiento medidos.
- Política de cierre de evidencia, cobertura y calibración física SPEC-03 antes de mostrar incumplimientos definitivos.
- Contrato de geometría planificada y, si procede, búsqueda espacial/paginación comercial.
- Permisos granulares GPS/compliance y motivo de acceso; validación de contexto MDM SPEC-05 sin modificarlo.

## Riesgos y mitigaciones

| Riesgo | Mitigación |
| --- | --- |
| Unir puntos faltantes como recorrido real | Cortes con causa; tabla fuente; prueba T02. |
| Mapear provisional/ausencia GPS a incumplimiento | Tabla exhaustiva de estados, `MISSED` bloqueado y T06/T08. |
| Duplicar lógica de SPEC-03 o cambiar captura | Adaptador de lectura; gate de diff de alcance. |
| Mapa lento o costo de teselas alto | Baseline, clustering, simplificación solo visual y cuotas antes de endpoint nuevo. |
| Posiciones o clientes expuestos sin permiso | API como autoridad, motivo, no cache persistente de datos y pruebas 403. |
| Divergencia entre mapas actuales | Extraer host/tokens progresivamente; regresión de `/clients`, `/routes`, `/compliance` y GPS. |

## Ejecución autorizada W3/W4 — 2026-12-04

| Tarea | Resultado de laboratorio |
| --- | --- |
| D01–D04 | Capa comercial Leaflet, pines y prioridad, clustering, selección y radios autorizados; catálogo paginado de primeras sedes, consulta adicional solo al seleccionar. |
| D05 | Pruebas puras de catálogo, geozona activa, coincidencia de coordenadas, zoom y selección; capturas 01–10. |
| E01–E04 | Adaptador visual de visitas, contexto por dispositivo/intervalo/asignación, filtros, búsqueda, detalle, indicadores y conexión esquemática de paradas. Sin evaluación de visitas en Web. |
| E05 | Pruebas de estados, provisionalidad, fechas, permisos, cambios de ruta/dispositivo y navegador; capturas 11–16. |
| Deuda B03 | Geometría de flechas extraída sin cambio visual y cubierta por pruebas de orientación, separación, huecos, repetición y zoom. |

La medición y validación visual solicitadas en esta autorización se documentan en [w3-w4-lab-report.md](w3-w4-lab-report.md). No se inició W5 ni W6.

## R2

| Entrega | Estado |
| --- | --- |
| Auditoría de jornada y decisión D-22 | Implementada; fuente comercial explícita. |
| Migración 0043, evaluación adicional y reconciliación | Implementada en rama; validación PostGIS en laboratorio. |
| API aditiva, proyección morada y tarjeta | Implementada; 14 capturas reales, pendientes no verificable y sin ruta con adicional en navegador. |
| Escenario A/B/C, límites temporales y RBAC | 27 checks R2 PostGIS y 15 E2E; resultado en [informe R2](r2-lab-report.md). |
| Medición integral y 16 capturas | API/PostGIS en cinco escalas, SQL R2 y 14 capturas; render/GPS completo bloqueado por límite Web de 5.000 puntos. No iniciar W5. |
