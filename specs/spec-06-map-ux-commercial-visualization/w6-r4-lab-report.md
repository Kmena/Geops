# SPEC-06 W6-R4 · Rendimiento de backend y preparación visual

**Estado final `SPEC06_W6_R4_PARTIAL`.** Se verificaron persistencia y recuperación GPS, con menor trabajo SQL por lote. Los HTTP 500 y 503 y el ACK nominal impiden promover W7-A. W7-B también incumple el drenaje comercial sincronizado y conserva la calibración física pendiente.

Rama `codex/spec06-map-ux-commercial-visualization`. Base `4a0650e13bab5c07a8f20204f28e4d2b4d1e19e4`, verificada limpia. La imagen de API de laboratorio se construyó desde `d89896af25a0`. Los commits posteriores incorporan arneses y evidencias. [Auditoría de HTTP 500, HTTP 503 y admisión](w6-r4-http-audit.md).

## Cambios de rendimiento

| Cambio | Causa y medición | Compatibilidad y riesgo |
| --- | --- | --- |
| Historial de posiciones del lote mixto en una consulta | Cada posición volvía a consultar su huella de deduplicación y la última transición efectiva. Se agrupan ambas lecturas por lote con el dispositivo y la sesión bloqueados. La medición del lote v3 de cinco posiciones pasó de 70 operaciones en R3 inicial a 44 en R3 optimizado y a 35 en R4. Equivale a 14,0, 8,8 y 7,0 operaciones por posición. | Se sigue validando el reloj, política, sesión, transición y huella de cada evento. Los lotes que cambian el estado de sesión conservan su evaluación secuencial. Recibo y posiciones usan la misma transacción. La consulta agrupada requiere IDs únicos, validados por el contrato. |
| Autenticación de mapa y administración | La validación de cada cookie hasta la renovación de la sesión hacía dos adquisiciones y dos consultas. PostgreSQL comprueba la sesión activa, la huella CSRF, la expiración y el estado del usuario en la misma sentencia que renueva la sesión. | No hay caché de permisos, sesión ni datos comerciales. Se conserva el vencimiento absoluto. La actualización monotónica evita que una solicitud concurrente reduzca el vencimiento que otra acaba de renovar. La contención por WAL continúa cuando varios accesos necesitan confirmar escrituras. |
| Expiración y cancelación de consultas | Una expiración en el driver podía completar la respuesta mientras PostgreSQL seguía trabajando. El API aplica `statement_timeout` de 2 s y mantiene un timeout de respaldo de lectura del driver a 5 s. La adquisición sigue en 2 s. | Se conserva el máximo de cinco conexiones compartidas y las dos conexiones separadas del worker. El mapa reintenta una vez las expiraciones de adquisición y distingue la cancelación de una consulta. Las pruebas con agotamiento real y `57014` verifican respuesta temporal y recuperación del mapa. Se preserva la excepción original si también falla el rollback de GPS y se retira la conexión dañada. |
| Reversión de admisión FIFO | El límite experimental de cuatro permisos ocupaba un permiso desde la verificación PoP hasta el commit. En R3 el ACK p95 activo pasó de 4,49 a 12,68 s. Se retiró la admisión de proceso y se conservó la cuota existente por dispositivo. | Se preservan firma PoP, nonce, reglas de cuota, transacciones, entregas y cuerpos ACK v1/v2/v3. El experimento 3+2 con el mismo presupuesto de conexiones empeoró la entrega completa y siguió devolviendo 503. La configuración candidata conserva el pool compartido. |

El muestreo del contenedor nominal verificó 1 CPU, 1 GiB, `fsync=on`, `synchronous_commit=on` y `fdatasync`. El ACK se construye después del commit. Se conservan el esquema, los contratos y las reglas de 600 s de evidencia válida dentro de jornada autorizada, así como la evaluación independiente de visitas adicionales.

## Conciliación de 375 posiciones

Un cliente sintético firmado envió 75 lotes v3 de cinco posiciones. Un gateway local recibió dos lotes que PostGIS confirmó y cerró el socket antes de devolver la respuesta al cliente; dos lotes más recibieron un 503 del gateway antes de llegar a la API. El cliente registró 355 ACK. La primera conciliación encontró 365 posiciones persistidas, diez sin ACK observado, y diez todavía ausentes.

Al reenviar los cuatro mismos lotes se confirmaron **375/375** posiciones. Diez obtuvieron el recibo durable original y diez su primer recibo. Se cotejaron IDs, dispositivo, tiempos originales, marca de reloj y contenido del ACK. La prueba obtuvo cero duplicados persistidos y tardó 4,14 s en recuperar los 20 registros pendientes en las condiciones de este ensayo. El alcance probado es el protocolo backend. [Evidencia de conciliación](../../output/spec06-w6-r4/candidate-qualification.json).

## Referencias de capacidad

W6-R1 usó una batería acelerada y una prueba de 120 min con diez dispositivos y dos supervisores. Su mediana de p95 por ciclo fue de 3,68 s y el máximo de 9,64 s. W6-R2 usó la cadencia de referencia de 60/300 s. A 25 dispositivos distribuidos midió 1,72 s apagado y 0,53 s activo. En sincronizado registró 3,91 s y 3,79 s. W6-R3 repitió 25 sincronizados con p95 de 4,58 s apagado y 4,49 s activo en el baseline. Con admisión registró 6,42 s y 12,68 s, con entrega parcial. W6-R4 conserva 60/300 s como carga de referencia del repositorio. Son parámetros sintéticos y no una inspección de la política instalada en teléfonos operativos. La ronda corta de R4 concentra una ráfaga de 125 posiciones por modo de worker; se usa para aislar síntomas, no para validar capacidad de 25. [W6-R1](w6-r1-lab-report.md) · [W6-R2](w6-r2-lab-report.md) · [W6-R3](w6-r3-lab-report.md).

## Matriz nominal de 25 dispositivos

Cada fase ofreció 75 lotes firmados y 375 posiciones, con cinco posiciones por lote típico. La captura se simuló cada 60 s y la sincronización cada 300 s, con 650 sedes y tres supervisores concurrentes con sesiones independientes. Cada fase nominal de 15 min incluyó posiciones tardías y reenvíos. Las cuatro fases se ejecutaron sucesivamente. Los 500 del arnés GPS y los fallos del mapa se conservan en el denominador y en los percentiles de intentos. Se informa también el p95 hasta completar la entrega, con los reenvíos y recuperación. El p99 de ACK individual queda sin estimación en las fases de 75 lotes. [Fases y trazas](../../output/spec06-w6-r4/candidate-nominal.json) · [Continuidad de Windows](../../output/spec06-w6-r4/candidate-nominal-windows.json).

| Modo | Worker | ACK p50 / p95 (s) | Intentos p95, con fallos (s) | Entrega p95 (s) | Posiciones conciliadas | GPS 500 / timeout | Mapa 503 / total |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Distribuido | Apagado | 2,25 / 5,73 | 5,51 | 6,32 | 375/375 | 5 / 0 | 8/141 |
| Distribuido | Activo | 1,72 / 4,77 | 4,77 | 5,38 | 375/375 | 1 / 0 | 2/141 |
| Sincronizado | Apagado | 3,40 / 9,62 | 9,62 | 301,31 | 375/375 | 223 / 3 | 61/141 |
| Sincronizado | Activo | 4,54 / 8,32 | 7,60 | 25,89 | 375/375 | 104 / 0 | 5/140 |

La matriz conciliada contiene **1.500 posiciones** distintas. En la fase sincronizada con worker apagado, 345 obtuvieron ACK en la ventana. El cotejo previo a la recuperación encontró 20 durables sin ACK y diez ausentes. Al reenviar con los mismos IDs y horas, se confirmaron las 30 restantes, con 1,58 s de ejecución de la secuencia de recuperación una vez cerrada la ventana. El p95 de oferta a entrega de 301,31 s incluye la espera real hasta esa recuperación. El objetivo de 2 s incumplió en las cuatro fases.

| Modo | Worker | Pool GPS p95 (s) | SQL GPS p95 (s) | Commit GPS p95 (s) | Posiciones/s en ventana | Intentos GPS/s | Conexiones observadas máx. |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Distribuido | Apagado | 2,01 | 4,25 | 0,98 | 0,42 | 0,09 | 6 |
| Distribuido | Activo | 1,63 | 3,91 | 0,73 | 0,42 | 0,09 | 7 |
| Sincronizado | Apagado | 5,89 | 3,87 | 0,55 | 0,38 | 0,34 | 5 |
| Sincronizado | Activo | 4,81 | 3,15 | 0,65 | 0,42 | 0,20 | 6 |

Las conexiones observadas incluyen el observador y el worker cuando corresponde. La espera GPS refleja las adquisiciones acumuladas de PoP, cuota y transacción, además de la carga principal. Las trazas contienen CPU y memoria de API, worker y PostGIS, bytes, contadores PostgreSQL, esperas de lock, recursos y latencias cartográficas. El pool y la política fija de timeouts se mantuvieron. Las muestras de la matriz incluyen `WalSync` y `WALWrite`. La instrumentación de tiempos acumulados de I/O del servidor se habilitó para las fases posteriores. La comparación con R3 es de metodología y resultados de laboratorio con I/O variable, sin proyección de costo de AWS.

Las cuatro rutas cartográficas instrumentadas de la matriz sumaron cero HTTP 500 y 76 HTTP 503 en 563 consultas. En sincronizado apagado, 61 de 141 respuestas fueron 503. Se clasificaron en 38 expiraciones de espera en pool, nueve expiraciones al establecer la conexión, ocho de lectura del driver y seis cancelaciones PostgreSQL. La disponibilidad sigue debajo del criterio. Las rutas administrativas adicionales de Chromium sí registraron HTTP 500. El p95 del recorrido sintético osciló entre 5,19 y 9,59 s, y el de visitas adicionales entre 3,85 y 7,52 s.

El worker tuvo 25 evaluaciones completadas con los 600 s acreditados en distribuido y vació la cola posterior en 55,21 s. En sincronizado, escaneó todas las posiciones y conservó cinco trabajos pendientes tras la ventana de drenaje de 240,91 s, con 20 trabajos finalizados y 16 expiraciones transitorias del worker. No se detectó desaparición de trabajos en esa cohorte. El vaciado nominal sostenido sigue sin demostrarse bajo ráfagas. El p95 activo observado fue 16,8 % menor en distribuido y 13,5 % menor en sincronizado frente a sus fases apagadas. La contención de I/O y la secuencia del host impiden tomar esas diferencias como un efecto causal o como certificación del worker.

## Ensayo continuo de 120 minutos

Se observó una ventana con 25 dispositivos distribuidos, tres supervisores y worker de laboratorio activo. El registro verificó 7.200 s de carga y 7.258,44 s con drenaje, un mayor intervalo de muestreo de 38,16 s, cero suspensiones del host y devolución de su solicitud temporal de energía. PostGIS confirmó **3.000/3.000** posiciones sin duplicación indebida ni cambios de timestamp. Los 25 trabajos terminaron y los pendientes GPS y comerciales llegaron a cero. El drenaje tomó 55,81 s.

| Métrica | Resultado |
| --- | --- |
| ACK p50 / p95 / p99 | 0,60 / 3,85 / 7,33 s |
| Primer intento p50 / p95 / p99 | 0,60 / 4,01 / 10,68 s |
| Todos los intentos GPS p95 / fallidos p95 | 4,36 / 19,04 s |
| Oferta a entrega p95 / máximo | 6,20 / 84,46 s |
| Tráfico | 0,42 posiciones/s, 0,083 lotes nuevos/s y 0,090 intentos GPS/s |
| GPS y mapa | 45 GPS HTTP 500 y 56 HTTP 503 en 1.086 lecturas de mapa. Cero HTTP 500 en las cuatro rutas del generador cartográfico. |
| Mapa HTTP 503 por causa | 30 por espera de pool, seis por establecimiento de conexión, cuatro por lectura del driver y 16 por cancelación PostgreSQL |
| Pool, SQL y commit GPS p95 | 2,00 / 3,79 / 0,59 s |
| Conexiones y espera | Seis conexiones observadas como máximo. Cinco activas, consulta activa más antigua de 19,70 s, transacción de 22,90 s y bloqueo de 1,20 s en muestras separadas. |
| CPU y memoria | API y worker en promedio 1,46 % y 0,20 % de un núcleo. PostgreSQL promedió 2,64 % en las muestras dentro del presupuesto. Se preservaron ocho valores de Docker superiores al 100 % del núcleo asignado. RSS máxima API/worker de 118,7/74,0 MiB y memoria PostGIS de 159,3 MiB. |
| PostgreSQL I/O y WAL | 56.587.048 bytes de WAL, 29,59 s de escritura WAL, 1.026,60 s acumulados de sincronización WAL en 6.964 operaciones, 59,48 s de escritura de relaciones, 98,22 s de su sincronización y 12.009.472 bytes de crecimiento de base. |

Se verificaron duración, persistencia y drenaje. Los errores GPS y cartográficos y el ACK p95 impiden aprobar el criterio integral de estabilidad. [Ensayo continuo y muestras](../../output/spec06-w6-r4/candidate-soak.json) · [Continuidad de Windows](../../output/spec06-w6-r4/candidate-soak-windows.json).

## Recuperación de reconexiones

La matriz con worker apagado priorizó W7-A. Incluyó 12 escenarios de 5, 10 y 25 dispositivos reconectados, tres supervisores y 650 sedes. Las filas muestran el tiempo hasta la última entrega del grupo reconectado, incluido el replay intencional, y las posiciones acumuladas recuperadas. Los controles nominales adicionales quedan registrados por separado.

| Tiempo desconectado | 5 dispositivos | 10 dispositivos | 25 dispositivos |
| --- | ---: | ---: | ---: |
| 5 min | 25 posiciones en 55,40 s | 50 en 57,85 s | 125 en 21,44 s |
| 15 min | 75 en 13,51 s | 150 en 24,82 s | 375 en 30,39 s |
| 30 min | 150 en 22,34 s | 300 en 15,43 s | 750 en 52,26 s |
| 60 min | 300 en 45,89 s | 600 en 37,13 s | 1.500 en 107,67 s |

Se conciliaron **5.160/5.160** posiciones, incluidas 4.400 de backlog y 760 de control. En el caso de 25 dispositivos con 60 min acumulados se recuperaron las 60 posiciones aún ausentes en una secuencia posterior de 5,21 s. Se verificaron IDs, fechas originales, recibos y ausencia de duplicación indebida. Se registraron 597 intentos GPS HTTP 500 y 27 HTTP 503 del mapa en 177 lecturas. El p95 de ACK de los lotes de reconexión de 25 dispositivos fue de 9,13 a 16,72 s según la ventana. Los grupos de 5 y 10 se informan por tiempos de confirmación y recuperación porque tienen menos de 20 muestras por celda. [Matriz y reconciliación](../../output/spec06-w6-r4/candidate-reconnection.json) · [Continuidad de Windows](../../output/spec06-w6-r4/candidate-reconnection-windows.json).

## Crecimiento y estrés informativo

Se habilitó la prueba ampliada después de conciliar las cuatro fases nominales. Las dos fases duraron diez minutos y usaron transmisiones sincronizadas, cinco supervisores y el worker apagado. El catálogo tuvo 2.000 sedes con 50 dispositivos y 5.000 con 100.

| Dispositivos | Posiciones conciliadas | ACK p50 / p95 / p99 (s) | Oferta a entrega p95 (s) | GPS HTTP 500 | Mapa HTTP 503 / total |
| --- | ---: | ---: | ---: | ---: | ---: |
| 50 | 500/500 | 4,09 / 9,18 / 9,69 | 29,02 | 133 | 8/167 |
| 100 | 1.000/1.000 | 6,42 / 9,23 / 9,44 | 53,92 | 369 | 17/181 |

W6-R2 probó ambas escalas sincronizadas con el worker activo. En esa revisión, el p95 fue de 4,67 s con 50 dispositivos y 10,02 s con 100, con confirmación de 536/1.000 en el estrés sincronizado. Esta ejecución verifica entrega íntegra y mantiene las diferencias de worker, sesiones, I/O y recuperación en la interpretación. Los resultados de 100 son informativos. El criterio de W7-A depende de 25, y la fase de 250 quedó fuera de alcance. [Gate de integridad](../../output/spec06-w6-r4/growth-gate.json) · [Fases de 50 y 100](../../output/spec06-w6-r4/candidate-growth.json) · [Continuidad de Windows](../../output/spec06-w6-r4/candidate-growth-windows.json).

## Rollback de imagen y recuperación

El ciclo anterior → candidata → anterior → candidata pasó en el contenedor desechable. Las imágenes de `dab87556504a` y `d89896af25a0` registraron el mismo contrato compilado y las mismas 44 migraciones con sus sumas de verificación. La candidata aplicó cero migraciones. El respaldo lógico incluyó 826 entradas. Se confirmaron 11 posiciones v1 de laboratorio, dos reenvíos y un trabajo comercial procesado. La imagen anterior pudo volver a leer GPS, catálogo y evaluación, y se conservaron las huellas al restaurar la candidata. El RTO medido fue **15,09 s** y el RPO fue **cero posiciones** de ese ensayo. La evidencia previa de recuperación supervisada 0044, respaldo y restauración y resiliencia del worker se conserva en su revisión original. [Rollback R4](../../output/spec06-w6-r4/image/rollback.json) · [Recuperación 0044](../../output/spec06-w6/recovery-44.json) · [Backup y restauración](../../output/spec06-w6/backup-restore.json) · [Resiliencia del worker](../../output/spec06-w6/worker-resilience.json).

## Regresiones

Pasaron lint, typecheck, los tests de API, Web y contratos, la comprobación OpenAPI, el escaneo y el build. Lint conservó 38 advertencias y el build de Web el aviso de tamaño de bundle. En PostGIS pasaron 13 suites. Entre ellas se verificaron 83 casos del catálogo, 27 de visitas adicionales, 18 del worker, 72 del GPS mixto, 72 de operaciones GPS y 26 de diagnóstico SPEC-05. El catálogo incluyó agotamiento real de conexiones, cancelación real de una sentencia PostgreSQL y recuperación en la petición siguiente. Las pruebas SPEC-03 de catálogo de rutas, programación, evaluación histórica, vínculo y cumplimiento pasaron en una base propia. Las pruebas de enrolamiento y diagnóstico que esperan aplicar migraciones se repitieron cada una en una base vacía. La primera ejecución mezcló fixtures de distintas suites. Se conserva ese resultado y se usa la repetición aislada como evidencia final. [CI local](../../output/spec06-w6-r4/quality.json) · [Regresiones en PostGIS](../../output/spec06-w6-r4/postgis-regressions.json) · [Primer intento](../../output/spec06-w6-r4/postgis-fixture-first.json).

## Disponibilidad visual y prueba de autenticación

En la configuración candidata, el ensayo Chromium de una ráfaga encontró un 500 al leer el mapa de revisión KMZ durante envíos GPS. En otro intento se ubicaron cuatro 500 en la renovación de la sesión administrativa y un 503 en recorrido. Las trazas correlacionadas preservan las rutas y causas. En ejecuciones de la candidata con 25 dispositivos, la primera carga Chromium confirmó 95 de 125 posiciones y dos repeticiones confirmaron 125 de 125. La diferencia corresponde a las ventanas del cliente de laboratorio. [Error KMZ durante carga](../../output/playwright/spec06-w6-r4/third-results.json) · [Trazas administrativas](../../output/playwright/spec06-w6-r4/api-errors.json) · [Primera conciliación visual](../../output/playwright/spec06-w6-r4/first-load.json) · [Segunda](../../output/playwright/spec06-w6-r4/second-load.json) · [Tercera](../../output/playwright/spec06-w6-r4/third-load.json).

Un experimento en el servidor de pruebas reutilizó la consulta de autenticación exclusivamente mientras hubiera otra solicitud de la misma sesión en curso. Expiró cada entrada al terminar la operación. Chromium pasó 22 comprobaciones de KMZ, visitas adicionales y contexto de vendedor. La ventana visual se solapó con la ráfaga de 25 dispositivos. Las 125 posiciones se confirmaron, con 14 intentos GPS HTTP 500. Se mantuvo como experimento del arnés. El ensayo breve no demuestra una mejora repetible en nominal ni la aportación de compartir autenticación frente a diferencias de I/O. [Chromium experimental](../../output/playwright/spec06-w6-r4/coalesced-auth/results.json) · [Carga coincidente](../../output/playwright/spec06-w6-r4/coalesced-auth/load.json) · [Vista experimental de visita adicional](../../output/playwright/spec06-w6-r4/coalesced-auth/01-candidatos-y-visita-adicional.png).

Sin la ráfaga en su propia base, la candidata pasó 15 comprobaciones comerciales y 12 de recorrido extenso, paginación original y vista móvil. El mapa mostró pines multisedes, agrupamiento, geozonas, ruta planificada y estados de visitas. También completó las 22 comprobaciones de KMZ, fecha, dispositivo y reasignación de vendedor. Esta última repetición registró un 500 de capacidades GPS y un 503 del recorrido y se conserva como fallo de disponibilidad. Las suites visuales se aislaron porque el escenario de reasignación modifica las jornadas del fixture y los escenarios de lectura requieren su estado inicial. [Clientes, ruta y visitas](../../output/playwright/spec06-w6-r4/functional/commercial.json) · [Recorrido extenso](../../output/playwright/spec06-w6-r4/functional/long-track.json) · [KMZ y reasignación](../../output/playwright/spec06-w6-r4/functional/results.json) · [Ejemplo de visita adicional de diez minutos](../../output/playwright/spec06-w6-r4/functional/15-sin-ruta-visita-adicional-verificada-api.png).

## Preparación independiente para W7

**W7-A queda bloqueada por sus propios resultados con el worker apagado.** En distribuido, ACK p95 de 5,73 s y ocho 503 de mapa. En sincronizado, ACK p95 de 9,62 s, entrega p95 de 301,31 s y 61 de 141 lecturas del mapa con 503. La compatibilidad de contratos, la conciliación GPS y el rollback pasaron. Chromium aún registra errores administrativos y cartográficos.

**W7-B queda bloqueada.** El ACK p95 activo incumplió en ambos modos. El perfil sincronizado dejó cinco trabajos en cola tras la ventana de drenaje. La calibración física sigue en `PENDING_FIELD` y es obligatoria antes de habilitar automatización comercial operativa. El worker completó las 25 evaluaciones del ensayo distribuido y las 25 del ensayo continuo. La recuperación supervisada y la integridad de las migraciones tienen evidencia de laboratorio.

La validación usó instancias desechables, datos sintéticos e imágenes locales. Las decisiones corresponden a SPEC-06. W7 requiere autorización explícita.

## Estados individuales

```ini
MAP_HTTP_500_RESOLUTION=FAIL
MAP_HTTP_503_RESOLUTION=FAIL
ADMISSION_CONTROL_VALIDATION=PASS_LAB
POSTGRES_POOL_OPTIMIZATION=PARTIAL
GPS_SQL_OPTIMIZATION=PASS_LAB
GPS_ACK_NOMINAL=FAIL
GPS_ACK_WITH_WORKER=FAIL
RECOVERY_375_POSITIONS=PASS_LAB
GPS_DATA_INTEGRITY=PASS_LAB
NOMINAL_25_DEVICES=FAIL
RECONNECTION_BURST_RECOVERY=PASS_LAB
COMMERCIAL_JOB_INTEGRITY=PARTIAL
MAP_AVAILABILITY_UNDER_LOAD=FAIL
SOAK_VALIDATION=FAIL
ROLLBACK_VALIDATION=PASS_LAB
REGRESSION_VALIDATION=PARTIAL
VISUAL_RELEASE_READINESS=BLOCKED
COMMERCIAL_RELEASE_READINESS=BLOCKED
COMMERCIAL_FIELD_CALIBRATION=PENDING_FIELD
SPEC07_ISOLATION=PASS
OPERATIONAL_ISOLATION=PASS
APK_MODIFIED=NO
SPEC07_MODIFIED=NO
DEVICE_UPDATE_AUTHORIZED=NO
STAGING_DEPLOYMENT_AUTHORIZED=NO
PRODUCTION_DEPLOYMENT_AUTHORIZED=NO
OPERATIONAL_WORKER_ENABLED=NO
```

`GPS_DATA_INTEGRITY` corresponde a las matrices conciliadas y su recuperación. La primera prueba visual de ráfaga terminó con 30 posiciones pendientes de esa ventana. `SOAK_VALIDATION` refleja el criterio integral, aunque el registro completo de 120 min, la conciliación y el drenaje están verificados. `REGRESSION_VALIDATION` refleja los fallos HTTP de Chromium junto con las suites funcionales y automatizadas aprobadas.

## Commits de implementación y evidencia

| Área | Commits |
| --- | --- |
| Auditoría inicial | `9be8e3a` |
| Autenticación administrativa y cancelación cartográfica | `28498d8` |
| Retiro de la admisión experimental | `2782fca` |
| SQL GPS y configuración PostgreSQL de la API | `d89896a` |
| Reenvío reproducible, arnés nominal y comparación de pools | `0b4bdd2`, `e4f7a94`, `9ca66b8` |
| Rollback y trazabilidad visual y de regresiones | `6d4fa7d`, `6a31614` |
| Matriz nominal, 120 minutos y reconexiones | `471408e`, `4540493`, `074a36f` |
