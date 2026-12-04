# SPEC-06 W3/W4-R1 — auditoría comercial

Fecha: 2026-12-04. Base: `320295f`. Alcance: rama aislada y datos sintéticos.

## Causa raíz: catálogo multisedes

`ClientCatalogService.listClients` consulta `client` y usa un `LEFT JOIN LATERAL` sobre `client_site` con `ORDER BY created_at,id LIMIT 1`. El DTO `CatalogClient` expone solo `site_id`, latitud y longitud de esa sede inicial. `getClient` usa la misma semántica. Las demás sedes sí se persisten en `client_site` y se recuperan mediante `GET /v1/admin/clients/:id/sites`, con paginación por código por cliente. El frontend W3 proyectaba el DTO de clientes con `sitesFromClients` y consultaba otras sedes únicamente al seleccionar. La limitación es **consulta SQL y contrato de clientes**, no pérdida de persistencia ni serialización.

Consumidores actuales de `/v1/admin/clients`: `ClientCatalog`, `RouteCatalog`, `useCommercialCatalog` de SPEC-06 y pruebas del cliente API. `ClientCatalog` y `RouteCatalog` dependen de que cada ítem sea un cliente, no una fila por sede. El endpoint y DTO se conservan. R1 añade una lectura específica por sede, sin duplicar tablas ni cambiar la semántica existente.

`client_site` ya dispone de `client_site_client(tenant_id,client_id,id)` y GiST para `center`; `client_geofence_revision` tiene índice por `(tenant_id,client_id,site_id,revision DESC)`. La primera versión cartográfica paginará por `(client_id,id)` sobre el índice existente. El filtro por bounding box se deja fuera del primer contrato porque la consulta completa paginada permite medir cardinalidad y costo antes de agregar otra variante; el índice espacial ya está disponible si el laboratorio muestra necesidad. No se crea índice ni migración sin un `EXPLAIN` que lo justifique.

## Causa raíz: visita fuera de ruta

`VisitEvaluationService` itera exclusivamente `assignment_visit` de una `route_assignment` y produce evaluaciones vinculadas a `assignment_id` y `stop_id`. `ComplianceDashboard` une `route_assignment`, `assignment_visit` y la evaluación vigente; por tanto no devuelve un establecimiento sin parada ni resultado `OFF_ROUTE_VERIFIED`. `outside_credited_s` mide tiempo observado **fuera de la geozona de una parada asignada** y no acredita una visita a otra sede. `agent_device_link` determina identidad del dispositivo en la ventana, pero no autoriza por sí solo una ventana comercial para una sede sin parada.

El motor de permanencia `evaluateDwell` sí conoce 600 segundos acumulados y barreras de calidad, pero requiere `startsAt`, `endsAt`, radio y vínculo autorizados. No existe una política aprobada para la ventana de visita fuera de ruta, vigencia y reconciliación tardía. R1 no creará un enum persistente ni inferirá visitas desde la polyline. La proyección `OFF_ROUTE_VERIFIED` permanece bloqueada hasta definir esa política y exponer evidencia evaluada por backend. Un resultado `COMPLETED` de una parada asignada no se etiquetará fuera de ruta por comparación espacial.

## Identidad, acceso y aislamiento

`visit.catalog.read` más acceso al tenant operativo protege el catálogo. `visit.result.read` protege el dashboard; `visit.device.read` expone el dispositivo asociado a la visita. El catálogo cartográfico debe usar la misma comprobación de tenant/permiso que `listClients` y excluir clientes/sedes inactivos. No incluirá staging KMZ ni candidatos. Los estados del mapa siguen separados del catálogo; su caché solo puede vivir en memoria del perfil autorizado y debe descartarse al cambiar de usuario.

## Laboratorio

Las pruebas existentes exigen `GEOPS_DATA_MODE=synthetic` y una base nueva `geops_verify_*`. Docker Desktop estuvo detenido al inicio de R1; una vez disponible se ejecutó `run-spec06-r1-integration.ps1` en un contenedor nuevo, enlazado solo a loopback, con seis suites comerciales y PostGIS. El arranque inicial de la imagen tardó más que el límite antiguo de 15 segundos por la inicialización de `template_postgis`; el runner R1 espera hasta 180 segundos. No se tocó ningún contenedor ni base operativa. La validación del navegador y los cinco escenarios de rendimiento integral se informan por separado; las pruebas unitarias no los sustituyen.
