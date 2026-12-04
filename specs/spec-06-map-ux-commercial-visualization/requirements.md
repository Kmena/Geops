# Requisitos verificables

Todas las capas conservan procedencia y estado de disponibilidad. “Visible” significa que el usuario tiene permiso y existen datos auténticos para el alcance elegido. Los estados sintéticos solo se usan en laboratorio y se rotulan como tales.

| ID | Requisito y criterio de aceptación |
| --- | --- |
| MAP-001 | Trazar posiciones válidas por `captured_at` y desempate estable; azul, grosor configurable y uniones redondeadas; sin marcadores individuales por defecto ni alteración de coordenadas. Agregar posiciones nuevas sin reconstruir todo el mapa cuando sea posible. |
| MAP-002 | Capa de puntos GPS apagada al abrir. Al activarla, selección y tabla muestran coordenadas, captura, recepción, precisión y diagnóstico **solo si el contrato los entrega**; velocidad figura “No disponible” si falta. |
| MAP-003 | Indicadores de sentido sobre tramos confirmados, orientados por orden de captura, espaciados en píxeles según zoom y reducidos en densidad para evitar colisiones. No se dibujan sobre un hueco. |
| MAP-004 | Diferenciar inicio, fin histórico, última posición observada y “actual” solo con umbral de frescura aprobado. Mostrar siempre edad de captura, hora y zona. Si no hay política aprobada, llamar “última conocida”. |
| MAP-005 | Separar sesiones, huecos, coordenadas inválidas, precisión insuficiente y saltos imposibles con causa visual/textual. Captura tardía se inserta en su posición temporal; retraso de transmisión se informa aparte y no abre un hueco de captura por sí mismo. |
| MAP-006 | Selector compacto de capas sin reiniciar Leaflet: recorrido y dirección visibles; puntos, ruta planificada, geozonas y nombres ocultos; clientes visibles solo con datos/permisos; extremos visibles. Preferencia local opcional y acotada por usuario; falla de almacenamiento no rompe la vista. |
| MAP-007 | Pin comercial reutilizable con IDs separados de cliente/sede, nombre, coordenada, pertenencia a ruta, estado recibido, radio autorizado y disponibilidad. Selección y foco accesibles. El pin no evalúa visitas. |
| MAP-008 | Tokens de color más icono/texto para VERIFIED, PENDING, MISSED, NOT_ASSIGNED, OFF_ROUTE_VERIFIED, UNVERIFIABLE y UNKNOWN. MISSED solo con incumplimiento definitivo acreditado por backend; ausencia GPS nunca lo produce. Estado provisional se marca. |
| MAP-009 | Prioridad: seleccionado; parada de ruta; visita fuera de ruta acreditada; otros clientes; contexto secundario. Otros pines reducen tamaño/opacidad sin perder objetivo de interacción o alternativa de lista. Nombres bajo demanda. |
| MAP-010 | Agrupar pines cercanos a zoom bajo; mostrar conteo, permitir zoom al grupo, desagrupar y resolver coordenadas coincidentes mediante lista/expansión. Distribución de estados se evalúa sin esconder estados críticos. No se altera ubicación fuente. |
| MAP-011 | Geozonas apagadas salvo selección, activación de capa o diagnóstico autorizado; usar radio de snapshot/versionado cuando se consulta una visita. Sin radio, no dibujar círculo inventado. |
| MAP-012 | Detalle contextual sin salir del mapa; cada campo ausente muestra “No disponible”. Separar datos de cliente, asignación, evaluación, evidencia y tiempos. Captura/recepción y última actualización visibles con zona. |
| MAP-013 | Recorrido azul continuo y ruta planificada morada discontinua en capas independientes. Si solo hay paradas ordenadas, mostrar secuencia esquemática y advertir que no es ruta vial. Diferencias no se traducen automáticamente en incumplimiento. |
| MAP-014 | Filtros comerciales: todos, ruta, verificados, pendientes, sin visita acreditada **solo si estado definitivo**, no verificables, fuera de ruta acreditados, no asignados y sin estado. Sin dato/permisos se deshabilita la opción y se explica. |
| MAP-015 | Centrar recorrido, última posición y clientes de ruta; búsqueda y período; pantalla completa; seguimiento opcional que se suspende tras pan/zoom manual. Controles de teclado y salida visible. |

## Invariantes transversales

- Autorización y alcance tenant en servidor; la UI no infiere permisos ni amplía el período GPS de 24 h.
- La evaluación comercial usa evidencia y versiones históricas del backend, nunca distancias visuales del navegador. No se recalculan visitas durante render.
- La permanencia se muestra desde el snapshot: 600 s acumulados cuando así lo exige la visita concreta; puede variar entre visitas. Salida/reentrada conserva el acumulado según SPEC-03.
- El seguimiento corporativo y las posiciones fuera de ruta continúan independientes de rutas y visitas. APK Corporate y Personal conservan políticas separadas.
- Estados de carga, vacío, 401/403, 429, error de red/teselas y respuesta parcial distinguen falta de permiso de falta de datos. Ninguna cifra desconocida se sustituye por cero.

## Adenda R2 — política comercial aprobada

- R2 autoriza visitas adicionales en intervalos de jornada comercial explícitos por vendedor, fecha y zona IANA. No se deducen de horario de ruta ni de política de captura GPS. Sin jornada verificable no se acredita.
- Una sede confirmada no asignada requiere 600 s de permanencia acumulada con pares GPS válidos atribuidos al vendedor y dispositivo vigentes en captura. Posiciones tardías se ordenan por `captured_at`.
- Una presencia adicional por vendedor, sede y fecha comercial se proyecta independientemente de paradas programadas y de ventas. Superposición ambigua no acredita.
