# SPEC-06 W6-R1 · Cierre técnico de laboratorio

**Estado global `SPEC06_W6_R1_PARTIAL`.** La candidata mejora el número de consultas por lote GPS. Los objetivos absoluto y relativo del ACK siguen incumplidos. La promoción queda bloqueada por rendimiento y la activación comercial por calibración de campo.

Rama `codex/spec06-map-ux-commercial-visualization`. Base auditada `1fd3ff0608bdac06bfae2e64f769faf771e54f29`, con árbol limpio al inicio. Los cambios de aplicación están en `add9334` y `cbfbce8`. El registro W6 sigue siendo la evidencia de las restauraciones 0042, 0043 y 0044, los 44 checksums del ledger, recuperación de trabajos, backpressure, rollback transaccional y los recorridos largos verificados. [Validación W6](w6-lab-report.md).

## Rendimiento GPS y carga mixta

Cada matriz procesó 5.952 solicitudes en 40 fases. En la candidata se conciliaron las 16.368 posiciones aceptadas y se reconocieron 2.976 reenvíos. El p95 a 100 dispositivos con cinco supervisores, 5.000 sedes y 100.000 posiciones consultables fue de 23,00–32,57 s. Con 50 dispositivos, una repetición B/A subió 45,7 %. La causa dominante a escala alta fue la espera de conexión a PostgreSQL, acompañada de costo en escrituras y commits. Durante el soak se observaron esperas PostgreSQL `WalSync` y `WALWrite`. La candidata reduce la relectura de sesiones efectivas, con menos viajes a PostgreSQL dentro de la transacción V1. [Auditoría y perfil](w6-r1-load-audit.md) · [Matriz antes y después](w6-r1-benchmark.md).

El worker mantuvo un pool propio de dos conexiones y el presupuesto W6 de 100 posiciones y un trabajo por tick. El pool reduce interferencia dentro de Node. GPS, worker y consultas del mapa comparten PostgreSQL. La matriz de saturación observó hasta 138 solicitudes esperando pool y 99 trabajos comerciales pendientes, con antigüedad de hasta 60,24 s. Queda pendiente medir el punto sostenible de crecimiento de cola en régimen mantenido. Los resultados tienen alcance de laboratorio y las frecuencias y contratos de las APK conservan sus parámetros vigentes. [Matriz completa y muestreo](w6-r1-benchmark.md).

## Clientes, rutas y visitas en el mapa

Chromium pasó 22 comprobaciones contra Web, API y PostGIS reales en laboratorio. El mapa muestra establecimientos confirmados, ruta seleccionada y estados evaluados por el servidor. El pin morado representa la visita adicional verificada. Los candidatos KMZ aparecen por separado en ámbar, solo al habilitar la capa y escoger una importación propia. El clic sobre una agrupación permite elegir el candidato. Se verificó que elegirlo deja intactos el catálogo y las visitas acreditadas. Los permisos del servidor rechazan acceso anónimo, de un usuario sin capacidad y de otro titular del archivo. El anclaje visual hace visibles el candidato y la visita adicional aunque coincidan en coordenadas. [Escritorio](../../output/spec06-w6-r1/browser/01-candidatos-y-visita-adicional.png) · [Móvil 390 px](../../output/spec06-w6-r1/browser/02-candidato-movil.png).

La capa lee `GET /v1/admin/kmz-imports/:id/review/map?scope=client-candidates` con `catalog.import.read`, acceso al tenant y titularidad de la importación. El modo de mapa de revisión conserva su respuesta habitual cuando se consulta sin `scope`.

La consulta comercial usa la relación vendedor-dispositivo que devuelve la API para el intervalo exacto. Chromium cambió fecha, dispositivo y ruta, revocó una jornada y reasignó un vínculo a otro vendedor mediante los endpoints reales. Verificó que desaparecen los estados anteriores y que el vendedor nuevo solo recibe su propio contexto. Una solicitud en vuelo del dispositivo anterior se sometió a un cambio de selección. El cliente cancela sus consultas obsoletas. La regla de 600 segundos acumulados y el gate de calibración física siguen vigentes. [Prueba de navegador](../../output/spec06-w6-r1/browser/results.json) · [Nuevo contexto después de reasignar](../../output/spec06-w6-r1/browser/05-vendedor-reasignado.png).

| Wave | Estado vigente | Resultado W6-R1 |
| --- | --- | --- |
| W3 | `SPEC06_W3_PASS_LAB` | Cobertura KMZ y catálogo confirmado con API y Chromium. |
| W4 | `SPEC06_W4_PARTIAL` | Contexto comercial aprobado en laboratorio. Calibración de campo pendiente. |
| W5 | `SPEC06_W5_PARTIAL` | Worker y mapa verificados. Rendimiento de ingestión y mezcla pendientes de aceptación. |
| W6 | `SPEC06_W6_PARTIAL` | Perfil y regresiones ampliados. Los umbrales GPS impiden la promoción. |

## Rollback de imagen

La imagen previa se construyó desde `1fd3ff0608bdac06bfae2e64f769faf771e54f29` con digest de configuración `sha256:f1fdabf3c6bbe61806a67e7060d39fbdab22e1e459bfc6a9fc5131510ecd3b74`. La candidata API `cbfbce8dccdab96eb51638233ed257bfded9791e` tiene digest `sha256:20d5b86a1c850608ecb4a018c8944bbd370e45b85a4d1e304c395dc10209bd9d`. Ambas empaquetan API 0.1.0, Node 24.16.0 y los mismos contratos. Coinciden sus 44 checksums y usan el arranque normal de la imagen con MDM apagado. Se instalaron dependencias de runtime sin red desde el mismo lockfile al quedar detenido el paso de `npm prune`. Las imágenes tienen etiquetas locales del laboratorio. [Metadatos y ledger](../../output/spec06-w6-r1/image/rollback.json).

El ensayo instala 0044 con la imagen previa, crea un cliente, una sede y una geocerca sintéticos por HTTP y genera un respaldo lógico. La candidata aplica cero migraciones nuevas, conserva la lectura del catálogo y recibe actividad GPS V1 firmada. El worker de la candidata procesa la evaluación comercial y recibe una señal de parada con cierre limpio y sin trabajos activos. Por los requisitos de arranque de API y worker, se usa un nombre de base de restauración para el API y se renombra temporalmente la misma base numérica para el worker mientras el API está detenido. El OID y los hashes se verifican antes y después de cambiar de imagen. La imagen previa lee la posición persistida y la evaluación de 600 segundos de la candidata.

El ciclo previa → candidata → previa → candidata pasó. El respaldo contiene 826 entradas del catálogo de `pg_restore` y quedó verificado por SHA-256. La candidata persistió 11 posiciones nuevas y reconoció dos reenvíos. El worker evaluó un contexto y dejó cero trabajos activos y pendientes. Se verificaron los hashes de datos GPS y comerciales, el ledger y el OID de PostgreSQL tras el rollback y tras restaurar la candidata. El RTO hasta lectura de GPS y catálogo en la imagen previa fue **17,67 s**. El RPO observado fue **cero posiciones** del ensayo. Los intentos anteriores documentan una precondición de idempotencia, una lectura mixta con HTTP 500 y una retirada tardía de contenedor Docker. La repetición final ejecutó los pasos secuencialmente con nombres de contenedor distintos por etapa. [Evidencia del ciclo completo](../../output/spec06-w6-r1/image/rollback.json).

El rollback de imagen conserva la base y el gate de seguridad. El rollback de configuración se limita a desactivar el worker por señal y conservar su cola. Restaurar el respaldo previo a promover sería una recuperación a otro punto en el tiempo y podría omitir actividad posterior a la copia. La recuperación hacia adelante y la restauración de respaldos 0042, 0043 y 0044 corresponden al ensayo W6 anterior. [Recuperación W6 y límites](w6-recovery-and-rollback.md).

```powershell
pwsh -NoProfile -File scripts/run-spec06-w6-r1-image-rollback.ps1 -Candidate cbfbce8 -OfflineRuntimeInstall
```

## Estabilidad de 120 minutos

La prueba comenzó el 5 de diciembre de 2026 a las 09:31:14 en Guatemala. El reloj de pared y el monotónico confirmaron **7.201,928 s** de ejecución continua, con una diferencia máxima de 0,0014 s. El mayor intervalo entre muestras fue de **82,44 s** para GPS y **15,57 s** para el worker, bajo el límite de 90 s. Windows registró cero eventos de suspensión durante la prueba. Se liberó la solicitud temporal de energía y el plan activo se mantuvo. [Continuidad del runner](../../output/spec06-w6-r1/soak.json) · [Registro de Windows](../../output/spec06-w6-r1/soak-windows.json).

Diez dispositivos y dos supervisores consultaron un catálogo de 650 sedes y un recorrido de 100.000 posiciones. En 111 ciclos se recibieron 4.440 solicitudes con 14.430 eventos, incluidas posiciones tardías y ráfagas controladas. PostgreSQL confirmó las **12.210 posiciones aceptadas** y reconoció 2.220 reenvíos sin duplicación persistida. Se sostuvieron 1,695 posiciones nuevas/s y 0,617 solicitudes/s en tiempo de pared. La mediana de p95 por ciclo fue de 3,68 s y el máximo de 9,64 s. La continuidad y el drenaje a esa tasa quedaron observados. La latencia absoluta nominal conserva su resultado incumplido.

Hubo 1.162 muestras del worker y 611 evaluaciones completadas. La cola tuvo un máximo de diez trabajos pendientes, con 122,66 s de antigüedad máxima, y terminó con nueve por el intervalo de consolidación. Se registraron cero errores de conexión, fallos del runner, fallos terminales, reintentos y activaciones de backpressure. Los máximos fueron 470,8 MiB de RSS de Node, 14 conexiones PostgreSQL, 80,18 % de CPU y 283,2 MiB para PostGIS en 118 muestras. PostgreSQL registró esperas `WalSync`, `WALWrite`, bloqueos de transacción y esperas de buffers. [Recursos de PostGIS](../../output/spec06-w6-r1/soak-postgis.json).

## Regresiones

Pasaron lint con sus 38 advertencias existentes, typecheck, OpenAPI, suites unitarias y build. La ejecución inicial de tests y Vite falló porque el sandbox impidió crear subprocesses. Se repitieron con permiso de ejecución local y pasaron. El build mantiene su aviso por tamaño del bundle. Las pruebas del validador de continuidad cubren una ejecución de duración completa, un hueco interno y una suspensión del equipo.

La primera matriz de PostGIS pasó catálogo, rutas, programación, permanencia y vínculo, y se detuvo en el umbral de p95 menor de 1.500 ms del dashboard de 31 días. La repetición pasó las seis suites y conservó el umbral. Sus p95 fueron 913 ms para un día, 1.361 ms para siete y 1.279 ms para 31. El dashboard pasó 76 comprobaciones. Las regresiones funcionales de GPS y worker se volvieron a ejecutar en una matriz dedicada.

La matriz funcional de PostGIS pasó eventos y ACK GPS V1, GPS mixto, políticas, operaciones, MDM, diagnóstico, migración y recuperación. La prueba de cuota de salud falló con el reloj real, que permitía a las siete solicitudes caer en minutos distintos. El test usa ahora el reloj inyectado del servicio para mantenerlas en el mismo bucket. La repetición pasó las 37 aserciones de salud. [Matriz funcional inicial](../../output/spec06-w6-r1/postgis-regressions.json) · [Repetición](../../output/spec06-w6-r1/postgis-regression-retries.json).

```powershell
pwsh -NoProfile -File scripts/run-spec03-wave5-browser-e2e.ps1 -OnlyR2 -WithW6R1
pwsh -NoProfile -File scripts/run-spec06-r1-integration.ps1 -OnlyR2 -WithW5 -W6R1Regressions
pwsh -NoProfile -File scripts/run-spec06-r1-integration.ps1 -OnlyGps
npm run lint
npm run typecheck
npm run contracts:check
npm run test
npm run build
```

[Guía de diagnóstico, observabilidad y calibración](w6-r1-operator-guide.md).

## Criterios de cierre por área

| Criterio | Estado | Evidencia |
| --- | --- | --- |
| `LOAD_METHODOLOGY_VALIDATION` | `PASS_LAB` | Oferta programada, cola del generador y HTTP medidos por separado. Se distinguieron las tasas de solicitudes, eventos y persistencia. |
| `GPS_PERFORMANCE_ROOT_CAUSE` | `PASS_LAB` | Saturación de pool, escrituras y commit, y lecturas redundantes de sesión. Perfil antes y después y esperas de WAL observadas. |
| `GPS_ACK_ABSOLUTE_LATENCY` | `FAIL_LAB` | El p95 excedió los objetivos de 2 s y 5 s en fases ordinarias y elevadas. |
| `GPS_ACK_RELATIVE_REGRESSION` | `FAIL_LAB` | Incrementos superiores al 10 % en pares de 25, 50 y 100 dispositivos. |
| `GPS_INGESTION_THROUGHPUT` | `PARTIAL` | Persistencia y tasas reconciliadas. Umbral de saturación sostenida bajo carga elevada pendiente. |
| `MIXED_LOAD_VALIDATION` | `PARTIAL` | Mezcla y ráfagas cubiertas en cinco escalas. Latencia y colas impiden aceptar el escenario elevado. |
| `WORKER_RESOURCE_ISOLATION` | `PASS_LAB` | Pool propio acotado y concurrencia de un trabajo. La competencia del PostGIS compartido se contabiliza en rendimiento. |
| `IMAGE_ROLLBACK_VALIDATION` | `PASS_LAB` | Dos imágenes por digest, 44 checksums, respaldo, GPS firmado, evaluación, parada, rollback de imagen y restitución de la candidata. |
| `SOAK_120_MIN_CONTINUOUS` | `PASS_LAB` | 7.201,928 s continuos, 12.210 posiciones conciliadas y verificación por ambos relojes y ambas series de muestras. |
| `OBSERVABILITY_VALIDATION` | `PASS_LAB` | Timings y reconciliación del GPS, cola y reintentos del worker, esperas PostgreSQL y mediciones de mapa. Guía de diagnóstico reproducible. |
| `KMZ_CANDIDATE_COVERAGE` | `PASS_LAB` | Capa opcional e independiente, permisos, agrupación y selección verificados en escritorio y móvil. |
| `COMMERCIAL_CONTEXT_UI_VALIDATION` | `PASS_LAB` | Navegador real con cambios de periodo, ruta, dispositivo, jornada y vínculo de vendedor. |
| `COMMERCIAL_FIELD_CALIBRATION` | `PENDING_FIELD` | Evidencia física pendiente antes de activar la evaluación comercial. |
| `REGRESSION_VALIDATION` | `PASS_LAB` | GPS, MDM, worker, PostGIS, recuperación, RBAC, web, Chromium, lint, typecheck, OpenAPI y build. |
| `RELEASE_CANDIDATE_READINESS` | `BLOCKED` | Umbrales de rendimiento y calibración de campo pendientes de aceptación. |
| `OPERATIONAL_ISOLATION` | `PASS_LAB` | Contenedores y datos desechables, puertos de loopback y recursos temporales de laboratorio. |

## Límites de autorización

```text
STAGING_DEPLOYMENT_AUTHORIZED=NO
PRODUCTION_DEPLOYMENT_AUTHORIZED=NO
OPERATIONAL_WORKER_ENABLED=NO
```

W7 requiere autorización explícita.
