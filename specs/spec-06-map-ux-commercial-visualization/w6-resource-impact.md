# SPEC-06 W6 · Impacto técnico y medición posterior en AWS

El laboratorio comparte cómputo y disco entre los ensayos. Los contenedores de carga limitan PostgreSQL a 1 CPU y 1 GiB. El generador HTTP, Fastify y el worker comparten el proceso Node en la comparación, de modo que su CPU y RSS reflejan el conjunto. La diferencia entre pares sirve para detectar presión, con atribución de CPU por servicio todavía pendiente.

| Factor | Evidencia de laboratorio | Serie necesaria para ver el impacto operativo |
| --- | --- | --- |
| Recepción GPS | Lotes firmados, transacción de persistencia, ACK y conteos verificados. Parejas con worker activo e inactivo. | CloudWatch para latencia y errores por endpoint, volumen por minuto, latencias de commit y retraso de capturas. Mantener datos de dispositivo fuera de etiquetas. |
| Worker comercial | Lecturas de lote, evaluaciones, trabajos activos y pendientes, antigüedad, duración y retraso de actualización. Presupuesto de laboratorio configurable por ciclo. | CPU, memoria y conexiones atribuibles al proceso, tasa de trabajo, reintentos y saturación. Correlacionar con IOPS, WAL y bloqueos de PostgreSQL. |
| API cartográfica | Cinco escalas Chromium, bytes de respuesta y heap. Vista original paginada. | Solicitudes y bytes por intervalo, egress, latencia y concurrencia. Separar consulta de catálogo, proyección y páginas originales. |
| Catálogo y teselas | 5.000 sedes filtradas visibles y clustering en la captura de mayor escala. | Solicitudes de tesela y transferencia por dispositivo y zoom en agregado, caché y disponibilidad del proveedor. Revisar condiciones y facturación del proveedor que llegue a autorizarse. |
| Almacenamiento | La cola y los índices añaden filas y escrituras de mantenimiento. Los respaldos lógicos pequeños miden recuperación con datos conocidos. | Tamaño de tabla e índice, retención, crecimiento del WAL, almacenamiento y transferencia de respaldos. |
| Logs | Métricas agregadas por ciclo y evidencia sintética sin coordenadas ni credenciales en el JSON de rendimiento. | Volumen ingerido, cardinalidad, retención y costo del registro. Correlacionar con errores y latencia por ventana temporal. |

Correlacionar los intervalos y etiquetas de entorno con CloudWatch y AWS Cost Explorer antes de cuantificar impacto monetario. La telemetría W6 no separa CPU máxima de API/worker/DB bajo carga mixta en el mismo host ni cuantifica cambios en facturación.
