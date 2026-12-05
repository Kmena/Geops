# Tareas y secuencia por waves

Cada wave requiere revisión de alcance y autorización explícita posterior a W0. No se usan datos operativos para aprobar una wave de laboratorio.

| Wave | Tareas | Dependencia y salida |
| --- | --- | --- |
| W0 | A01 auditar código/SPEC-00/03/05/KMZ; A02 numeración y worktree; A03 requisitos, contratos, UX, riesgos, tests y trazabilidad; A04 commit documental. | Documentos consistentes; sin cambios runtime. |
| W1 | B01 extraer proyección GPS pura; B02 línea azul y cortes; B03 flechas; B04 extremos/edad; B05 puntos opcionales; B06 pruebas T01–T04. | Aprobación de umbrales visuales o valores de laboratorio rotulados; API actual intacta. |
| W2 | C01 controles/leyenda; C02 centrar/seguir/selección; C03 preferencias locales; C04 accesibilidad/fallback; C05 T05/T08. | W1; no pérdida de foco ni recarga Leaflet por toggle. |
| W3 | D01 adaptador de pines con fixtures; D02 tokens/prioridad; D03 clustering/coincidencias; D04 geozonas autorizadas; D05 T06/T07. | Fuente comercial/permiso definidos; sintético solo laboratorio. |
| W4 | E01 adaptador SPEC-03 de estado/provisionalidad; E02 filtros/detalle/resumen; E03 capa de paradas o geometría revisada; E04 permisos/errores; E05 T06–T09. | Política de mapeo aprobada; nunca cálculo de visitas Web. |
| W5 | F01 cinco escalas sintéticas; F02 optimización acotada y recorrido extenso; F03 WCAG/teclado; F04 capturas/regresión visual; F05 T11/T12; automatización comercial y cierre R2 autorizados. | Resultados y pendientes en informe W5; umbrales operativos aún sin acuerdo. |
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

## W5 — ejecución de laboratorio autorizada el 2026-12-04

La autorización W5 amplía F01–F05 con cierre R2, worker comercial, evaluación espacial, recorrido extenso, concurrencia, costos y auditoría de recuperación. Las tareas quedan trazadas en [el informe W5](w5-lab-report.md):

| Bloque | Salida verificable |
| --- | --- |
| W5-A | Casos R2 persistidos de dispositivo, jornada, visita sin ruta, evidencia insuficiente, captura tardía, replay y aislamiento; dos capturas adicionales de API real. |
| W5-B/C | Worker PostgreSQL separado y protegido para laboratorio; cola consolidada, reintentos, backpressure, selección GiST y plan `EXPLAIN (ANALYZE, BUFFERS)`. |
| W5-D | Endpoint aditivo de proyección visual, originales paginados, integridad visible y cortes conservados. |
| W5-E/F | Cinco escalas sintéticas, concurrencia 1/10/25/50/100 e informe de factores de costo sin cifras monetarias. |
| W5-G/H | E2E real, capturas, accesibilidad móvil, regresiones, contratos, lint, typecheck y build. |
| W5-I | Auditoría de la incompatibilidad de recuperación 0043/0044 y gate obligatorio W6; no se cambia el utilitario de mantenimiento. |

W6 y W7 conservan sus gates propios. La autorización W5 no habilita despliegue ni promoción.

## W6 · Validación de laboratorio

| Bloque autorizado | Evidencia |
| --- | --- |
| W6-A · Esquema, respaldo y recuperación | [Auditoría, procedimiento y rollback](w6-recovery-and-rollback.md) y resultados 0042/0043/0044. |
| W6-B/C · ACK y carga mixta | Comparación con lotes GPS reales y API cartográfica concurrente. La aceptación de rendimiento se verifica por separado. |
| W6-D · Recorridos | Cinco escalas Chromium con API real, geometría completa y originales paginados. |
| W6-E · Resiliencia y estabilidad | Ensayos de claims abandonados, reintentos, reinicio y duración sostenida. |
| W6-F · Readiness | [Informe W6](w6-lab-report.md) con evidencia y gates pendientes de promoción. |
