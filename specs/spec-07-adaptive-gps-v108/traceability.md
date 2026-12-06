# Matriz de trazabilidad SPEC-07

La evidencia de W0 es diseño o auditoría. W1 integra los tres commits funcionales GPS v16 sobre SPEC-06; véanse [w1-integration-report.md](w1-integration-report.md), [w1-baseline-after.md](w1-baseline-after.md) y [w1-regression-report.md](w1-regression-report.md). Los cambios W2–W8 siguen sin autorización ni implementación en esta rama.

| ID | Requisito / componente actual | Diseño / wave | Verificación futura |
|---|---|---|---|
| GPS-001 | `TrackingController`, `AgentRuntime`, `PendingUploadJobService`: captura y envío comparten estado | separar ejecutores/locks W1 | red ausente no detiene callback/persistencia |
| GPS-002 | `TrackingController.onLocationDecision` solicita por política, rechaza antiguos | solicitud 60 s, observaciones separadas W1 | medir solicitud/callback/fix/cola en 48 h |
| GPS-003 | cada fix aceptado crea LOCATION; sin referencia movimiento | >50 m desde referencia persistida W2 | 20/40/55 m y reboot |
| GPS-004 | tiempo, coordenada y precisión rudimentaria actual | calidad/histéresis calibrada W2 | ruido, precisión, velocidad/saltos Moto G06 |
| GPS-005 | SPEC-06 usa `position_event` original | conservar fixes y clasificación aditiva W2 | geozona cruzada <50 m y 600 s |
| GPS-006 | `AgentStore` cifrado, 10k/32 MiB | esquema aditivo/capacidad sin poda W2/W6 | corte escritura, 48 h y alertas |
| GPS-007 | prompt 300 s + sweep 15 min | objetivo 600 s, un gate W3 | scheduler real, ACK parcial |
| GPS-008 | `NETWORK_TYPE_ANY`, NetworkCallback diagnóstico | red utilizable + intento TLS, sweep W3 | Wi-Fi no VALIDATED, portal, solo Wi-Fi |
| GPS-009 | sin trigger específico de fix recuperado | recuperación persistida + trigger consolidado W3 | GPS vuelve con/sin red |
| GPS-010 | `LifecycleDiagnostics` 300 s, outbox; health v1 | heartbeat 600 s reutilizado/versionado W4 | quieto/sin GPS/pendientes y ACK |
| GPS-011 | diagnósticos mezclan frescura | cuatro estados independientes W4 | no inferir apagado/inmovilidad |
| GPS-012 | `recoverListener`; policy Fused 12 min solo GPS v16 | escalonado/cooldown W5 | 120/180/300/600 s propuestos, no garantizados |
| GPS-013 | AtomicBoolean job, sin fase estable | desfase periódico/jitter reintento W3 | 25 simultáneos/distribuidos |
| GPS-014 | `BatchSync` valida IDs de ACK | mantener identidad y parcial W3/W6 | ACK perdido/tardío/replay |
| GPS-015 | mapa, worker y `evaluateDwell` SPEC-06 | fixes originales y tres frescuras W4 | 10 escenarios comerciales |
| GPS-016 | flavors Corporate/Personal; políticas distintas | aislamiento y regresión W1–W6 | fuera de jornada Personal, package |
| GPS-017 | `com.geops.corporate`, ManageEngine | actualización piloto in-place W6/W7 | firma, MDM, permisos/política |
| GPS-018 | esquema local 1; versión base 1.0.7.1 | migración y versionCode > instalado W6/W7 | pendientes v1.0.7.8 conciliados |
| GPS-019 | `Diagnostics` + `DiagnosticOutbox` | eventos/contadores acotados W4/W5 | huecos 7–10 min rastreables |
| GPS-020 | W6-R2 pool/ACK/500 abiertos | medición comparada W6 | batería, API, SQL/WAL, HTTP |

En W1 (`SPEC07_W1_PASS_LAB`): GPS-001/002/007/012/014/018 se cotejaron mediante Android/JVM, GPS API y rollback de esquema; GPS-005/015/020 mediante PostGIS, Web, Chromium y cinco fases de 25 dispositivos; GPS-006/016/017 mediante almacenamiento cifrado, flavors y MDM sintéticos. Esta evidencia es de laboratorio, sin instalación in-place real. Véanse [decisions.md](decisions.md) para las decisiones abiertas, [test-plan.md](test-plan.md) para gates y [tasks.md](tasks.md) para el orden.
