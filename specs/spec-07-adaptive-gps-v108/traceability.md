# Matriz de trazabilidad SPEC-07

## W7-A — firma histórica Corporate

| Requisito | Evidencia | Gate |
|---|---|---|
| Procedimiento original | runbook SPEC-04, Gradle histórico modificado localmente para 16, APK v16 de igual SHA-256 que instalado | RECUPERADO |
| Certificado y package | `apksigner` v15/v16/build local: SHA-256 `539cc2a1…3374be8`, v2; `aapt`: `com.geops.corporate` | PASS firma local, código 14 no instalable |
| Código 17 | instalado 16; sin release GitHub ni artefacto posterior revisado; historial MDM no disponible | SIN ASIGNAR |
| Backend v4 | ruta autenticada v4, ACK GPS/Alive independientes, migraciones 0045/0046 | Requiere entorno compatible antes de actualizar |

Véase [w7-a-signing-recovery-report.md](w7-a-signing-recovery-report.md). W6 conserva su estado histórico, W7-B no empezó.

## W6 — integración, actualización y límites

| Requisito | Evidencia W6 | Gate |
|---|---|---|
| Pendientes/ACK GPS y Alive | `combinedAliveWireTest`: pérdida de respuesta tras commit, reapertura AES-GCM y replay de IDs/batch; recibos separados | PASS JVM; Android instrumentado pendiente |
| Backend legacy frente a v4 | 404 deja EVIDENCE original pendiente, sin downgrade v3 | PASS fallo seguro; backend v4 requerido para instalación |
| Offline Corporate/Personal | `corporateContinuityTest`: 48 h/7 d/30 d+, revocación y Personal 12 h | PASS JVM; gates W2 de revocación/antirollback completos abiertos |
| Actualización 1.0.7.9→1.0.8 | Moto G06 ADB: instalado `com.geops.corporate`/16, certificado `539cc2a1…3374be8`; debug local /14 con certificado diferente | FAIL_LAB comparación de firma/versionCode; BLOCKED in-place/KeyStore real |
| Watchdog y almacenamiento | JUnit W5, `storagePauseTest`, límites 128 MiB/100.000/64 MiB | PARTIAL; Doze/fix físico/margen W2 pendientes |
| Comercial y SPEC-06 | 27/27 legacy y 27/27 compacto reutilizados; ningún cambio de reglas o rama SPEC-06 | PASS_LAB sintético; campo pendiente |

Detalle, matriz de backend y gates separados en [w6-integration-report.md](w6-integration-report.md).

## W4-R2 + W5 — trazabilidad de laboratorio

| Requisito | Implementación | Evidencia / límite |
|---|---|---|
| Alive+GPS un HTTP | v4 `diagnostic_snapshot`, `CombinedAliveBridge`, outbox existente | HTTP loopback 2→1; payload JSON +23 bytes; validación física pendiente |
| ACK independiente | `diagnostic_ack`/`diagnostic_error`, ACK GPS existente | Integración PostGIS y wire JVM; interrupción Android pendiente |
| Legacy y Alive-only | endpoint diagnóstico y v1/v2/v3 intactos | GPS mixto y diagnóstico; APK instalada pendiente |
| Huecos 7m42/10m17 | `ProviderWatchdog` monotónico 120/180/300/600 s | JUnit con tiempo simulado; Moto G06 pendiente |
| Fallback/cooldown | `GeopsLocationService` Fused/GPS/Network y generación | Build/test local; proveedor físico y Doze pendientes |
| Autorización/almacenamiento | ventana firmada, sesión, permiso y pausa W2 antes de renovar | Prueba de política; gates W2 abiertos |
| SPEC-06 | no se modifica regla ni rama; solo fix válido pasa a evidencia | Fixtures previos vigentes; físico pendiente |

## W4-R1 — trazabilidad de laboratorio

| Requisito | Implementación | Evidencia / límite |
|---|---|---|
| Trayectoria >50 m y primera referencia | `TrackingController`, `MovementFilter`, build Corporate debug | Fixture Corporate/Personal JVM; liberación bloqueada |
| Evidencia durable y ACK | `CompactEvidence`, diario AES-GCM, `BatchSync` tag 2 | Reapertura, compactación y ACK JVM; migración de APK física pendiente |
| Autorización/tenant | PoP v4, ancla Corporate MDM, trigger de tenant | Integración Corporate firmada tag 2 PASS; ruta PoP v4 y rechazo no Corporate en GPS mixto |
| SPEC-06 600 s y cruces <50 m | `gps_visit_observation`, evaluador sin regla nueva | Fixtures puros 60/100 m; SPEC-06 R2 27/27 legacy y 27/27 compacto en PostGIS |
| Ahorro | Diario compacto, tabla sin GiST, wire v4 | Medición sintética; número de registros/escrituras no baja |
| Alive | Diagnóstico tipado con pendiente comercial | Contrato unitario PASS; consolidación HTTP pendiente |
| Capacidad | Scheduler 600 s sintético | 25/50/100 PASS scheduler; ingesta/carga extremo a extremo pendiente |

## Adenda W3 — evidencia y límites

| Requisito | Evidencia actual | Gate abierto |
|---|---|---|
| GPS-002/003 | Captura nominal 60 s; Haversine y referencia durable en `MovementFilterTests` | Descarte real >50 m y política firmada configurable |
| GPS-004/012 | Calificación <100 m; recovery usa última observación válida con umbrales v16, nunca posición persistida | GPS ausente vs inmóvil, ruido y calibración física |
| GPS-005/015 | Cada fix original continúa en `LOCATION` y SPEC-06 intacto | Contrato compacto y equivalencia 600 s/cruces <50 m |
| GPS-006/014/018 | Referencia en frame AES-GCM, ACK no la borra, reapertura JVM | Corte de energía, reboot Android, in-place y pendientes legacy físicos |
| GPS-020 | Proyección sombra documentada | Reducción real de bytes, escritura, CPU, RSS y tráfico |

W3 autorizado en laboratorio el 7 diciembre 2026; las referencias históricas a falta de autorización en W0–W2 no aplican a esta wave. W2 permanece `PARTIAL_LAB`; W4 no autorizado.

## Adenda W2-R2

| Bloque | Invariante aprobado | Evidencia de salida |
|---|---|---|
| A/B/H | Suspender captura al primer límite seguro, conservar pendientes, incidente crítico durable y único, reanudar solo con capacidad/autorización | Límite de registros/bytes/reserva, reinicio, ACK parcial/perdido, histéresis, alerta OPEN/RECOVERING/RESOLVED |
| C/D | Última política Corporate auténtica, secuencia anti-rollback y recuperación ante principal/diario dañados, sin reactivar revocados | v1→v2, respaldo antiguo, revocación, reloj, tenant/dispositivo cruzados, interrupciones |
| E/F | ACK idempotente de revocación aplicada; cuarentena y conciliación restringida de evidencia ambigua | ACK perdido/duplicado/desordenado, RBAC, tenant, tiempos originales, rechazo sin borrado |
| G/I | Reducir heap 25 % sin aumentar cuota/heap ni perder registros | Tres repeticiones 54 000/256 MiB y 100 000/512 MiB, matriz mixta, CPU/RSS/IO/espacio temporal, digests |
| J/K | Corporate/Personal aislados y SPEC-05/06 sin inferencias comerciales por tiempo muerto | Suites Kotlin, API/PostGIS, Web, worker sintético, contratos y builds debug |

Las verificaciones físicas Moto G06, APK/ManageEngine in-place y CI remoto se registran aparte. Ninguna evidencia sintética habilita W3 o release.

Resultado observado: A pausa/ACK/histéresis JVM parcial, B snapshot/finding sin alerta remota de primera clase, C piso no revocatorio parcial, D/E/F pendientes de cierre, G/I **FAIL de margen de heap**, J/K regresión local parcial. Los conteos, digests y límites se detallan en [w2-r2-final-report.md](w2-r2-final-report.md), [w2-r2-capacity-benchmark.md](w2-r2-capacity-benchmark.md) y [w2-r2-regression-report.md](w2-r2-regression-report.md).


## Adenda W2-R1

| ID | Decisión aprobada | Evidencia exigida |
|---|---|---|
| W2-R1-A/B | Corporate MDM previamente autorizado persiste sin expiración offline; autoridad firmada, principal/respaldo cifrado, piso anti-rollback y revocación durable | 12/48 h, 7/30/>30 días simulados; reinicio, actualización cortada, corrupción, otro tenant/dispositivo, replay y revocación |
| W2-R1-C/D | Token/red/HTTP genérico independientes de captura; ingesta histórica bajo política conocida, sin aceptación indiscriminada después de revocación | Reconexión 48 h/7/30 días, identidad/tenant/firma, tiempos de emisión/recepción/aplicación, ACK/idempotencia y cuarentena |
| W2-R1-E | Personal mantiene 12 h y jornada; flavor local no confiere Corporate | Suites Personal, Corporate y contrato API |
| W2-R1-F | 128 MiB/100 000, reserva 64 MiB; eliminar OOM 86 400 a 512 MiB sin ampliar cuota | Mezcla 100/1 000/10 000/43 200/54 000/86 400/100 000; heap, CPU, IO, p50/p95/p99, recuperación |
| W2-R1-G–J | Pendientes previos íntegros, ManageEngine solo verificación no destructiva, SPEC-06 original y CI | Conteo/digest antes/después, certificado/APK instalada pendiente, suites SPEC-05/06/GPS v16/W1/W2 |

Los resultados y puertas abiertas de esta adenda se registran en [w2-r1-final-report.md](w2-r1-final-report.md). Las puertas físicas, operativas y de W3 no se infieren de pruebas sintéticas.

La evidencia de W0 es diseño o auditoría. W1 integró GPS v16 sobre SPEC-06 y cerró `PASS_LAB`. W2 se autorizó para almacenamiento/migración; la implementación y sus límites se documentan en [w2-storage-architecture.md](w2-storage-architecture.md). W3–W8 no están autorizadas en esta rama.

| ID | Requisito / componente actual | Diseño / wave | Verificación futura |
|---|---|---|---|
| GPS-001 | `TrackingController`, `AgentRuntime`, `PendingUploadJobService`: captura y envío comparten estado | separar ejecutores/locks W1 | red ausente no detiene callback/persistencia |
| GPS-002 | `TrackingController.onLocationDecision` solicita por política, rechaza antiguos | solicitud 60 s, observaciones separadas W1 | medir solicitud/callback/fix/cola en 48 h |
| GPS-003 | cada fix aceptado crea LOCATION; sin referencia movimiento | >50 m desde referencia persistida después de W2, sujeto a aprobación | 20/40/55 m y reboot |
| GPS-004 | tiempo, coordenada y precisión rudimentaria actual | calidad/histéresis calibrada después de W2 | ruido, precisión, velocidad/saltos Moto G06 |
| GPS-005 | SPEC-06 usa `position_event` original | conservar fixes; clasificación aditiva después de W2 | geozona cruzada <50 m y 600 s |
| GPS-006 | `AgentStore` v1 cifrado, 10k/32 MiB | diario AES-GCM v2, 100k/128 MiB, migración W2 | 54 000 sintéticos, corte escritura y ACK PASS_LAB; Moto G06 pendiente |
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
| GPS-018 | esquema local 1; versión fuente Corporate 1.0.7.7 | migración local W2; versionCode/firma in-place después de verificar instalado | pendientes v1.0.7.8 conciliados antes de release |
| GPS-019 | `Diagnostics` + `DiagnosticOutbox` | eventos/contadores acotados W4/W5 | huecos 7–10 min rastreables |
| GPS-020 | W6-R2 pool/ACK/500 abiertos | medición comparada W6 | batería, API, SQL/WAL, HTTP |

En W1 (`SPEC07_W1_PASS_LAB`): GPS-001/002/007/012/014/018 se cotejaron mediante Android/JVM, GPS API y rollback de esquema; GPS-005/015/020 mediante PostGIS, Web, Chromium y cinco fases de 25 dispositivos; GPS-006/016/017 mediante almacenamiento cifrado, flavors y MDM sintéticos. W2 profundiza GPS-006/014/018 con diario cifrado, migración y ACK. Esta evidencia sigue siendo de laboratorio, sin instalación in-place real. Véanse [decisions.md](decisions.md), [test-plan.md](test-plan.md) y [tasks.md](tasks.md).

## Evidencia W3-R1 + W4

| Requisito | Implementación/evidencia | Estado |
|---|---|---|
| Geozona nueva >=60 m, historial preservado | `client-catalog.ts`, `ClientCatalog.tsx`, integración PostGIS sintética 81 checks, `scripts/spec07-w3r1-geofence-audit.sql` | PASS_LAB |
| Evidencia comercial y filtro real >50 m | clasificación sombra W3; v4 Android Corporate y backend comparten campos de wire, sin formato local comercial/ACK de tipo/equivalencia | OPEN |
| Cadencia 600 s | política MDM nueva, editor y fallback Android; firmas previas conservadas | PARTIAL_LAB |
| Alive | snapshot de diagnóstico opcional tipado, sin `position_event` | PARTIAL_LAB |
| Jitter | SHA-256 60 s, benchmark 10.000 instalaciones; backoff y `Retry-After` | PARTIAL_LAB |
| Wi-Fi sin VALIDATED | prueba de endpoint autenticado acotada en foreground | PENDING_DEVICE |
| SPEC-05/06, Personal y W2 | suites locales; gates W2 y equivalencia comercial siguen abiertos | PARTIAL_LAB |
