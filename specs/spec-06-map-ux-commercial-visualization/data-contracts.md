# Datos y contrato de presentación

## Fuentes existentes

| Fuente | Campos confirmados / límite | Autoridad |
| --- | --- | --- |
| GET `/v1/admin/devices/:id/locations` | `event_id`, `session_id`, `captured_at`, `received_at`, `latitude`, `longitude`, `accuracy_m`; 24 h, 1–100 por página, cursor; motivo auditado. | Evidencia GPS. No entrega velocidad ni diagnóstico por punto en el DTO Web actual. |
| Catálogo SPEC-03 | Cliente, sede y geozona versionada a través de rutas de `/v1/admin/clients` y sedes. | Identidad comercial explícita; no inferir desde KMZ. |
| Rutas SPEC-03 | Plantilla y revisión con paradas, sede, obligatoriedad y orden sugerido; asignación/ventana en agenda. | El orden visual no describe calles ni optimiza navegación. |
| GET `/v1/admin/compliance` | Resultados paginados 1–100, máximo 31 días, `indicators`, `items`, `locations`, `location_access`, `reconciliation_policy`; permisos separados. | Evaluación/proyección backend, actualmente provisional. |

## Adaptador visual propuesto

| Visual | Entrada autorizada | Presentación segura |
| --- | --- | --- |
| VERIFIED | `COMPLETED` | “Visita completada”, con “Provisional” mientras aplique. No suprimir condición. |
| PENDING | `PENDING` | “Pendiente de evaluación”. `IN_PROGRESS` se nombra “En curso” y no se fusiona silenciosamente. |
| MISSED | `NOT_VISITED` definitivo y política aprobada de cobertura/cierre | “Sin visita acreditada” o “Incumplida” según decisión de producto; **no disponible ahora** si backend reserva el estado. |
| UNVERIFIABLE | `INSUFFICIENT_EVIDENCE` | “Evidencia insuficiente”; `UNATTRIBUTABLE` conserva “Sin atribución” y explicación. |
| OFF_ROUTE_VERIFIED | Resultado explícito de visita completada fuera de asignación, con vínculo/autorización | No inferir por proximidad a cliente o trazo; sin contrato actual, estado no disponible. |
| NOT_ASSIGNED | Sede fuera de la ruta seleccionada según asignación/revisión explícitas | No confundir con cliente sin datos de ruta. |
| UNKNOWN | Estado ausente/desconocido, falta de permiso o campo no integrado | Neutral, con causa; nunca pintar como fuera de ruta o cero. |

Los tokens y etiquetas no sustituyen el `status` original. Los valores `INCOMPLETE`, `CANCELLED` y cualquier futuro estado se muestran por nombre y condición provisional hasta que una tabla de mapeo aprobada los cubra. Las métricas superiores consumen `indicators` del backend y conservan denominador, alcance temporal y frescura; no suman marcadores de la página como si fueran el total. `null` se renderiza “No disponible”.

## Contrato de detalle propuesto

`clientId`, `siteId`, nombre y código autorizados; estado y revisión de evaluación; ruta/revisión, agente, orden sugerido, ventana y zona; `first_qualified_fix_at`, `last_qualified_fix_at`, `dwell_credited_s`, `dwell_required_s`, cobertura, `last_evaluated_at`, procedencia y provisionalidad. Cada campo puede faltar. El componente muestra “No disponible” por campo y no sintetiza primera entrada/última salida exactas a partir de fixes: SPEC-03 las trata como observaciones/estimaciones. Radio usa snapshot de visita para historia y versión publicada para catálogo, con rótulo distinto.

## Contratos futuros que no se inventan en W0

Velocidad/diagnóstico por punto, búsqueda/viewport de clientes, geometría vial planificada, resultado fuera de ruta y frescura aprobada requieren revisión de fuente, permisos y versionado antes de uso. Fixtures pueden modelar esos campos en pruebas, siempre etiquetados sintéticos y sin publicarse en ambientes operativos.
