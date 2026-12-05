# SPEC-06 W6-R1 · Diagnóstico y recuperación en laboratorio

## Ingestión y mapa

1. Identificar el intervalo y distinguir la tasa de solicitudes de la tasa de posiciones. Comparar `ack_ms` con `profile.transport.offered_to_ack_ms`. Si divergen, revisar espera del generador, sockets disponibles y reconexiones. Si ambas suben, seguir con `profile.api.api_ms`.
2. Correlacionar `pg_pool_ms`, `api_pool_waiting`, `sql_ms` y `commit_ms`. Si el pool acumula espera, comprobar CPU, I/O y esperas de PostgreSQL antes de aumentar conexiones. El benchmark incluye autenticación y cuota con efectos durables. Una adquisición de pool rápida tampoco descarta un bloqueo durante la transacción.
3. Verificar que `accepted_persisted` coincida con aceptados. Contar reenvíos y posiciones rechazadas por separado. Revisar el código de resultado y correlación registrados por la API. Un ACK aceptado requiere que la transacción termine. Las métricas de solicitud registran conteos y tiempos sin copiar credenciales ni coordenadas.
4. Para mapa, asociar `commercial` en los resultados a la vista previa, catálogo y visitas adicionales. Registrar tiempo y bytes de cada respuesta. Comparar `total_original`, cantidad de vértices, extremos y huecos. La vista previa simplificada preserva la navegación al detalle con cursor. Revisar primero si el intervalo, dispositivo, permisos y jornada corresponden al caso. [Evidencia de Chromium W6](../../output/spec06-w6/browser/results.json).

Durante una ejecución local se puede inspeccionar `pg_stat_activity` con el rol del laboratorio. La consulta evita contenido de las solicitudes y parámetros SQL.

```sql
SELECT application_name, state, wait_event_type, wait_event, count(*) AS connections,
       max(now() - query_start) FILTER (WHERE state = 'active') AS oldest_active
FROM pg_stat_activity
WHERE datname = current_database() AND pid <> pg_backend_pid()
GROUP BY 1, 2, 3, 4
ORDER BY connections DESC;
```

El tiempo desde el inicio de la consulta es una cota de la antigüedad de espera. Medir I/O y CPU de PostGIS con los contadores del contenedor propio del runner. El RSS y el event loop de Node contienen el trabajo del generador además de la API. Guardar las series junto con fechas de inicio y fin y el tamaño de los lotes.

## Worker

El worker de laboratorio usa un pool de hasta dos conexiones, timeout de consulta de 15 s, un trabajo por tick, 100 posiciones por barrido y debounce de 60 s. Las pruebas cortas provocan coincidencia con GPS con una cadencia más agresiva. Revisar `scanned`, `queued_contexts`, `processed`, `failed`, `pending`, `running`, `failed_terminal`, `current_job_retries`, `oldest_pending_s`, `processing_ms` y `backpressure` por tick. El limitador de 1.000 trabajos pendientes o activos deja las capturas disponibles para el siguiente barrido.

Si suben a la vez la cola y la antigüedad, distinguir trabajos próximos a sus reintentos de trabajos que exceden los 15 minutos de lease. El ensayo W6 comprobó reclamo, caída durante evaluación y recuperación tras reiniciar PostGIS. Para parar el worker de laboratorio enviar `SIGTERM` y aguardar el cierre del pool. Chequear si quedan trabajos persistentes y si hay algún activo antes de continuar con un cambio de imagen. [Evidencia de resiliencia](../../output/spec06-w6/worker-resilience.json).

## Continuidad y coste

```powershell
pwsh -NoProfile -File scripts/run-spec06-w6-r1-soak.ps1
pwsh -NoProfile -File scripts/measure-spec06-w6-postgis.ps1 -SoakPid <PID> -IntervalSeconds 60
```

El primer comando mantiene temporalmente una solicitud de energía de Windows y la libera al salir. El PID lo imprime el runner. El segundo valida el PID y el contenedor antes de recoger CPU, memoria e I/O. Comparar relojes de pared y monotónico y comprobar la cobertura independiente de GPS y worker antes de aceptar 7.200 segundos. Una suspensión, hueco de muestreo sobre el límite o deriva invalidan el resultado. Si el entorno se interrumpe, conservar el archivo antes del siguiente ensayo.

Para estimar costes de una futura promoción, medir CPU y memoria de API y worker por separado, conexiones, WAL y E/S de PostGIS, almacenamiento de posiciones y logs, y bytes por tipo de lectura de mapa. Registrar duración y número de dispositivos y supervisores para extrapolar al volumen real. Estos ensayos consumen recursos de Windows y Docker local. El coste de operación depende de los perfiles registrados en la infraestructura de destino. [Análisis de recursos W6](w6-resource-impact.md).

## Calibración comercial

La política aprobada acumula 600 s dentro de intervalos autorizados. La evidencia requiere pareja de posiciones compatible con la sesión, el vínculo histórico, la geocerca y el periodo. La configuración técnica de referencia limita huecos y crédito por pareja a 300 s, precisión a 25 m, velocidad a 50 m/s, y tiene tolerancia de borde de 0 m. Cada sede usa su radio efectivo y la incertidumbre GPS condiciona si el intervalo se clasifica dentro, fuera o indeterminado. La revisión técnica mantiene deshabilitado el incumplimiento definitivo y no tiene cobertura mínima calibrada. [Parámetros y gates](../../apps/api/src/db/migrations/0033_visit_coverage_calibration.sql) · [Algoritmo](../../apps/api/src/visit-dwell-engine.ts).

La aprobación de campo requiere trazas autorizadas con llegada y salida observadas, casos de borde, paso frente a la sede, interiores, pérdida de precisión, huecos y posiciones tardías. Registrar dispositivo, montaje, radio, ventana, distancia y errores de acreditación frente a la observación. Probar ubicaciones y modelos representativos y conservar la revisión de parámetros aprobada con su evidencia. Los resultados sintéticos sirven para verificar reglas y regresiones. La activación operativa sigue condicionada a esa evidencia física.
