# SPEC-06 W6-R3 · Rendimiento GPS y mapa

**Estado W6-R3 `PARTIAL`.** Se redujo el trabajo SQL del lote mixto y se conciliaron los ACK observados en el caso activo más reciente. La candidata incumplió el p95 nominal, la entrega completa y la disponibilidad del mapa bajo carga. W7-A y W7-B quedan bloqueadas.

Rama de laboratorio `codex/spec06-map-ux-commercial-visualization`. Base de aplicación `18ebe13bda2c0af489cf0f76e0ea0a6cc16c60d2`. La arquitectura de GPS v1.0.8 se toma de SPEC-07 W0 `1feb14b96d2475fd31280b47cd0cbe957c784943`. [Auditoría](w6-r3-audit.md) · [Integración y actualización segura](w6-r3-spec07-integration.md).

## Optimización PostgreSQL

En el protocolo mixto v2/v3, los lotes de solo posiciones reutilizan la sesión que ya bloquearon. Si llegan eventos de sesión junto a las posiciones, la validación sigue consultando el estado después de procesarlos. Cada observación v3 se contrasta con el reloj del arranque original. La primera consulta bloquea ese reloj y el lote lo reutiliza por ancla y boot durante la misma transacción. La ventana se sigue validando por evento y solo se materializa una fila de sesión programada cuando falta. Se consultan y limpian en conjunto las cuarentenas del mismo lote. El recibo y la persistencia siguen en una transacción durable con ACK posterior al commit. La evaluación comercial sigue en su propio ciclo. No se cambia el pool de cinco conexiones, sus timeouts de dos segundos, el presupuesto del worker ni el tamaño de PostGIS de 1 CPU y 1 GiB.

## HTTP 500 del mapa

La reproducción nominal en PostGIS incorpora clasificación sanitizada de excepciones por ruta. Venció la espera de conexión en **22 consultas**. Hubo 17 fallos del recorrido y cinco del catálogo, repartidos entre las fases con worker activo y apagado. Las lecturas del mapa afectadas reintentan una vez ante ese error concreto de adquisición, con dispersión de 100 a 200 ms. Si no consiguen una conexión, devuelven HTTP 503 con `Retry-After`. Se contabiliza cualquier respuesta no exitosa en la comparación. La recuperación solo cubre lecturas y los errores de permisos, validación, consulta y escritura conservan su tratamiento. En última ubicación, recorrido y posiciones originales, la comprobación de visibilidad usa las mismas tres fuentes de autorización y puede terminar con la primera coincidencia. [Trazas y diagnóstico del baseline](../../output/spec06-w6-r3/baseline.json).

## Comparación reproducible

Cada fase sincronizada nominal ofrece 375 posiciones en 75 lotes, con 25 dispositivos, tres supervisores sintéticos y un catálogo de 650 sedes. La captura sintética representa 60 s entre posiciones y el arnés ofrece los lotes a la frecuencia real de 300 s del protocolo anterior. La latencia de ACK se mide sobre el intento HTTP exitoso. La de oferta a entrega incluye la espera del generador y los reintentos. El p99 requiere 100 o más observaciones por fase. Las muestras conservan CPU, RSS, conexiones, espera del pool, SQL, commit, cola comercial, bytes de cuerpo, I/O reportado por Docker y crecimiento de la base. Los bytes excluyen TCP, TLS y cabeceras. El arnés conserva su evidencia W6-R2 por separado.

```powershell
pwsh -NoProfile -File scripts/run-spec06-w6-r1-soak.ps1 -CapacityPlan recheck -CapacityCases 'nominal-25-synchronized-off,nominal-25-synchronized-on' -CapacityRevision baseline
pwsh -NoProfile -File scripts/run-spec06-w6-r1-soak.ps1 -CapacityPlan recheck -CapacityCases 'nominal-25-synchronized-off,nominal-25-synchronized-on' -CapacityRevision candidate
```

El primer comando debe apuntar al código de aplicación de la base. El segundo utiliza los cambios W6-R3. Ambos requieren el arnés instrumentado. Las pruebas ejecutan PostgreSQL y PostGIS desechables en loopback, además del API y el worker en procesos separados. Los clientes móviles se simulan a nivel de protocolo.

La primera candidata redujo el lote habitual de cinco posiciones de **70 a 44 operaciones SQL** (−37,1 %). En el caso sincronizado con worker activo, el ACK p95 aun así subió de 4,49 a 10,94 s y el p95 de oferta a entrega subió de 7,87 a 52,86 s. Se conciliaron las 375 posiciones. El p95 de los tiempos acumulados de autenticación subió de 0,56 a 5,52 s. También aumentaron el commit y los reintentos. Hubo expiraciones de espera del pool y de lecturas, con respuestas no exitosas del mapa. Con el worker apagado, solo 44 de 375 posiciones obtuvieron ACK y las 44 se conciliaron. Hubo nueve ACK, muestra insuficiente para p95. El registro de recursos de esa fase tiene un hueco máximo de 189,50 s y una muestra CPU anómala de Docker. Se conserva esa ejecución como evidencia de fallo e integridad de lo aceptado. Su telemetría es insuficiente para comparar consumo de recursos. En la siguiente ejecución se verificó `NanoCpus=1000000000` y memoria de 1 GiB en el contenedor. [Primera candidata](../../output/spec06-w6-r3/candidate.json) · [Inspección del contenedor y muestra del host](../../output/spec06-w6-r3/host-observation.json).

La siguiente candidata aplica admisión FIFO al inicio de los lotes mixtos v2/v3. Cuatro solicitudes pueden ejecutar PoP, cuota y recepción, con una cola acotada de 64. Si se llena, la respuesta es 429 con `Retry-After` de 2 s. El mismo cliente mantiene el lote pendiente. La espera de admisión cuenta en el ACK de extremo a extremo. Los recorridos v1, el límite del pool, la persistencia durable y la evaluación comercial conservan su funcionamiento. Las lecturas del mapa siguen reintentando al expirar la adquisición. Un timeout de consulta se devuelve como 503 temporal para evitar ejecutar otra consulta mientras PostGIS está ocupado. Los resultados informan respuestas no exitosas junto a HTTP 500.

### Conciliación de la entrega parcial con admisión

La fase sincronizada con worker activo ofreció 375 posiciones y confirmó 355. La lectura posterior de la misma base desechable cruzó los 71 lotes confirmados con los recibos y las filas de posición. PostgreSQL conservó **365 IDs distintos**, todos con recibo durable. Las **355 posiciones con ACK estaban presentes**. Otras diez quedaron persistidas en dos lotes cuyo ACK no recibió el arnés, y diez de las ofrecidas quedaron sin persistir dentro de la ventana. Quedaron trabajos comerciales pendientes. Esta diferencia activó el corte de la validación de carga extendida y del ensayo continuo de 120 minutos. La comprobación se limitó a la cohorte sintética. [Conciliación de recibos](../../output/spec06-w6-r3/receipt-reconciliation.json).

La fase con worker apagado confirmó 264 posiciones y observó 277 filas. La comprobación agregada detectó la diferencia. La conciliación por ID y recibo corresponde al caso con worker activo. En ambos casos, la entrega completa nominal quedó sin demostrar. El arnés ahora separa lo ofrecido, lo confirmado, lo persistido sin ACK observado y lo que falta en la base. Vincula cada fila al ID, dispositivo, hora de captura y evidencia de reloj ofrecidos en la prueba. Una comprobación unitaria confirmó que distingue esos resultados y detecta un ID con ACK ausente, un timestamp cambiado y una fila repetida. [Fases con admisión](../../output/spec06-w6-r3/candidate-admission.json) · [Comprobación del arnés](../../output/spec06-w6-r3/reconciliation-unit.log).

## Capacidad nominal antes y después

| Ejecución sincronizada de 25 | Worker | ACK p50 / p95 (s) | Oferta a entrega p95 (s) | Pool p95 (s) | SQL p95 (s) | Commit p95 (s) | Posiciones con ACK / 375 | HTTP GPS | Mapa HTTP 500 / 503 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Baseline | Apagado | 2,55 / 4,58 | 7,18 | 3,78 | 1,11 | 0,11 | 375 | 91 | 10 / 0 |
| Baseline | Activo | 2,42 / 4,49 | 7,87 | 4,20 | 1,47 | 0,11 | 375 | 100 | 12 / 0 |
| Primera candidata | Apagado | 10,04 / — | — | 2,90 | 2,03 | 0,00 | 44 | 421 | 78 / 35 |
| Primera candidata | Activo | 6,21 / 10,94 | 52,86 | 5,46 | 4,26 | 0,85 | 375 | 209 | 16 / 11 |
| Candidata con admisión | Apagado | 2,03 / 6,42 | 102,45 | 2,01 | 3,10 | 0,17 | 264 | 318 | 14 / 65 |
| Candidata con admisión | Activo | 3,97 / 12,68 | 90,16 | 2,01 | 5,25 | 0,62 | 355 | 264 | 65 / 48 |

El arnés programó tres lotes por dispositivo en cada fase de 15 min. Los intentos HTTP incluyen los reenvíos. Con admisión, la espera del pool bajó **46,6 % con worker apagado** y **52,0 % con worker activo** frente al baseline. Los lotes típicos v3 conservaron 44 operaciones SQL. La espera hasta la entrega y los reintentos aumentaron. Hubo 12,72 intentos HTTP por dispositivo con el worker apagado y 10,56 con el activo, frente a 3,64 y 4,00 en el baseline. Pasar de ciclos de 300 a 600 s sigue siendo una reducción teórica del 50 % de oportunidades periódicas. Las pruebas ejecutaron el protocolo anterior con cadencia de 300 s. El p99 de ACK no se estima con 9 a 75 muestras por fase.

El resultado nominal queda por encima de 2 s en las dos variantes de la candidata con admisión. La diferencia observada entre worker activo y apagado fue +97,6 %. La contención de base y las anomalías de muestreo en fases separadas impiden atribuir esa diferencia al worker. Sin el worker también hubo demoras e integridad de entrega parcial. Ninguna de estas fases valida la promoción visual ni la comercial.

| Fase | CPU media API / worker (% de un núcleo) | RSS máxima API / worker (MiB) | Memoria PostGIS máxima (MiB) | Conexiones máx. | Bytes de cuerpos GPS enviados | Crecimiento de base (bytes) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Baseline · apagado | 1,71 / — | 161,8 / — | 130,9 | 5 | 215.488 | 630.784 |
| Baseline · activo | 1,89 / 0,15 | 154,9 / 62,0 | 140,6 | 6 | 236.800 | 1.441.792 |
| Admisión · apagado | 1,36 / — | 135,5 / — | 122,1 | 11 | 754.720 | 573.440 |
| Admisión · activo | 1,81 / 0,10 | 128,5 / 59,8 | 139,9 | 14 | 635.328 | 1.122.304 |

La base reportó picos de CPU fuera del rango esperado para su cuota de un núcleo y huecos de muestreo de 55,68 y 105,14 s en la prueba con admisión. Los máximos anteriores son lecturas que se alcanzaron a observar. El volumen persistido también difiere entre fases. La evidencia no permite convertir estas muestras en un ahorro de CPU, memoria, almacenamiento o costo. Las trazas conservan latencias, estado del pool, recursos, I/O de Docker y respuestas cartográficas por fase. [Artefactos del baseline](../../output/spec06-w6-r3/baseline.json) · [Candidata con admisión](../../output/spec06-w6-r3/candidate-admission.json).

## Capacidad ampliada y estabilidad

En esta revisión, 25 dispositivos sincronizados es un escenario observado con entrega incompleta y p95 por encima de 2 s. El límite de referencia de 25 conserva su uso para ensayos. Quedaron suspendidas las matrices candidatas de 50, 100 y 250, la carga nominal distribuida extendida, la selección experimental de jitter y la prueba continua de 120 min. Se conservan las mediciones históricas W6-R2 y los 120 min de W6-R1 como evidencia de sus propias revisiones. La candidata actual requiere su propia validación después de resolver la entrega nominal. [Matriz W6-R2](w6-r2-lab-report.md) · [Soak W6-R1](w6-r1-lab-report.md#estabilidad-de-120-minutos).

## Artefactos Android y conservación de datos

| Paquete | Versión observada | Evidencia | Estado de candidata 1.0.8 |
| --- | --- | --- | --- |
| Corporate `com.geops.corporate` | `1.0.7.8` código 15 y `1.0.7.9` código 16 en laboratorio | Los SHA-256 de los archivos coinciden con sus actas. El código 16 es el mayor encontrado en esos artefactos. | Pendiente de reconciliar las correcciones GPS, validar la cola de origen y verificar el historial y la firma de publicación. |
| Personal `com.geops.personal` | `1.0.3-spec05-wave4` código 4 en metadata del build encontrado | Políticas de jornada y almacenamiento compartido auditados por separado. | Versión de laboratorio de origen y firma de publicación pendientes de verificar. |

El binario nombrado en Descargas corresponde por SHA-256 a la referencia histórica de SPEC-05. La v1.0.7.8 de laboratorio se identificó en el worktree GPS. El soporte de replay y conservación de hora del API es una verificación distinta de actualizar una APK con su AndroidKeyStore y sus archivos existentes. La actualización controlada necesita fixtures de 100, 1.000 y 10.000 posiciones producidas por el binario previo y los ensayos definidos por SPEC-07. [Procedimientos y criterios de rollback](w6-r3-spec07-integration.md#protección-actualización-y-rollback).

Pasaron 68 casos de Kotlin JVM. Los tres nuevos reprodujeron el archivo AES-GCM de esquema 1 con 100, 1.000 y 10.000 posiciones, registros v2/v3 y metadatos heredados. Se compararon todos los IDs, payloads y timestamps, con antigüedad sintética superior a 48 h. Una interrupción simulada antes de guardar preservó el archivo previo. Al superar el tope de 10.000 registros, se devolvió `queue_full` y el archivo cifrado quedó idéntico. El lector reabrió la cola y una actualización posterior de metadatos conservó los pendientes. También pasaron los casos existentes de ACK perdido, backend transitorio, reapertura y acceso concurrente. La prueba usó una clave sintética JVM, sin AndroidKeyStore ni instalación. La actualización in-place desde v1.0.7.8 hasta v1.0.8 sigue pendiente de candidata y validación de continuidad real. [Suite JVM](../../output/spec06-w6-r3/kotlin-jvm.log) · [Diagnóstico del primer lanzamiento directo](../../output/spec06-w6-r3/kotlin-jvm-initial.log).

## Regresiones de API, datos y contratos

Pasaron las 80 comprobaciones de catálogo, 27 de visitas adicionales y 18 del worker. Una prueba del catálogo agotó realmente el pool de PostgreSQL y liberó una conexión tras el primer timeout. La lectura se recuperó. Con la conexión retenida, la respuesta fue 503 con `Retry-After`. La suite GPS mixta pasó 72 comprobaciones, incluidas dos observaciones del mismo arranque que fuerzan rollback de un lote ante una hora no válida, replay con recibo idéntico y recuperación de una posición de más de 48 h después de abrir otra sesión. Su `captured_at` original quedó preservado en PostGIS. Se verificaron GPS anterior, inventario, políticas, enrolamiento gestionado, diagnóstico, mantenimiento y actualización a 0044. [Matriz de regresiones PostGIS](../../output/spec06-w6-r3/postgis-regressions.json).

También pasaron lint, typecheck, OpenAPI, escaneo de secretos, las pruebas de los workspaces y el build de API y Web. Lint conservó 38 advertencias y el build de Web su aviso de tamaño de bundle. [Resultados CI local](../../output/spec06-w6-r3/quality.json).

Chromium pasó 22 comprobaciones sobre API, Web y PostGIS sintéticos. La evidencia muestra catálogo confirmado, candidatos KMZ, rutas, visita adicional verificada, contexto sin jornada y reasignación de vendedor. La prueba de admisión posterior verificó cuatro solicitudes simultáneas compartidas por v2/v3, 64 en espera y 429 con `Retry-After` en el exceso. Typecheck, pruebas y build de API y Web volvieron a pasar con esa modificación. [Chromium](../../output/playwright/spec06-w6-r3/results.json) · [Mapa y visita adicional](../../output/playwright/spec06-w6-r3/01-candidatos-y-visita-adicional.png) · [CI de la candidata con admisión](../../output/spec06-w6-r3/admission-quality.json).

## Rollback de la API

Pasó el ciclo imagen anterior → candidata → anterior → candidata con `18ebe13` y `dab8755` en la misma base PostGIS desechable. Coincidieron las 44 migraciones y sus checksums. La candidata aplicó cero migraciones nuevas. El respaldo lógico previo registró 826 entradas de catálogo. La candidata persistió 11 posiciones GPS v1 firmadas, reconoció dos duplicados y terminó una evaluación comercial con su worker de laboratorio. La imagen anterior volvió a leer GPS, catálogo y evaluación. Los datos y el ledger conservaron sus huellas al restaurar la candidata. El ensayo registró un RTO de **10,62 s** y un RPO de **cero posiciones** de esa prueba. La compatibilidad v2/v3 y el replay se verificaron en las integraciones GPS separadas. [Ensayo de rollback](../../output/spec06-w6-r3/image/rollback.json).

## Recursos y costos

El costo fijo de una instancia o base aprovisionada depende de capacidad y tiempo de operación contratados. Menos trabajo SQL y menos reintentos pueden reducir presión sobre CPU, almacenamiento, transferencia y logs, según la infraestructura y su modalidad de facturación. El filtro de recorrido no permite inferir una reducción igual de almacenamiento si se conserva la evidencia comercial original. Esta ejecución mide recursos y transacciones de laboratorio y deja la proyección monetaria pendiente de datos reales de AWS. [Factores de costo SPEC-06](w5-cost-analysis.md).

## Decisión de promoción

**W7-A queda bloqueada.** En el perfil apagado más reciente, ACK p95 de 6,42 s, entrega parcial y 14 HTTP 500 del mapa, además de 65 HTTP 503. La cobertura funcional de Chromium evalúa el comportamiento visual en condiciones válidas fuera de ese episodio de saturación.

**W7-B queda bloqueada.** En el perfil activo más reciente, ACK p95 de 12,68 s, entrega parcial, trabajos comerciales pendientes y calibración física en `PENDING_FIELD`. La regla de 600 s acumulados sigue vigente. La evaluación de validez del filtro de 50 m sobre la evidencia comercial requiere la candidata móvil.

## Estados individuales

```ini
SPEC06_W6_R3_STATUS=PARTIAL
GPS_V108_STATUS=BLOCKED
GPS_CAPTURE_INDEPENDENT=PARTIAL
GPS_TRANSMISSION_INDEPENDENT=PARTIAL
GPS_50M_FILTER_STATUS=BLOCKED
GPS_ALIVE_SIGNAL_STATUS=PARTIAL
GPS_WIFI_RECOVERY_STATUS=PARTIAL
GPS_LEGACY_QUEUE_MIGRATION=PARTIAL
GPS_PENDING_DATA_INTEGRITY=PARTIAL
GPS_TRANSMISSION_JITTER=BLOCKED
BACKEND_POOL_OPTIMIZATION=PARTIAL
MAP_HTTP_500_RESOLUTION=FAIL
CAPACITY_25_DEVICES=FAIL
CAPACITY_50_DEVICES=BLOCKED
CAPACITY_100_DEVICES=BLOCKED
CAPACITY_250_DEVICES_EXPLORATORY=BLOCKED
COMMERCIAL_VISIT_COMPATIBILITY=PARTIAL
COMMERCIAL_FIELD_CALIBRATION=PENDING_FIELD
CORPORATE_APK_V108=BLOCKED
PERSONAL_APK_V108=BLOCKED
W7_A_TECHNICAL_READINESS=BLOCKED
W7_B_TECHNICAL_READINESS=BLOCKED
STAGING_DEPLOYMENT_AUTHORIZED=NO
PRODUCTION_DEPLOYMENT_AUTHORIZED=NO
OPERATIONAL_WORKER_ENABLED=NO
DEVICE_UPDATE_AUTHORIZED=NO
```

Se usaron bases y colas sintéticas, puertos de loopback y contenedores desechables. El registro de energía muestra que las ejecuciones de capacidad liberaron sus solicitudes temporales, mantuvieron el plan activo y registraron cero suspensiones durante sus ventanas. W7 requiere autorización explícita. [Baseline](../../output/spec06-w6-r3/baseline-windows.json) · [Primera candidata](../../output/spec06-w6-r3/candidate-windows.json) · [Candidata con admisión](../../output/spec06-w6-r3/candidate-admission-windows.json).
