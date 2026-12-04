# Diseño detallado de software (SDD)

## Secuencia de consulta

```mermaid
sequenceDiagram
  actor U as Supervisor
  participant W as GpsDeviceWorkspace
  participant G as API GPS
  participant C as API comercial SPEC-03
  participant M as MapWorkspace
  U->>W: Selecciona dispositivo y período
  W->>G: GET locations (motivo, cursor, límite)
  loop hasta cursor nulo o límite seguro
    G-->>W: posiciones y cursor
  end
  W->>M: posiciones válidas + disponibilidad
  alt permisos y datos comerciales
    W->>C: catálogos/ruta/compliance acotados
    C-->>W: DTO autorizados y frescura
    W->>M: pines, paradas y evaluaciones recibidas
  else sin datos/capacidad
    W->>M: capa comercial no disponible
  end
  M-->>U: trazo, leyenda y detalle accesible
```

## Interfaces internas propuestas

`MapSourceState<T> = {kind: 'available'; value: T; fetchedAt: string; provenance: string} | {kind: 'loading'|'empty'|'forbidden'|'error'|'not-integrated'; reason?: string}`. Ningún array vacío representa error o permiso denegado. `TrackProjection` contiene `confirmedSegments`, `uncertainLinks`, `endpoints`, `directionAnchors`, `rejectedIds` y causas. `CommercialProjection` contiene `sites`, `visits`, `plannedStops`, `summary` y referencias de versión. Estas son interfaces de presentación, no contratos API ni nuevos campos persistentes.

El adaptador de visitas convierte DTO SPEC-03 a estado visual con función pura y tabla exhaustiva; enum nuevo en DB queda prohibido. Desconocidos quedan `UNKNOWN` con estado original visible. Se conserva `evaluation_no`, `rule_version`/algoritmo, `last_evaluated_at`, `reconciliation_policy` y `provisional`. `COMPLETED` no pierde marca provisional; `NOT_VISITED` solo produce `MISSED` si el backend lo define como definitivo según política aprobada. `IN_PROGRESS`, `UNATTRIBUTABLE`, `CANCELLED` y `INCOMPLETE` mantienen etiqueta propia o neutral hasta decidir equivalencia comercial; no se fuerzan a PENDING/MISSED.

## Ciclo de vida Leaflet

Montar una instancia por vista. Mantener `LayerGroup` por capa y actualizar únicamente grupos afectados. Zoom cambia densidad de flechas/clusters sin nueva consulta GPS. `fitBounds` se ejecuta al abrir o al pulsar centrar, no tras cada polling. Selección se conserva por ID si aún pertenece al resultado; foco de teclado vuelve al marcador/lista equivalente después de render. Se desmontan observadores, listeners y mapas al salir. El mapa no bloquea lectura textual.

## Contratos de error

`401` inicia recuperación de sesión; `403` muestra permiso insuficiente sin filtrar existencia de cliente/ubicación; `429` respeta espera; respuesta inválida evita dibujo parcial; fallo de teselas conserva geometría y tabla; falta de catálogo deja GPS completo. Los timestamps inválidos se apartan del trazo, se cuentan para diagnóstico y se notifica que el recorrido está incompleto. Si el servidor devuelve datos parciales o paginación inconclusa, no se presenta “recorrido completo”.

## Integración y versión

Los componentes nuevos viven junto a `apps/web/src/gps/` y `apps/web/src/map/` según revisión W1; no se acopla una ruta comercial a `GpsDeviceWorkspace.tsx`. Las consultas comerciales usan clientes del `api/client.ts` actual y endpoint `GET /v1/admin/compliance` cuando aplica. Si W4 necesita búsqueda por viewport o geometría de ruta, primero se versiona y revisa contrato; W0 no lo presupone. No alterar `openapi.gps.design.yaml` para dibujo. La capa puede estar apagada sin consulta comercial.
