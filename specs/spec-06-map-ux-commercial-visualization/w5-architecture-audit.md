# SPEC-06 W5 — auditoría técnica previa

Fecha: 2026-12-04. Base verificada `0f933d4`, rama `codex/spec06-map-ux-commercial-visualization`, árbol limpio. Solo laboratorio sintético.

## Automatización comercial

`position_event` se confirma dentro del servicio GPS antes del ACK. La evaluación planificada usa `visit_evaluation_job` en PostgreSQL, `FOR UPDATE SKIP LOCKED`, reintentos y `VisitEvaluationScheduler`; existe un worker separado y un timer API. La visita adicional R2 conserva revisión inmutable e idempotencia, pero `recompute` requiere llamada administrativa. `agent_device_link` atribuye cada captura al vendedor según su vigencia; `commercial_workday_window` autoriza la jornada sin depender de ruta ni política GPS.

Se reutiliza PostgreSQL y el patrón de worker. El mecanismo W5 lee posiciones **después** del commit GPS, agrupa por vendedor, fecha comercial y sedes candidatas, y difiere la ejecución por una ventana configurable (hipótesis inicial 60 s). Una marca `commercial_scan_at` identifica posiciones aún pendientes. Un cursor por `received_at` podría omitir una transacción que confirmase tarde; la marca persistente y `FOR UPDATE SKIP LOCKED` evitan esa carrera y sobreviven reinicios. Un worker separado, con activación explícita solo en `geops_verify_*` y `GEOPS_DATA_MODE=synthetic`, procesa trabajos acotados. No se cambia la ruta de ingestión ni la respuesta ACK. La invocación administrativa R2 permanece disponible.

La cola necesita una tabla nueva porque `visit_evaluation_job` exige `assignment_id`; una visita adicional puede no tener ruta. Se añaden índices parciales para posiciones pendientes y la cola. El barrido exige backpressure y telemetría de pendiente, edad, errores y tiempo. La recalculación debe limitarse a sedes afectadas, conservando toda la evidencia histórica de esas sedes para no perder permanencia acumulada ni posiciones tardías.

## Evaluación espacial

Existen GiST en `position_event.geom` y `client_geofence_revision.center`, ambos `geography(Point,4326)` en metros para `ST_DWithin`. La consulta R2 parte de todas las últimas geozonas y prueba cercanía contra posiciones; el plan de tres sedes usó nested loop, 499 buffers cacheados y no demuestra escalabilidad. La revisión W5 necesita prefiltro espacial indexable, última revisión activa, sede/cliente confirmados, exclusión de paradas programadas y plan `EXPLAIN (ANALYZE, BUFFERS)` con tamaños reales de laboratorio. No se permite comparar coordenadas en grados con radios en metros.

## Recorrido GPS

El endpoint de posiciones acepta máximo 100 por página y 24 h por consulta; ordena descendentemente por `(captured_at,event_id)` y cursor opaco. La Web consulta hasta 50 páginas y **rechaza** la vista al detectar más de 5.000 puntos. No presenta un trazo truncado como completo. El mapa usa `projectTrack` y capas Leaflet; ya diferencia huecos, saltos y calidad. La tabla diagnóstica debe seguir leyendo posiciones originales. W5 evaluará un contrato cartográfico de proyección visual separado para recorridos largos, con estado de integridad explícito y simplificación sin alterar `position_event` ni evaluaciones comerciales.

## Recuperación 0043

`maintenance-recovery.ts` fija `RECOVERY_TARGET_SCHEMA=42` y su manifiesto termina en `0042_mdm_policy_workflow.sql`. Los ensayos de recuperación y restore históricos también comparan 42. `migration-manager.ts` espera todas las migraciones presentes, por lo que una restauración a 0042 no puede declarar readiness en una candidata con 0043/0044. W5 documentará manifiestos, checksums, scripts afectados y plan W6; no modificará utilitarios instalados ni afirmará preparación para promoción.
