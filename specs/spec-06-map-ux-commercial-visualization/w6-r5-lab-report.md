# SPEC-06 W6-R5 · Recepción GPS y disponibilidad visual

**Estado final `SPEC06_W6_R5_PARTIAL`.** La disponibilidad y el ACK pasaron la matriz nominal de 25 dispositivos. W7-A sigue bloqueado por la latencia de ACK y los cuatro 503 del ensayo continuo. Todas las posiciones y los recibos ofrecidos en esa prueba se conciliaron.

Rama `codex/spec06-map-ux-commercial-visualization`. Base `071980a49cee52a63757adb843067174b922edaa`, verificada limpia. El alcance mide W7-A con el worker comercial apagado, mediante API local y PostgreSQL/PostGIS desechable. [Cierre W6-R4](w6-r4-lab-report.md).

## Diagnóstico de saturación

En W6-R4, las fases distribuidas y sincronizadas apagadas registraron ACK p95 de 5,73 y 9,62 s, y 8 y 61 HTTP 503 del mapa, respectivamente. Los HTTP 500 observados en Chromium ocurrieron durante renovaciones de sesión y en una consulta de mapa KMZ. La nueva prueba tomó el tráfico de 25 dispositivos y tres supervisores como referencia. En el host Docker se observó otra carga ajena al ensayo. Las pruebas posteriores registran CPU y memoria de Windows, paginación, longitud de cola de disco y tiempos de escritura. Se cotejan con I/O y WAL de PostgreSQL para distinguir una hipótesis del equipo de una regresión de la candidata.

| Ráfaga exploratoria | ACK p95 | Entrega p95 | GPS HTTP 500 | Mapa HTTP no exitosos | Posiciones conciliadas | Sincronización WAL media |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Código R4 | 4,38 s | 9,11 s | 13 | 0/15 | 125/125 | 29,04 ms |
| Formateadores y sesión compartida | 7,59 s | 10,88 s | 10 | 1/15 | 125/125 | 187,48 ms |
| Admisión y escritura agrupadas, con gate de restauración y rutas ampliadas | 4,44 s | 4,66 s | 0 | 0/27 | 125/125 | 195,91 ms |

La sincronización media de WAL se calcula con diferencias de tiempo y de número de sincronizaciones entre muestras de cada fase. Los valores dependen de la carga y del almacenamiento. El p95 variado del primer par no demuestra una regresión causada por los formateadores. La tercera ráfaga fue funcional con carga cartográfica ampliada y mantuvo el ACK por encima de 2 s. [Base R4](../../output/spec06-w6-r5/baseline-r4.json) · [Primer candidato](../../output/spec06-w6-r5/candidate-screen.json) · [Calificación intermedia](../../output/spec06-w6-r5/candidate-qualification.json) · [Muestras del host](../../output/spec06-w6-r5/candidate-qualification-host.jsonl).

## Correcciones e integridad

- Las lecturas administrativas concurrentes de una sola sesión comparten únicamente la operación de validación y renovación en curso. La siguiente lectura vuelve a consultar PostgreSQL y conserva la revocación inmediata. Las mutaciones usan su validación habitual. La prueba de catálogo verifica sesiones distintas, una lectura posterior y cierre de sesión.
- La autenticación v2/v3 comprueba la firma PoP antes de registrar el nonce, auditar la prueba y aplicar la cuota en una sola operación durable anterior a la ingesta. Un nonce rechazado por cuota permanece consumido y auditado. Un nonce repetido carece de efectos adicionales. El límite de seis solicitudes y la respuesta 429 se conservaron.
- Los lotes de solo posiciones agrupan lecturas y escrituras dentro de la transacción bloqueada del dispositivo. La consulta histórica sigue verificando cada timestamp y la coincidencia exacta de sesión, versión, horario y transición. La ruta de sesiones y posiciones mezcladas mantiene su procesamiento ordenado. El ACK se emite después del commit del recibo y las posiciones.
- El cálculo de horarios construye sus formateadores de zona horaria una vez por evaluación. Ocho comparaciones con el código base conservaron las ventanas exactas para husos distintos, cambios de hora, excepciones y jornadas nocturnas. [Equivalencia de ventanas](../../output/spec06-w6-r5/window-equivalence.json).

La prueba de pérdida de respuesta comenzó con 355 posiciones confirmadas por un ACK, diez posiciones durables sin respuesta y diez que aún no habían llegado a PostgreSQL. El reenvío de los mismos lotes confirmó **375/375**. Dos recibos originales cubrieron las diez posiciones ya escritas y las otras diez se ingresaron por primera vez. Se conservaron las horas de captura y las coordenadas, con cero duplicados. [Conciliación R5](../../output/spec06-w6-r5/candidate-qualification.json).

Commits de backend `5e7fd78`, `d52c956`, `58f86e8` y `c83d50e`.

## Matriz nominal con el worker apagado

Se enviaron lotes firmados v3 de 25 dispositivos durante 15 minutos por fase, con captura sintética cada 60 s y envío cada 300 s. Tres supervisores con sesiones independientes consultaron 650 sedes, el recorrido, el contexto de visitas y el cumplimiento. Las primeras consultas incluyeron también capacidades, dispositivos y paginación de posiciones originales. Cada fase ofreció 75 lotes y 375 posiciones. El API aplicó el control de restauración con un archivo y un epoch de laboratorio. PostGIS mantuvo `fsync`, `synchronous_commit` y `full_page_writes` activos. El checkpoint de los datos de preparación terminó antes de iniciar el cronómetro.

El p95 de ACK mide la respuesta exitosa desde el inicio del intento HTTP. Se registran por separado todos los intentos y el tiempo desde la oferta hasta la entrega, incluidas esperas y reenvíos. Se cotejó cada recibo con PostgreSQL y cada posición con su ID, dispositivo, hora original, evidencia de reloj, coordenadas y precisión. Las fases usan dispositivos diferentes.

| Envío de los 25 dispositivos | ACK p95 | Oferta a entrega p95 | Consultas de mapa HTTP 200 | Posiciones conciliadas | Recibos verificados |
| --- | ---: | ---: | ---: | ---: | ---: |
| Escalonado | **0,38 s** | 0,40 s | 153/153 | 375/375 | 75/75 |
| Simultáneo | **1,41 s** | 1,45 s | 153/153 | 375/375 | 75/75 |

Los 152 intentos GPS devolvieron HTTP 200. Cada fase incluye un reenvío deliberado que recuperó el recibo original y un lote recompuesto que declaró la posición repetida sin duplicar la fila. El lote típico de cinco posiciones pasó de 35 sentencias SQL medidas en R4 a 21 en R5. La adquisición de conexión GPS llegó a un p95 de 1,05 s en la fase simultánea. [Matriz nominal y tiempos por intento](../../output/spec06-w6-r5/candidate-nominal.json).

En las ventanas nominales, PostgreSQL registró 29,90 ms de sincronización media de WAL en escalonado y 20,88 ms en simultáneo. Windows alcanzó 77 % de CPU y una cola de disco de 19 en muestras puntuales. La memoria disponible se mantuvo por encima de 4.800 MiB. Los registros muestran variabilidad del almacenamiento y no establecen que el equipo fuera la única causa de los fallos de R4. Windows registró cero suspensiones y liberó la solicitud temporal de energía. [Muestreo del host](../../output/spec06-w6-r5/candidate-nominal-host.jsonl) · [Continuidad de Windows](../../output/spec06-w6-r5/candidate-nominal-windows.json).

```powershell
$env:GEOPS_W6_R5_RUN = 'candidate-nominal'
$env:GEOPS_W6_R5_GATE = '1'
pwsh -NoProfile -File scripts/run-spec06-w6-r1-soak.ps1 -CapacityPlan recheck -CapacityCases r5-nominal
```

## Mapa en Chromium y regresiones de API

Chromium pasó 22 comprobaciones de clientes, rutas, visitas y candidatos KMZ en escritorio y móvil a 390 px, con cero errores HTTP 5xx administrativos. La ráfaga de 25 dispositivos se solapó con el navegador y confirmó las 125 posiciones. Todos los intentos GPS terminaron con HTTP 200 y el ACK p95 fue de **3,98 s** en esta ráfaga con los datos recién preparados. [Resultado en Chromium](../../output/playwright/spec06-w6-r5/results.json) · [Ráfaga GPS](../../output/playwright/spec06-w6-r5/load.json) · [Vista de clientes y visita adicional](../../output/playwright/spec06-w6-r5/01-candidatos-y-visita-adicional.png).

PostGIS pasó 90 comprobaciones de catálogo, 27 de visitas adicionales, 48 de políticas GPS, 75 de lotes mixtos, 72 de operaciones GPS y 79 de eventos y lecturas GPS. Se verificaron la revocación de sesión administrativa, la recuperación de una consulta de vista previa con una sola auditoría durable, el rechazo de un replay tras exceder cuota, el rollback de un lote con una posición inválida y la conciliación v1/v2/v3. `lint`, `typecheck`, `test`, `contracts:check`, `security:scan` y `build` completaron con exit 0. Biome señaló el formato de la ruta KMZ, que se ajustó y pasó al repetir el control. [Regresiones GPS](../../output/spec06-w6-r5/postgis-regressions.json) · [Resultado de comprobaciones](../../output/spec06-w6-r5/quality.json).

La primera variante exponía un método administrativo nuevo y falló en tres pruebas de MDM que usan el autenticador existente. La candidata conserva ese método de autenticación con un parámetro opcional y pasó la repetición completa. [Primera ejecución de comprobaciones](../../output/spec06-w6-r5/quality-initial.json).

La repetición del reenvío con la optimización completa confirmó las **375/375 posiciones**. En la ráfaga posterior, ocho lecturas del mapa y 13 intentos GPS devolvieron HTTP 500. Los fallos del mapa se concentraron en capacidades de clientes y GPS, inventario de dispositivos y posiciones originales. Venció la espera al adquirir una conexión. La fase conservó las **125/125 posiciones**, con ACK p95 de **5,39 s** y sincronización WAL media de **332,59 ms**. [Reproducción con telemetría por ruta](../../output/spec06-w6-r5/final-recovery.json).

El reintento acotado de lecturas cartográficas también cubre ahora las rutas de arranque del mapa, las posiciones originales y la capa KMZ. Una segunda prueba de Chromium, con checkpoint de los datos de preparación, midió ACK p95 de **1,62 s** y verificó **125/125 posiciones** y 25 recibos. El navegador encontró un 503 en la vista previa debido a un timeout de lectura del driver. El recorrido pasó a reintentar una vez las consultas `SELECT` de posiciones y rutas ante un timeout conocido, antes de escribir la auditoría de acceso. Si la consulta sigue fallando, la API informa indisponibilidad temporal. [Corrección de lecturas iniciales](../../apps/api/src/db/map-read-retry.ts) · [Chromium con fallo de vista previa](../../output/playwright/spec06-w6-r5/settled-first/results.json).

El Chromium final pasó las **22 comprobaciones** y registró cero HTTP 500/503 cartográficos. Su ráfaga coincidente verificó **125/125 posiciones** y **25/25 recibos**. Hubo un HTTP 500 GPS recuperado por reenvío y el ACK p95 fue **4,10 s**. [Chromium final](../../output/playwright/spec06-w6-r5/settled/results.json) · [Ráfaga final](../../output/playwright/spec06-w6-r5/settled/load.json) · [Captura final](../../output/playwright/spec06-w6-r5/settled/01-candidatos-y-visita-adicional.png).

La primera ráfaga posterior a las correcciones respondió HTTP 200 en **27/27** lecturas, con ACK p95 de **1,41 s**, **125/125** posiciones y **25/25** recibos durables. La sincronización WAL media fue 79,20 ms. Los tiempos de WAL acompañaron a las diferencias entre ráfagas, con carga y preparación concurrentes variables. [Ráfaga y prueba continua](../../output/spec06-w6-r5/candidate-stability.json).

## Estabilidad continua con el worker apagado

La prueba combina una ráfaga inicial tras preparar los datos y una fase de 120 minutos con envíos simultáneos, tres supervisores y los mismos límites de PostGIS. Se completa un checkpoint de los datos de preparación antes de cronometrar la fase larga. Se mantienen los registros de cada intento, los reenvíos, los errores cartográficos, las esperas de PostgreSQL y los recursos de Windows. Las dos horas se comparan por la hora de oferta de cada lote y el criterio se aplica al ensayo completo.

```powershell
$env:GEOPS_W6_R5_RUN = 'candidate-stability'
$env:GEOPS_W6_R5_GATE = '1'
pwsh -NoProfile -File scripts/run-spec06-w6-r1-soak.ps1 -CapacityPlan continuous
```

La revisión `c83d50e` completó 7.203,57 s de observación, con 21,36 s como intervalo máximo entre muestras, cero suspensiones y cero ciclos del worker comercial. PostgreSQL confirmó **3.000/3.000 posiciones y 600/600 recibos durables**. Los 26 intentos GPS fallidos se recuperaron mediante reenvío automático dentro de la ventana. Caducaron al esperar conexión. La conciliación terminó sin faltantes, ACK sin recibo ni duplicados persistidos.

| Tramo | ACK p95 | Oferta a entrega p95 | Sincronización WAL media | Escritura física del host p95 de muestras |
| --- | ---: | ---: | ---: | ---: |
| Primera hora | 5,64 s | 7,25 s | 101,68 ms | 55,43 ms |
| Segunda hora | 1,02 s | 1,07 s | 18,45 ms | 5,08 ms |
| Ventana completa | **5,06 s** | **5,90 s** | 60,04 ms | 31,03 ms |

El mapa respondió HTTP 200 en 1.094 de 1.098 lecturas y registró **cero HTTP 500 y cuatro HTTP 503**. Dos ocurrieron en cumplimiento y dos en la vista previa GPS. Los cuatro se clasificaron como expiraciones de lectura del driver. Ocurrieron en la primera hora, igual que los fallos de adquisición de GPS. El contraste de latencia y WAL entre horas coincide con menor presión de CPU y disco en la segunda hora. El ensayo no aísla esas variables ni atribuye el fallo exclusivamente a Windows o Docker. [Intentos, conciliación y causas](../../output/spec06-w6-r5/candidate-stability.json) · [Muestreo de Windows](../../output/spec06-w6-r5/candidate-stability-host.jsonl) · [Continuidad del ensayo](../../output/spec06-w6-r5/candidate-stability-windows.json).

## Reversión local con el worker apagado

La imagen local de R5 se construyó desde `c83d50e` con las dependencias bloqueadas. El ensayo inició la imagen R4, arrancó R5, volvió a R4 y restauró R5 sobre la misma base desechable. El esquema 0044 y el contrato compilado coincidieron entre imágenes. Se recuperaron las lecturas en **12,81 s**, con **cero posiciones perdidas** y las huellas SQL intactas, incluidos el catálogo, las 11 posiciones firmadas y sus cuatro recibos v1. Se usaron los arranques normales del API y el control externo de restauración. [Reversión de imagen](../../output/spec06-w6-r5/image/rollback.json).

## Decisión de preparación de W7-A

La candidata cumple el umbral nominal con 25 dispositivos, conserva la integridad GPS durante saturación y elimina los HTTP 500 del mapa en la prueba continua. Los cuatro 503 y el ACK p95 de 5,06 s impiden aprobar estabilidad sostenida. La verificación fue local con datos sintéticos. El APK y SPEC-07 quedaron intactos y W7 quedó sin iniciar.

```ini
GPS_ACK_NOMINAL_25=PASS_LAB
GPS_ACK_CONTINUOUS_25=FAIL
GPS_DATA_INTEGRITY=PASS_LAB
MAP_HTTP_500_CONTINUOUS=PASS_LAB
MAP_HTTP_503_CONTINUOUS=FAIL
VISUAL_RELEASE_READINESS=BLOCKED
```
