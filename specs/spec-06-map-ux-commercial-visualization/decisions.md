# Decisiones de diseño y asuntos por aprobar

| ID | Decisión W0 | Motivo / condición |
| --- | --- | --- |
| D-01 | Conservar Leaflet 1.9.4 y teselas configuradas. | Los mapas existentes ya lo usan; la separación por capas no requiere otro motor. Reconsiderar solo con benchmark/limitación demostrada. |
| D-02 | El recorrido se basa en `captured_at`; `received_at` informa demora. | Protege el orden de evidencia tardía y no hace map matching. |
| D-03 | Los tramos confirmados y los inciertos son proyecciones visuales reversibles. | No mutar `position_event`, no inferir visita ni ocultar datos originales; la tabla conserva cada punto. |
| D-04 | La etiqueta “Ubicación actual” queda deshabilitada hasta aprobar una política de frescura y calidad; usar “Última conocida”. | Un punto reciente no prueba actualización continua. Mostrar captura, recepción y edad. |
| D-05 | Los colores MAP-008 son tokens de interfaz, no enums persistidos. | Adaptador explícito desde estados SPEC-03. `MISSED` requiere `NOT_VISITED` definitivo y política aprobada; en la base actual se muestra evidencia insuficiente o estado provisional. |
| D-06 | Ruta planificada dibuja geometría solo si un servicio autorizado la provee; con paradas se usa secuencia esquemática, etiquetada. | El orden visual de SPEC-03 no es itinerario vial. |
| D-07 | Cliente/sede y visita son entidades distintas; un cliente puede tener varias sedes o visitas. | Marcadores y filtros se anclan a site/visit y conservan IDs de ambos. |
| D-08 | Las preferencias de capas podrán guardarse localmente, con versión y clave por usuario, sin DB. | No es evidencia ni política; cerrar al perder sesión y no guardar coordenadas/visitas. |
| D-09 | Clustering es visual y por viewport/zoom, con expansión/lista para coordenadas iguales. | Evita fusionar entidades y mantiene acceso a estados relevantes. |

## Decisiones que requieren aprobación antes de la wave correspondiente

1. **Frescura y “actual” (W1/W2):** edad máxima, calidad mínima, sesión activa y comportamiento offline. Mientras tanto solo “última conocida”.
2. **Umbrales de tramo (W1):** hueco de captura, precisión y velocidad físicamente plausible por contexto. Los 5 min y 100 m del código son referencias visuales existentes, no calibración de negocio; fijar versión y ensayar con campo.
3. **Mapeo de estado comercial (W4):** confirmar cuándo un resultado SPEC-03 deja de ser provisional y puede ser “MISSED”; revisar tratamiento de `UNATTRIBUTABLE`, `CANCELLED`, `IN_PROGRESS` y fuera de ruta con producto/compliance. `OFF_ROUTE_VERIFIED` no se deduce de distancia visual.
4. **Fuente y alcance de clientes (W3/W4):** catálogo comercial autorizado, identidad/código, permisos de consulta masiva y política para candidatos KMZ. Sin ello, capa comercial no disponible.
5. **Geometría planificada (W4):** decidir si se publicará línea autorizada o solo secuencia de paradas; no llamar “ruta vial” a segmentos rectos.
6. **Costos y carga (W5):** proveedor/volumen de teselas, umbrales de render y contrato de paginación/viewport comercial tras medir base. No introducir un endpoint sin revisión.

La permanencia mínima de 10 minutos acumulados solicitada se representa desde `dwell_required_s` del snapshot de la visita. SPEC-03 permite valores por visita; la interfaz no fija 600 s para todos los clientes. Ausencia GPS no equivale a incumplimiento y posiciones fuera de ruta no se descartan.
