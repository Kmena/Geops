# Auditoría W0 — base `84367b3`

## Alcance y método

Lectura local de código y documentación del worktree aislado; sin abrir sesión operativa, ejecutar servicios o consultar DB. Antes de crear esta rama, la numeración SPEC-06 no existía en la base auditada ni se encontró una rama local SPEC-06. SPEC-03 y SPEC-05 sí existen. El checkout principal tiene cambios ajenos sin confirmar; no se copiaron. Esto es evidencia de repositorio, no de staging o de la prueba física activa.

| Tema | Evidencia | Estado/implicación |
| --- | --- | --- |
| Mapa GPS | `apps/web/src/gps/GpsDeviceWorkspace.tsx`, `GpsMap.tsx`, `map-model.ts` | Leaflet 1.9.4 con teselas OSM o URL local validada. Polyline azul de segmentos; todos los puntos son marcadores por defecto. Mapa falla con tabla de respaldo. |
| Segmentación | `tracking-model.ts` | Orden y deduplicación por `captured_at`/`event_id`; nuevo segmento al cambiar sesión o hueco >5 min. No separa salto espacial, coordenada inválida en modelo, ni baja precisión; el DTO remoto valida coordenadas y precisión al entrar. |
| Carga/actualización | `GpsDeviceWorkspace.tsx`, `load.ts` | Hasta 24 h; hasta 50 páginas de 100 = 5000 puntos; cursor, cancelación con AbortController y error de límite. Consulta completa cada 120 s solo si documento visible y con foco. `GpsMap` limpia y recrea capas en cada cambio de datos; no hay actualización incremental. |
| Tiempos y precisión | `tracking-model.ts`, `GpsDeviceWorkspace.tsx`, `GpsMap.tsx` | Zonas IANA seleccionables y `Intl.DateTimeFormat`; captura y recepción diferenciadas. Umbral visual de baja precisión 100 m. Última posición incluye antigüedad, pero un mapa histórico no equivale a ubicación actual. |
| API GPS | `remote.ts`, `gps-event-routes.ts`, `openapi.gps.design.yaml` | GET autenticado por dispositivo, motivo auditado, 24 h, 1–100/página y cursor. El DTO visible tiene `event_id`, `session_id`, captura/recepción, lat/lon y `accuracy_m`; velocidad y diagnóstico por punto no están en él. Requiere `gps.location.read` y alcance. |
| Mapas comerciales | `ClientCatalog.tsx`, `CatalogMap.tsx`, `RouteMap.tsx`, `ComplianceMap.tsx`, `VisitEvidenceMap.tsx` | Ya hay catálogo, rutas, geozonas, cumplimiento y evidencia local. Implementaciones Leaflet separadas repiten mapa/teselas/capas; `ComplianceMap` muestra la página de resultados y radio de snapshot; `VisitEvidenceMap` muestra trayectos de evidencia con permiso. No hay vista unificada ni clustering. |
| SPEC-03 | `specs/spec-03-clients-geofences-routes/wave5-closure.md`, `api-contracts.md` | Catálogo, rutas, asignaciones, evaluación y dashboard técnicos locales. Visitas provisionales; `NOT_VISITED` reservado; falta calibración/cierre/evidencia física. `GET /v1/admin/compliance` pagina 1–100 y máximo 31 días. |
| KMZ | `apps/web/src/imports`, `specs/spec-03-kmz-reviewed-import/` | Flujo de revisión/reconciliación distinto del catálogo oficial. Los ~650 puntos de referencia son candidatos; no se convierten en clientes ni visitas por proximidad. |
| SPEC-05 | `specs/spec-05-configuration-diagnostics/README.md`, `apps/web/src/app.tsx` | Workspace MDM/GPS y rutas Web actuales; ManageEngine sigue autoridad. W6 de laboratorio, sin validación de esta prueba de campo. |
| Estilos y pruebas | `gps/gps.css`, `styles.css`, `tracking-model.test.ts`, `gps.test.tsx` | Tokens parciales y pruebas GPS existentes. Los colores de cumplimiento están en `ComplianceMap.tsx` como valores literales; no hay contrato visual central. |

## Reutilización y huecos

Reutilizar transporte GPS, paginación, filtros temporales, tabla accesible, `tileTemplate`, atribución, carga diferida de Leaflet, cancelación, modelo de segmentos, mapa de evidencia y permisos SPEC-03. Extraer la infraestructura de mapa con cuidado: un único host y capas persistentes evitarían `clearLayers` total. Nuevos módulos: proyección de tramos con causas, flechas/decimación de pantalla, estado de capas, tokens comerciales, clustering y adaptadores de datos comerciales. No reemplazar Leaflet: ya soporta polyline, grupos de capas, marcadores y zoom; cambio de motor agregaría regresión sin beneficio demostrado.

## Diferencias entre el pedido y la base

El texto inicial supone que no existe catálogo operativo confirmado; en esta base sí hay implementación local SPEC-03. Sigue sin validación operativa ni autoridad para convertir el KMZ en clientes. El pedido llama MISSED a incumplimiento; la base no habilita `NOT_VISITED` sin política de cobertura. El pedido menciona velocidad/diagnóstico por punto; el DTO GPS actual no los entrega. Los mapas de ruta actuales muestran paradas/geozonas, no geometría vial. Estas diferencias se resuelven como límites de visualización en [decisions.md](decisions.md), no mediante cambios de API durante W0.
