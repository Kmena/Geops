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

Los tokens y etiquetas no sustituyen el `status` original. El adaptador W4 presenta `INCOMPLETE` como no verificable, `CANCELLED` como desconocido y estados futuros como desconocidos; la tarjeta conserva el `status` recibido. Los indicadores de la ruta seleccionada se derivan exclusivamente de las visitas autorizadas devueltas por el backend para esa asignación y cuyo intervalo intersecta el GPS. `indicators` del dashboard es global para la consulta y no se reutiliza como si correspondiera a la ruta seleccionada. `null` se renderiza “No disponible”.

## Contrato de detalle propuesto

`clientId`, `siteId`, nombre y código autorizados; estado y revisión de evaluación; ruta/revisión, agente, orden sugerido, ventana y zona; `first_qualified_fix_at`, `last_qualified_fix_at`, `dwell_credited_s`, `dwell_required_s`, cobertura, `last_evaluated_at`, procedencia y provisionalidad. Cada campo puede faltar. El componente muestra “No disponible” por campo y no sintetiza primera entrada/última salida exactas a partir de fixes: SPEC-03 las trata como observaciones/estimaciones. Radio usa snapshot de visita para historia y versión publicada para catálogo, con rótulo distinto.

## Contratos futuros que no se inventan en W0

Velocidad/diagnóstico por punto, búsqueda/viewport de clientes, geometría vial planificada, resultado fuera de ruta y frescura aprobada requieren revisión de fuente, permisos y versionado antes de uso. Fixtures pueden modelar esos campos en pruebas, siempre etiquetados sintéticos y sin publicarse en ambientes operativos.

## Hallazgos de implementación W3/W4

- `GET /v1/admin/client-capabilities` confirma `visit.catalog.read`; `GET /clients?limit=100&cursor=...` entrega cliente y **solo su sede inicial** (`site_id`, latitud, longitud). Las sedes adicionales necesitan `GET /clients/:id/sites` por cliente. No hay endpoint masivo de sedes ni catálogo espacial, por lo que W3 evita N+1 y declara cobertura parcial.
- `GET /v1/admin/compliance?from&to&limit&offset` entrega visitas con sede, coordenada, radio histórico, ruta, agente, ventana, permanencia, provisionalidad y evaluación. `device_id` se omite sin `visit.device.read`. `agents[].device_ids` permite identificar el agente del dispositivo con esa capacidad; luego `agent_id` acota el resultado. La lectura es paginada y no sustituye `gps.location.read`.
- La ruta planificada se representa únicamente como secuencia de paradas del snapshot de visitas de una asignación. `suggested_order` puede ordenar cuando está disponible; el dashboard actual no lo entrega, por lo que se conserva el orden de respuesta del backend. Una línea morada discontinua se rotula **conexión esquemática entre paradas**.
- El catálogo de geozonas es por sede. La geozona histórica de una visita viene en el snapshot del dashboard (`radius_m`, `geofence_revision`); una revisión vigente puede leerse a demanda para una sede seleccionada. No se fabrican radios.
- No existe en estos contratos un estado explícito de visita verificada fuera de ruta ni una lista global de puntos KMZ candidatos. Ambas representaciones quedan solo para fixtures, sin capa operativa activa.
- La Web no obtiene una asignación directa por `device_id`. Descubre un único agente mediante `agents[].device_ids`, consulta sus páginas de cumplimiento y conserva únicamente las visitas cuyo `device_id` y ventana coinciden con el GPS. Si falta el permiso, hay ambigüedad o no se encuentra vínculo, muestra “Sin ruta verificable” y estados desconocidos para el catálogo.
- El panel no calcula entrada/salida exactas: muestra primera y última observación acreditada, permanencia y revisión de geozona entregadas por cumplimiento. El orden de paradas de `GET /compliance` se conserva tal como lo ordena el backend por `suggested_order` y `stop_id`; el DTO no expone ese orden como campo para la tarjeta.

## Contratos R2 aditivos

R2 reemplaza la brecha de visitas adicionales descrita arriba. `POST/GET /v1/admin/commercial-workdays`, `POST /v1/admin/commercial-workdays/:id/revoke`, `POST /v1/admin/commercial-extra-visits/recompute` y `GET /v1/admin/commercial-extra-visits?device_id&from&to` se definen en [r2-commercial-extra.openapi.yaml](r2-commercial-extra.openapi.yaml). El listado solo devuelve presencias `COMPLETED` de sedes confirmadas y no asignadas, junto a contexto `assignment_state` y `workday_state`. Requiere `visit.result.read` y `visit.device.read`; crear/revocar jornada usa `visit.schedule.write`; recomputar usa `visit.evaluation.recompute`. `/clients` y `/catalog-map/sites` no cambian de respuesta.
