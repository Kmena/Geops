# Diseño técnico

## Arquitectura de lectura

```mermaid
flowchart LR
  GPS[API GPS actual] --> GA[Adaptador GPS]
  C[Catálogo / rutas SPEC-03] --> CA[Adaptador comercial]
  V[Compliance SPEC-03] --> CA
  GA --> VM[Modelo de mapa puro]
  CA --> VM
  VM --> MW[MapWorkspace / Leaflet]
  MW --> GL[Capas GPS]
  MW --> CL[Capas comerciales]
  VM --> TB[Tabla y panel accesibles]
```

`GpsDeviceWorkspace` conserva carga, filtro temporal y permisos. Un `GpsMapWorkspace` futuro recibe DTO ya validados y estado de disponibilidad, controla viewport y capas Leaflet persistentes. Transformaciones puras producen segmentos, extremos, flechas y marcadores; render no consulta API ni calcula visitas. El adaptador comercial no se monta sin capacidad/tenant. La vista `/compliance` sigue válida; la unificación es progresiva y no elimina rutas existentes por adelantado.

## Capas y responsabilidades

| Módulo propuesto | Responsabilidad | Reutilización |
| --- | --- | --- |
| `GpsMapWorkspace` | Host Leaflet, teselas, zoom, errores, resize, viewport y foco. | `GpsMap`, `tileTemplate`, fallback de tabla. |
| `GpsTrackLayer` | Polyline azul de tramos confirmados y gris discontinuo para conexión incierta **solo cuando sea honesta**; actualización por delta. | `mapLayers`, `routeSegments`; extraer clasificación. |
| `GpsPointsLayer` | Puntos opcionales y popup diagnóstico; límite de render/decimación solo visual. | `RemotePosition`, tabla existente. |
| `TrackDirectionLayer` | Flechas orientadas en distancia de pantalla, recalculadas al zoom. | Leaflet polyline; sin dependencia nueva inicialmente. |
| `TrackEndpointsLayer` | Inicio, fin histórico y última conocida con hora/edad. | Selección actual y función de antigüedad. |
| `ClientMarkersLayer` / `ClientClusterLayer` | Pines autorizados, prioridad, clustering, expansión de coincidencias. | `CatalogMap`, `RouteMap`, `ComplianceMap`; composición, no fusión de datos. |
| `ClientGeofenceLayer` | Radio de versión/snapshot según selección y permiso. | Círculos SPEC-03. |
| `PlannedRouteLayer` | Línea autorizada o secuencia de paradas esquemática, morado discontinuo. | `RouteMap`/route revision. |
| Controles/panel | Layers, leyenda, filtros, búsqueda, detalle, resumen y estado de datos. | Filtros URL de `/compliance`, componentes de Shell. |

## Proyección de tramos

1. Rechazar del trazo coordenadas no finitas/fuera de rango, pero conservar el registro para diagnóstico si la API lo permite. Ordenar por `captured_at` UTC, desempate por `event_id`, deduplicar ID. El API actual valida estos campos; la transformación se defiende también ante fixtures/cambios de contrato.
2. Crear corte al cambiar sesión o al superar el umbral de captura. Clasificar precisión del punto y salto espacial usando distancia/tiempo solo como **calidad de dibujo**. No estimar carretera, permanencia ni estado comercial.
3. Si la causa es desconocida, interrumpir la línea. Línea gris discontinua puede indicar una conexión hipotética solo con etiqueta “tramo sin evidencia continua”; no debe confundirse con recorrido confirmado. No mostrar flechas en ella.
4. `received_at - captured_at` describe latencia de envío; no corta por sí solo. Una llegada tardía inserta punto y vuelve a proyectar solo sus tramos vecinos. Una corrección de sesión o filtros obliga a reproyección completa.
5. Conservar array fuente para tabla/evidencia; simplificar o decimar solo geometría de pantalla. Extremos y puntos seleccionados nunca se omiten. Las reglas/umbrales son configurables y versionados en frontend, separados del algoritmo de visitas.

## Estado UI y actualización

La capa de datos se identifica por dispositivo, período UTC, zona de presentación, sesión, tenant y capacidad. Un `AbortController` cancela peticiones antiguas. El contrato actual permite 24 h, 100 por página y 5000 puntos por lectura completa; si se alcanza el límite, mostrar error y pedir rango menor, no dibujar un recorrido parcial como total. El polling actual de 120 s con foco se conserva inicialmente. W1 medirá cambios y solo después hará reconciliación incremental por IDs; nunca se asume que “ahora” significa streaming. Prefs de capas son estado local, no datos comerciales.

Cada capa tiene estados `available`, `empty`, `forbidden`, `loading`, `error`, `not-integrated`. `not-integrated` y `forbidden` no generan conteos cero. Al cambiar dispositivo/período se invalida selección y solo se conserva preferencia de capas. El seguimiento automático se suspende al pan/zoom manual y requiere reactivación explícita.

## Permisos y privacidad

La web solicita posiciones solo con `gps.location.read`, motivo auditado y tenant. Catálogo, rutas y cumplimiento usan capacidades SPEC-03 existentes; selección de visita no habilita coordenadas de evidencia sin `visit.evidence.read`, `gps.location.read` y motivo cuando aplique. No escribir coordenadas, nombres ni estados en `localStorage`, analytics o logs. No unir por proximidad un punto GPS y cliente en navegador. La API sigue autoridad para evaluar y filtrar resultados. Los mapas sin teselas permanecen legibles con capas y tabla, atribución OSM se conserva.

## Migración visual

W1 sustituye solo el render GPS dentro de la ruta actual, con feature flag de laboratorio y comparación del mismo DTO. W2 añade controles. W3 compone pines sintéticos únicamente en test/story/laboratorio. W4 conecta adaptadores a servicios reales según permisos, sin duplicar endpoint ni inventar campos; evalúa consolidar los mapas existentes tras regresión. Cada wave deja la UI funcional sin capa comercial. Véanse [SDD.md](SDD.md) para secuencia e interfaces y [rollout-rollback.md](rollout-rollback.md) para promoción.

## Implementación acotada R2

La migración 0043 registra intervalos comerciales `[starts_at, ends_at)` y resultados adicionales inmutables con puntero actual. La evaluación por vendedor/fecha requiere una invocación administrativa y una revisión de algoritmo aprobada; la revisión técnica 3 se admite únicamente en `geops_verify_*` sintético. Una consulta espacial de candidatos con `ST_DWithin` reduce sedes y la evaluación usa `evaluateDwell` con límite de 200 candidatos y 5.000 posiciones por ventana. La misma pareja GPS acreditada en varias sedes produce `AMBIGUOUS`. La proyección Web consulta una sola API por dispositivo/período, dibuja morado solo `COMPLETED` y conserva el porcentaje de ruta desde `/compliance`.
