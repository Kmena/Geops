# SPEC-06 W6 · Validación integrada de laboratorio

Rama `codex/spec06-map-ux-commercial-visualization`. Base `dc1fd7e`. Esquema objetivo **0044**. Resultado de la evaluación **`SPEC06_W6_PARTIAL`**, con promoción bloqueada por los criterios de rendimiento pendientes.

**Actualización W6-R1.** `SPEC06_W6_PARTIAL` se mantiene por latencia absoluta, incremento del ACK con el worker y capacidad sostenida bajo carga mixta. El rollback de imagen y la prueba continua de 120 minutos pasaron en laboratorio. El cierre W6-R1 conserva la evidencia previa y registra las comprobaciones nuevas por separado. [Resultado W6-R1](w6-r1-lab-report.md).

| Criterio | Estado | Evidencia o límite |
| --- | --- | --- |
| `SCHEMA_RECOVERY_READINESS` | `PASS_LAB` | Recuperación supervisada 0042/0043/0044, con validación antes de reapertura. |
| `MIGRATION_INTEGRITY` | `PASS_LAB` | Ledger completo, instalación limpia y preservación de las filas de cada respaldo ensayado. |
| `BACKUP_RESTORE_VALIDATION` | `PASS_LAB` | Respaldo lógico, hash, restauración independiente, controles referenciales y smoke API. |
| `ROLLBACK_VALIDATION` | `PARTIAL` | Rollback transaccional y recuperación desde copia ensayados. Cambio de imagen compatible pendiente. |
| `GPS_ACK_COMPATIBILITY` | `PASS_LAB` | ACK y persistencia reconciliados en las fases firmadas, sin cambio del contrato. Rendimiento evaluado por separado. |
| `GPS_INGESTION_THROUGHPUT` | `PARTIAL` | Tasas medidas; descenso e incremento de p95 en varias fases con worker. |
| `MIXED_LOAD_VALIDATION` | `PARTIAL` | Tres etapas funcionales correctas. Presión y latencias impiden aprobar el rendimiento. |
| `COMMERCIAL_WORKER_RESILIENCE` | `PASS_LAB` | Tres terminaciones reales, leases vencidos, replay y reinicio de PostGIS. Reanudación en proceso nuevo. |
| `COMMERCIAL_WORKER_BACKPRESSURE` | `PASS_LAB` | Saturación indujo pausa de barrido sin perder captura. Nuevo intento después de aliviar la cola. |
| `GPS_TRACK_BROWSER_VALIDATION` | `PASS_LAB` | Cinco escalas con API real y recorrido completo. |
| `PERFORMANCE_VALIDATION` | `PARTIAL` | Objetivo +10 % de p95 incumplido en varias comparaciones. Muestras cartográficas exploratorias. |
| `SOAK_TEST_VALIDATION` | `PARTIAL` | Última muestra a 3.757 s. La suspensión del host interrumpió la prueba de 7.200 s. |
| `OBSERVABILITY_VALIDATION` | `PARTIAL` | ACK, SQL, estado y antigüedad de cola, tiempos y recursos instrumentados. Falta aislar CPU máxima de API y worker en la carga mixta. |
| `SECURITY_VALIDATION` | `PASS_LAB` | Acceso autenticado y de tenant para GPS, consultas de datos sintéticos por loopback, permisos comerciales R2 y gate del worker. |
| `REGRESSION_VALIDATION` | `PASS_LAB` | Suite general, cinco suites GPS, SPEC-03, SPEC-05 MDM, W5, migraciones, recuperación y Chromium aprobados. |
| `RELEASE_CANDIDATE_READINESS` | `BLOCKED` | Rendimiento, estabilidad continua y ensayo de rollback de imagen pendientes. |
| `OPERATIONAL_ISOLATION` | `PASS_LAB` | Todo el ensayo se ejecutó en bases, contenedores y procesos desechables de laboratorio. |

## Recuperación, datos y rollback

Los ensayos W6 verifican 44 versiones y sus SHA-256, recuperación supervisada desde respaldos 0042, 0043 y 0044 en destinos nuevos, rechazo del marcador de otra base, rechazo de checksums alterados y reapertura después de verificar integridad. En las transiciones desde 0042/0043 se interrumpe 0044 antes del commit. La base conserva 0043 y el gate permanece en mantenimiento hasta reanudar. El respaldo 0044 incluye GPS, jornadas, evaluaciones, rutas, visitas y un trabajo abandonado que el worker retoma sin una segunda revisión. Véanse [backup y tiempos](../../output/spec06-w6/backup-restore.json), [ledger final](../../output/spec06-w6/recovery-44.json) y [plan de recuperación y rollback](w6-recovery-and-rollback.md).

El rollback transaccional y el retorno mediante respaldo pasaron para estas muestras. El ensayo no ejercitó un cambio de imagen o una restauración operativa con custodios reales. La validación de una imagen anterior contra el ledger nuevo queda como gate aparte.

| Esquema del respaldo | Archivo (bytes) | Backup (s) | Restore (s) | Reanudación supervisada (s) |
| ---: | ---: | ---: | ---: | ---: |
| 0042 | 397.764 | 2,38 | 4,87 | 6,61 |
| 0043 | 417.373 | 0,80 | 3,08 | 4,48 |
| 0044 | 435.917 | 1,33 | 7,97 | 1,96 |

La reanudación de 0042 y 0043 se midió desde el estado 0043 después de la interrupción inducida. Los respaldos 0042/0043 contienen catálogo y vendedor, y el de 0043 también una jornada. La verificación de GPS, ruta y evidencia comercial poblada corresponde al respaldo 0044. Las huellas de las filas existentes en cada captura coincidieron al restaurar, lo que establece el RPO observado para esas filas.

## Compatibilidad GPS y carga

La prueba usa el contrato V1 real de lotes GPS con prueba de posesión, Fastify y PostGIS. Cada fase envía cuatro olas por dispositivo, con capturas atrasadas, un intervalo simulado sin transmisión y reenvío de dos posiciones ya aceptadas. Comprueba que cada ACK enumere exactamente las posiciones del lote, que los aceptados estén persistidos y que los duplicados no creen filas. Guarda latencias HTTP, tiempo de transacción, throughput, atraso de captura, SQL ejecutado, RSS y muestras de conexiones/bloqueos. Alterna el orden de los pares para reducir el efecto del calentamiento. Los datasets de corto plazo comparten host y algunas verificaciones se ejecutaron a la vez, por lo que no se atribuye causalidad a diferencias marginales. [Resultados GPS](../../output/spec06-w6/gps-load.json).

El objetivo provisional de +10 % en p95 no queda acreditado por una sola corrida. La aplicación mantiene su contrato de recepción. Para reducir presión sobre recursos compartidos se ensayó un presupuesto comercial ajustable de barrido y evaluaciones por ciclo. El proceso de laboratorio queda configurado por defecto con barrido de hasta 100 capturas, una evaluación por ciclo de cinco segundos y consolidación de 60 segundos. La comparación breve utiliza un segundo de consolidación para provocar solapamiento, un escenario de estrés distinto del soak.

| Dispositivos | p95 ACK sin/con worker, par 1 (s) | p95 ACK sin/con worker, par 2 (s) | Posiciones/s sin/con worker, pares 1 y 2 |
| ---: | ---: | ---: | ---: |
| 1 | n=4 por fase | n=4 por fase | 0,77/0,93 · 0,59/0,74 |
| 10 | 3,56/5,67 | 5,95/5,43 | 21,64/7,55 · 6,03/5,79 |
| 25 | 6,29/8,01 | 8,77/10,07 | 19,83/14,58 · 17,14/10,48 |
| 50 | 15,81/18,22 | 12,08/14,35 | 14,14/8,98 · 17,54/10,90 |
| 100 | 29,55/27,48 | 14,95/22,60 | 17,63/16,26 · 19,28/15,31 |

La primera comparación usó el presupuesto anterior de hasta 500 capturas y diez trabajos por ciclo. El objetivo queda incumplido en ambos pares de 25 y 50 y en uno de los pares de 10 y 100. Los throughputs son tasas efectivas por fase, incluidos intervalos de envío y espera del ciclo. Las solicitudes con un dispositivo se reportan por mediana y rango en el JSON. No se interpreta como p95 una muestra de cuatro.

Con el presupuesto de 100 capturas y una evaluación, el par de 25 dispositivos dio 13,18/10,86 s de p95 y 6,52/6,68 posiciones/s. En 50 dispositivos dio 17,61/20,62 s y 14,41/6,86 posiciones/s. Un solo par por escala no acredita una mejora reproducible. El caso de 50 sigue por encima de +10 % y requiere repetir sobre recursos estables, con la misma configuración en ambos lados de la comparación. [Medición del presupuesto reducido](../../output/spec06-w6/gps-load-tuned.json).

| Sedes W6 / GPS en el recorrido consultado | Dispositivos / supervisores simulados | Aceptados / duplicados | p95 ACK (s) | Posiciones/s | RSS Node (MiB) |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 650 / 100.000 | 10 / 2 | 110 / 20 | 1,90 | 12,00 | 399,2 |
| 2.000 / 100.000 | 50 / 4 | 550 / 100 | 18,56 | 8,78 | 456,9 |
| 5.000 / 100.000 | 100 / 5 | 1.100 / 200 | 44,50 | 7,40 | 464,2 |

Las tres etapas mixtas completaron las solicitudes sin errores ni pérdida o duplicación de posiciones. Un supervisor consulta el recorrido de 100.000 posiciones y los demás consultan recorridos de dispositivos transmisores, catálogo y estados comerciales. El escenario mayor observó 14 conexiones y una consulta esperando un bloqueo con 5,49 s de antigüedad desde su inicio. Ese muestreo no mide cuándo comenzó la espera. El RSS incluye el proceso Node compartido. La variación de latencia y las esperas bajo carga impiden aprobar el rendimiento mixto.

## Resiliencia y observabilidad

Se terminó un proceso real del worker después de adquirir un trabajo, antes de confirmar una evaluación que incorporaba evidencia tardía y después de publicar la revisión. La reanudación conservó la historia y produjo una sola revisión por cambio. Se reinició el contenedor PostGIS del ensayo y el worker reclamó el trabajo durable. El ensayo adelantó el vencimiento para comprobar la recuperación sin esperar los 15 minutos de lease configurados.

Con 1.000 trabajos pendientes, el barrido aplicó backpressure y dejó una captura disponible. Al aliviar la cola se volvió a procesar esa captura y se reinició el presupuesto de intentos. El JSON reporta estado, antigüedad, fallos y tiempos del último ciclo. La CLI usa un pool propio de dos conexiones y reintenta errores transitorios de conexión. La prueba de reinicio verifica recuperación con un proceso nuevo. [Evidencia del worker](../../output/spec06-w6/worker-resilience.json).

El soak usó 10 dispositivos y dos supervisores, con 650 sedes sintéticas y un recorrido de 100.000 posiciones. Registró 58 ciclos, 2.320 ACK, 6.380 posiciones aceptadas y 1.160 duplicados reconocidos. La última muestra del worker llegó a 62 min 37 s. No hubo errores de conexión, reintentos observados ni fallos terminales. Hubo 303 ejecuciones terminadas de trabajos, hasta diez en cola, antigüedad máxima de 277 s y nueve pendientes en la última muestra. El pico muestreado fue 494,9 MiB en el proceso Node compartido y 272,1 MiB en PostGIS, con 59 muestras de PostGIS y hasta 100,16 % de CPU de contenedor. Hubo hasta 13 conexiones. La mediana de los p95 de ACK por ciclo fue 1,87 s, con máximo de 9,24 s. La mediana de throughput por ciclo fue 19,21 posiciones/s.

Windows registró una suspensión. El reloj del runner saltó a 14.656 s al reanudarse, aunque el último ciclo GPS había terminado alrededor de 3.712 s. El registro bruto conserva la marca de finalización errónea. El auditor la rechaza y el runner corregido comprueba la continuidad de muestras GPS y comerciales, con tres pruebas de regresión. También hubo un hueco temprano de unos 220 s entre muestras del worker durante una evaluación de 213 s. El resultado aporta evidencia de actividad hasta la última muestra, con cobertura insuficiente para aprobar estabilidad continua. [Auditoría del soak](../../output/spec06-w6/soak-verification.json) · [Registro bruto](../../output/spec06-w6/soak-interrupted.json) · [Recursos PostGIS](../../output/spec06-w6/soak-postgis.json).

Para habilitar el proceso **solo en laboratorio**, usar `GEOPS_DATA_MODE=synthetic` y `GEOPS_COMMERCIAL_AUTO_EVALUATION=lab` con una base `geops_verify_*` en loopback. La CLI admite `GEOPS_COMMERCIAL_DEBOUNCE_S` (60), `GEOPS_COMMERCIAL_SCAN_LIMIT` (100) y `GEOPS_COMMERCIAL_JOB_LIMIT` (1). Usa dos conexiones y un timeout de consulta de 15 s. El harness de medición usa sus propios pools para observar el comportamiento de laboratorio, incluidas colas y consultas que superan ese timeout.

## Recorridos y rendimiento

Chromium, Web real, API real y PostGIS cubrieron 50/1.000, 650/10.000, 650/100.000, 2.000/50.000 y 5.000/100.000. Se comprobaron total original, cobertura del intervalo, vértices acotados, orden, extremos, un hueco temporal y dos páginas de originales con cursor. Hay tres muestras de descarga y visualización por escala. Los tiempos de interacción de zoom y desplazamiento incluyen la automatización y no representan FPS. La actualización observada es una nueva consulta de intervalo. La actualización incremental de última posición sigue sin implementación. [Métricas y capturas](../../output/spec06-w6/browser/results.json).

| Sedes / originales | Vértices | Bytes de la proyección | Mediana hasta recorrido visible (ms) | Heap JS (MiB) |
| ---: | ---: | ---: | ---: | ---: |
| 50 / 1.000 | 1.000 | 385.679 | 14.676 | 38,4 |
| 650 / 10.000 | 3.336 | 1.282.981 | 3.815 | 37,9 |
| 650 / 100.000 | 3.452 | 1.327.643 | 5.360 | 22,6 |
| 2.000 / 50.000 | 3.337 | 1.280.112 | 3.082 | 36,8 |
| 5.000 / 100.000 | 3.452 | 1.327.643 | 5.082 | 37,4 |

En 50/1.000 la Web también descarga páginas originales para la vista corta, lo que explica que proyección y visualización tarden distinto. En 5.000/100.000 la mediana de descarga en Chromium fue 5.027 ms y la captura registró 104 solicitudes HTTP, de las cuales 24 eran API. La mediana W5 de 899,7 ms corresponde a la operación HTTP directa bajo otra carga. Las tres muestras W6 por escenario no justifican un p95 representativo. [Captura de 5.000 sedes](../../output/spec06-w6/browser/map-5000-100000.png).

El análisis técnico de transferencia, recursos y observabilidad describe las series pendientes de correlación con CloudWatch y Cost Explorer. [Análisis de impacto](w6-resource-impact.md).

## Reproducción local

Requiere las dependencias del lockfile, Docker con la imagen local `postgis/postgis:18-3.6` y Chromium mediante el Playwright CLI fijado por el runner. Desde la raíz del worktree:

```powershell
pwsh -NoProfile -File scripts/run-spec06-w6-recovery.ps1
pwsh -NoProfile -File scripts/run-spec06-w6-load.ps1
pwsh -NoProfile -File scripts/run-spec06-w6-load.ps1 -Targets '25,50' -Tuned -Rounds 1
pwsh -NoProfile -File scripts/run-spec06-w6-load.ps1 -Resilience
pwsh -NoProfile -File scripts/run-spec06-w6-load.ps1 -SoakSeconds 7200
pwsh -NoProfile -File scripts/run-spec03-wave5-browser-e2e.ps1 -OnlyR2 -WithW6
pwsh -NoProfile -File scripts/run-spec06-r1-integration.ps1 -WithW5 -WithR2 -W6Regressions
node --test --test-isolation=none apps/api/test/spec06-w6-soak-coverage.test.mjs
```

Cada runner administra su propio contenedor y solo acepta datos sintéticos por loopback. Para repetir las mediciones de rendimiento, ejecutar los runners de carga uno por vez y registrar otros procesos del host durante la ventana de muestreo.

## Resultados de regresión

| Prueba | Resultado |
| --- | --- |
| Suite unitaria y de contratos, lint, typecheck y build local | `PASS`. Lint conservó 38 advertencias existentes y Vite avisó por el tamaño del bundle. |
| SPEC-03 y R1 en PostGIS | `PASS`. Seis suites, 401 checks. Se corrigió la selección de estado de otra asignación en la prueba de cumplimiento. La repetición pasó 76 checks. |
| R2 y worker W5 | `PASS`. 27 y 18 checks en la matriz de regresión. |
| GPS políticas, salud, operaciones, eventos y mixto | `PASS`. 48, 37, 72, 77 y 70 aserciones. Incluye RBAC de la proyección y compatibilidad con el contrato de transmisión existente. |
| Inventario, políticas e inscripción MDM. Diagnóstico SPEC-05 | `PASS`. Inventario, políticas RBAC, inscripción y 26 aserciones de diagnóstico. |
| Compatibilidad 0035→0044, 0042→0044 y recuperación supervisada | `PASS`. Incluye checksum alterado, ledger inesperado, fallo antes del commit e integridad. |
| Browser real y evidencia visual W6 | `PASS`. Cinco escalas. |
| Pruebas iniciales de arranque y sembrado | `FAIL` con corrección y repetición. PostGIS agotó el tiempo del checkpoint de inicialización. El sembrado de recuperación requirió UUID explícito y un gate con nombre válido. |
| Piloto sostenido | `SKIP` para aceptación. Se canceló a 90 s para corregir el reloj sintético. |
| Soak continuo y control de interrupción | `PARTIAL` por suspensión y hueco en la cobertura. Las tres pruebas del control de duración dieron `PASS`. |
| Rollback de imagen y actualización cartográfica incremental | `SKIP`. El rollback probado fue transaccional y desde respaldo. La actualización incremental no existe en la candidata. |
| Promoción | `BLOCKED`. Gates técnicos pendientes y autorización W6 exclusiva de laboratorio. |

La suite adicional de doce pruebas tiene resultados individuales. [Regresiones PostGIS](../../output/spec06-w6/postgis-regressions.json).

## Revisión de waves previas

| Wave | Evidencia W6 | Estado |
| --- | --- | --- |
| W3 | API del catálogo multisedes, estados y dos capturas W5, más cada escala de recorrido con Chromium W6. | `SPEC06_W3_PARTIAL`. El listado autorizado de candidatos KMZ y su verificación de contexto siguen fuera de la cobertura aportada. |
| W4 | Persistencia de 600 segundos, cambio de dispositivo y jornada, acumulación 5+5, visitas adicionales y cumplimiento independiente en R2/W5. W6 confirma lectura y recuperación de evidencia. | `SPEC06_W4_PARTIAL`. Falta calibración comercial y verificación dedicada de cambio de vendedor/revocación del vínculo a través de la UI. |
| W5 | W6 amplía evidencia cartográfica y de ingestión, y extiende recuperación supervisada hasta 0044. | `SPEC06_W5_PARTIAL`. El objetivo de ACK bajo carga y la validación de rendimiento integral siguen pendientes de aceptación. |

```text
STAGING_DEPLOYMENT_AUTHORIZED=NO
PRODUCTION_DEPLOYMENT_AUTHORIZED=NO
OPERATIONAL_WORKER_ENABLED=NO
```
