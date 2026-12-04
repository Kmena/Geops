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
| D-22 | Evaluación de visitas comerciales no programadas durante la jornada laboral autorizada. | Decisión R2 del propietario: permanencia acumulada de 600 s con evidencia GPS suficiente en una sede confirmada; no requiere ruta, no modifica paradas ni cumplimiento y no prueba venta. La jornada comercial es explícita por vendedor, fecha, zona IANA e intervalos UTC; una política de captura GPS o ventana de ruta no la sustituye. Sin jornada verificable no se acredita. La identidad lógica conservadora es vendedor + sede + fecha comercial; múltiples eventos en la misma jornada no se cuentan como frecuencia definitiva. |

## Decisiones que requieren aprobación antes de la wave correspondiente

1. **Frescura y “actual” (W1/W2):** edad máxima, calidad mínima, sesión activa y comportamiento offline. Mientras tanto solo “última conocida”.
2. **Umbrales de tramo (W1):** hueco de captura, precisión y velocidad físicamente plausible por contexto. Los 5 min y 100 m del código son referencias visuales existentes, no calibración de negocio; fijar versión y ensayar con campo.
3. **Mapeo de estado comercial (W4):** confirmar cuándo un resultado SPEC-03 deja de ser provisional y puede ser “MISSED”; revisar tratamiento de `UNATTRIBUTABLE`, `CANCELLED`, `IN_PROGRESS` y fuera de ruta con producto/compliance. `OFF_ROUTE_VERIFIED` no se deduce de distancia visual.
4. **Fuente y alcance de clientes (W3/W4):** catálogo comercial autorizado, identidad/código, permisos de consulta masiva y política para candidatos KMZ. Sin ello, capa comercial no disponible.
5. **Geometría planificada (W4):** decidir si se publicará línea autorizada o solo secuencia de paradas; no llamar “ruta vial” a segmentos rectos.
6. **Costos y carga (W5):** proveedor/volumen de teselas, umbrales de render y contrato de paginación/viewport comercial tras medir base. No introducir un endpoint sin revisión.

La permanencia mínima de 10 minutos acumulados solicitada se representa desde `dwell_required_s` del snapshot de la visita. SPEC-03 permite valores por visita; la interfaz no fija 600 s para todos los clientes. Ausencia GPS no equivale a incumplimiento y posiciones fuera de ruta no se descartan.

## Aprobación W1/W2 — 2026-12-04

El responsable aprobó implementar W1 y W2 en el worktree de SPEC-06, sin W3 ni cambios de APK, API, MDM, bases o despliegue. Las decisiones siguientes reemplazan las preguntas visuales D-04 y parte de D-02 para esta fase; siguen siendo umbrales de presentación y no cambian alertas ni políticas GPS.

| ID | Decisión autorizada | Alcance |
| --- | --- | --- |
| D-10 | Antigüedad desde `captured_at`: ≤120 s “Ubicación reciente”; >120–300 s “Ubicación desactualizada”; >300 s “Última ubicación conocida”. | Solo vista actual. El período histórico muestra inicio/fin y hora de captura, sin etiqueta de actualidad. Valores configurables en el módulo visual. |
| D-11 | Azul continuo para puntos compatibles; >300 s de hueco entre capturas en la misma sesión produce enlace gris discontinuo; cambio de sesión no se conecta. | El enlace gris expresa intervalo sin evidencia continua, no un recorrido confirmado. Recepción tardía no crea hueco si las capturas son continuas. |
| D-12 | Salto espacial incompatible corta el trazo sin enlace. | Guardia visual provisional de 50 m/s tomada del parámetro de laboratorio `dwell-pair-v1` de SPEC-03; no clasifica visita ni modifica evidencia. Revisar con datos de campo antes de operación. |
| D-13 | Precisión ≥100 m usa el umbral visual `LOW_ACCURACY_M` existente; no se une como trazo confirmado. | Punto disponible en diagnóstico y tabla. No se reutiliza como umbral de verificación comercial. |
| D-14 | Preferencias de capas se guardan en `localStorage` con versión y clave de usuario, sin posiciones ni coordenadas. | Si el almacenamiento falla se usan defaults. La vista GPS sigue funcionando sin datos comerciales. |

W1/W2 conservarán Leaflet, el polling y el contrato de posiciones existentes. W3 sigue pendiente de autorización. El label “actual” no se usa: incluso ≤120 s es observación reciente, no transmisión continua probada.

## Auditoría y decisiones W3/W4 — 2026-12-04

El responsable aprobó W3/W4 solo en el worktree y laboratorio aislado. Se auditaron `ClientCatalog`, `RouteCatalog`, `ComplianceDashboard`, `CatalogMap`, `RouteMap`, `ComplianceMap` y sus rutas API. El catálogo permite paginar clientes, pero cada cliente expone solo su sede inicial; las demás sedes requieren `GET /clients/:id/sites` individual. No existe una lectura masiva de sedes o geozonas. El dashboard de cumplimiento da visitas, geozona histórica, contexto de ruta y `device_id` solamente con `visit.device.read`; sus visitas se paginan a 100. El vínculo de un GPS con un agente no tiene consulta directa por `device_id`, por lo que se identifica por `agents[].device_ids` del resultado autorizado y se vuelve a consultar el dashboard filtrado por agente. La fuente KMZ no tiene una lista global de candidatos autorizada para el mapa.

| ID | Decisión W3/W4 | Condición |
| --- | --- | --- |
| D-15 | El catálogo comercial se carga por páginas de clientes, sin consultas N+1 de sedes. La primera sede de cada cliente y las sedes de visitas autorizadas pueden dibujarse; las sedes adicionales requieren selección o un contrato masivo futuro. | No representar cobertura completa de establecimientos si el catálogo solo devuelve la sede inicial. |
| D-16 | Los estados de una visita se vinculan al GPS solo si el dashboard entrega `device_id` coincidente, agente y ventana/fecha compatibles. | Sin `visit.result.read` y `visit.device.read`, el mapa puede mostrar catálogo con estado desconocido; no inferir asignación. |
| D-17 | Una ruta seleccionable proviene de una asignación del dashboard para ese dispositivo y período. Sus paradas son snapshots autorizados. La línea entre paradas es esquemática, morada y discontinua. | No llamar itinerario vial ni calcular distancia de recorrido. |
| D-18 | `COMPLETED` se muestra como verificada con sello provisional si aplica. `NOT_VISITED` solo puede ser `MISSED` cuando `provisional=false` y `non_compliance_enabled=true`. `INCOMPLETE` conserva el resultado original y no se convierte en incumplimiento definitivo. | `OFF_ROUTE_VERIFIED` no tiene fuente explícita hoy; solo fixture rotulado. |
| D-19 | Las geozonas reales se dibujan desde `radius_m` de snapshots de visita y, para la sede seleccionada, desde revisión activa consultada a demanda. No se consulta una geozona por cada cliente. | Diferenciar historia de catálogo vigente. |
| D-20 | Agrupación local en píxeles con Leaflet, sin dependencia nueva. El grupo muestra cantidad y abre una lista si hay coordenadas coincidentes; zoom y filtros recalculan el grupo, no la instancia del mapa. | No almacenar identificadores ni coordenadas comerciales en preferencias. |
| D-21 | Los indicadores solo se muestran si el dashboard responde para el contexto autorizado. Catálogo, estado y rutas nunca se guardan en `localStorage`. | La fecha del dashboard es civil; un intervalo GPS más corto se rotula y filtra por intersección de ventana. |

La ausencia de lectura masiva de sedes y de candidato KMZ global limita el alcance operativo de W3. El resultado visual en fixtures no sustituye una integración comercial completa ni una validación de campo.

## Cierre de implementación W3/W4

- El mapa usa grupos Leaflet independientes para GPS, sedes, geozonas y conexión esquemática de paradas. Los cambios de capa, filtro, ruta, dispositivo y posición conservan la instancia del mapa; el botón de capas queda por encima de la tarjeta comercial abierta.
- La selección permanece visible aunque deje de coincidir con el filtro; el contador declara esta excepción. Las geozonas están apagadas por defecto y una sede seleccionada conserva su radio autorizado cuando existe.
- El catálogo puede mostrar únicamente la sede inicial de cada cliente y sedes adicionales del cliente seleccionado o de visitas autorizadas. La cobertura de todas las sedes, candidatos KMZ y el estado real fuera de ruta requieren contratos adicionales.
- La prueba de navegador, los 16 archivos visuales y el benchmark de cinco escenarios son sintéticos. No se usaron datos operativos ni se validó disponibilidad de servicios comerciales desplegados. Las decisiones de promoción y calibración permanecen fuera de W4.
