# SPEC-06 W6-R2 · Capacidad operativa en laboratorio

**Estado global `SPEC06_W6_R2_PARTIAL`.** Con 25 dispositivos y envíos distribuidos, el ACK GPS tuvo un p95 de 0,53 s con el worker activo y de 1,72 s con el worker apagado. Con envíos sincronizados, ambos estados del worker superaron el objetivo de 2 s. Las candidatas visual y comercial quedan bloqueadas.

Rama `codex/spec06-map-ux-commercial-visualization`. HEAD de entrada `873725f924f0b0af25c0568c4fcaebd65b8b2d90`. El generador y el primer par nominal corresponden a `3f0bb1a98c93bac82b5e3d2c7cbd3677fad0a20b`. La matriz restante se mide con la corrección de aislamiento de fixtures en `10feb60298491c13646cd6f6998153e1c8380343`. La aplicación bajo validación corresponde al cierre W6-R1.

## Configuración GPS

**60 s es el intervalo de captura obligatorio de la APK corporativa.** La APK personal toma el intervalo de la política, con 60 s como valor de referencia y un intervalo admitido de 30 a 300 s. El backend y el editor web inicializan las políticas con 60 s de captura y 300 s de sincronización. El agente programa el envío a partir del campo de sincronización, admite 60 a 900 s en la política y usa 300 s como respaldo cuando falta el valor. La red y la programación de Android influyen en cuándo se transmite. La verificación se limita al código y a la configuración del repositorio. La política instalada en los teléfonos operativos queda fuera de la evidencia. [Configuración y referencias de código](w6-r2-capacity-method.md).

## Metodología y evidencia

Las cuatro fases nominales usaron ventanas reales de 15 min con 25 dispositivos, tres supervisores y 650 sedes. Las fases de 50 y 100 usaron ventanas de 10 min por variante, cinco supervisores y 2.000 y 5.000 sedes respectivamente. El generador programó cada dispositivo a 300 s entre envíos, con cinco capturas separadas por 60 s en cada lote regular y un ajuste controlado para entregar una captura tardía en el lote siguiente. Cada fase comenzó con una cola ya acumulada. Las fases sincronizadas usan el mismo instante de envío y las distribuidas escalonan dispositivos en los 300 s. Los clientes supervisores consultaron en paralelo con una sesión sintética común. Cada uno intentó paginar el catálogo completo al inicio y consultó cada minuto el recorrido, las visitas adicionales y el cumplimiento. El recorrido histórico de consulta usó 480 posiciones de una jornada de ocho horas.

API y worker corrieron en procesos separados. El pool del API admite cinco conexiones. El worker usa dos conexiones con 100 posiciones por barrido, un trabajo por ciclo, una pausa de cinco segundos y consolidación de 60 s. El mismo PostGIS desechable por ejecución, limitado a 1 CPU y 1 GiB, atendió ambos procesos. El ensayo registra por separado el tiempo de espera del generador, la respuesta HTTP, el pool, las operaciones SQL, el commit y la conciliación comercial. [Método y ejecución reproducible](w6-r2-capacity-method.md).

Los lotes reproducen el formato firmado de la APK, con límites de 100 eventos y 256 KiB, el UUID determinista de lote y una nueva firma PoP con cada reenvío. La matriz usó el contrato v3. El smoke ejecutó v2 y v3. Se simuló la pérdida de un ACK por fase para comprobar que el servidor devolviera el mismo recibo al reenviar el lote. Las fases regulares también reempaquetaron una posición ya recibida para comprobar su reconocimiento como duplicada. La matriz inicial limitó el envío a tres intentos y el reenvío deliberado a uno. Los reintentos transmiten los mismos eventos y horarios. En las reconexiones, los intervalos de 5, 15 y 30 min se reprodujeron en los timestamps. Se midió en tiempo real el envío, la entrega y el drenaje posterior.

El primer ensayo completo guardó las dos fases distribuidas. La fase siguiente se detuvo al preparar fixtures porque PostGIS impidió borrar el historial inmutable de evaluación. Se corrigió el generador para asignar un grupo sintético distinto a cada fase y preservar ese historial. Los pares comparables usan el mismo tamaño, política, mezcla cartográfica y ventanas. El orden de encendido se invirtió entre pares. El primer smoke se detuvo por un timeout de consulta durante la prueba con un recorrido sintético de 100.000 posiciones. Con una jornada representativa de 480 posiciones y el manejo transitorio del worker reproducido en el arnés, el smoke pasó con 175 de 175 posiciones conciliadas y drenaje comercial. La cobertura de recorridos de 100.000 posiciones permanece en W6-R1. [Smoke](../../output/spec06-w6-r2/smoke.json) · [Par distribuido](../../output/spec06-w6-r2/all.json) · [Matriz restante](../../output/spec06-w6-r2/remaining.json) · [Estabilidad W6-R1](w6-r1-lab-report.md#estabilidad-de-120-minutos).

## Operación nominal

Solo los dos envíos distribuidos cumplieron ACK p95 ≤ 2 s. El cambio observado al encender el worker fue de −69,2 % en el par distribuido y −3,0 % en el sincronizado. Ambos pares respetaron el máximo de +10 %. Estos descensos son diferencias entre ejecuciones del laboratorio. Se conservaron los cuatro resultados, incluidos los errores cartográficos de las fases con worker apagado y los 12 HTTP 500 de GPS recuperados con el worker activo y los envíos sincronizados. El p95 de oferta a entrega de esa fase subió a 5,45 s al incluir reintentos y el reenvío deliberado.

En sincronización, la espera acumulada del pool tuvo p95 de 3,40 s con el worker apagado y 3,10 s con el worker activo. Se observaron hasta 29 y 23 solicitudes esperando pool, respectivamente, y esperas PostgreSQL `WalSync` y `WALWrite`. El p95 de cola del generador fue ≤ 0,06 s en las cuatro fases. La espera se concentra en el pool y hay contención de escritura en PostgreSQL. Los resultados justifican investigar la duración de ocupación de conexiones y escritura con 25 envíos simultáneos. En W6-R2 los cambios se limitaron al laboratorio y a la documentación. Se conserva la reducción de lecturas de sesión GPS de V1 obtenida en R1.

El lote v3 de cinco posiciones con mayor espera de pool en cada fase sincronizada registró 70 operaciones SQL, incluidas seis lecturas de la sesión efectiva y diez operaciones sobre la sesión programada. El camino de recepción mixta confirma que la sesión se consulta antes del recorrido de posiciones y vuelve a consultarse dentro de él. La ventana sin conectividad hace un `INSERT … ON CONFLICT DO NOTHING` y un `SELECT` por posición. Reducir trabajo repetido dentro de la misma transacción es una opción acotada para perfilar con 25 dispositivos. El beneficio y las validaciones por evento quedan por demostrar antes de cambiar la recepción. [Datos por solicitud](../../output/spec06-w6-r2/remaining.json) · [Recepción mixta](../../apps/api/src/gps-event-service.ts#L471).

Los 60 min nominales se distribuyeron en dos pares. Dentro de cada fase la diferencia entre el reloj monotónico y el de pared fue ≤ 0,002 s y el mayor hueco de muestreo fue de 17,03 s. Los archivos de evidencia permiten reproducir la comparación sin interpretar los dos pares como una única prueba continua.

## Crecimiento

Las fases de 50 dispositivos conciliaron **500 de 500 posiciones cada una**, a 0,833 posiciones/s programadas. El p95 del intento HTTP que obtuvo ACK fue de 1,15 s con envíos distribuidos y 4,67 s con envíos sincronizados, dentro del objetivo de 5 s. El p95 de oferta a entrega fue de 1,17 s y 8,19 s respectivamente. La variante sincronizada registró 44 reintentos GPS y hasta 60 solicitudes esperando pool en una de 38 muestras. El muestreo observó contención en ráfaga y recuperación entre envíos. Hubo nueve HTTP 500 cartográficos con envíos distribuidos y cinco con envíos sincronizados.

El worker cerró cada fase con 50 trabajos `DONE` y cero posiciones sin escanear. El máximo de cola fue de 11 trabajos en la variante distribuida y 50 en la sincronizada. Drenaron 60,28 s y 10,06 s después de sus ventanas de carga, respectivamente. El objetivo del intento HTTP y la recuperación se verificaron. Los reintentos, la demora hasta recibir el ACK sincronizado y los errores de mapa siguen siendo límites para usar esta escala fuera del laboratorio.

## Estrés informativo

A 100 dispositivos distribuidos se conciliaron **1.000 de 1.000 posiciones**, con ACK p95 de **1,62 s**. Se completaron 100 trabajos y la cola drenó **437,08 s** después de la ventana. La variante sincronizada inicial solo obtuvo ACK para **536 de 1.000 posiciones**. Las 536 se conciliaron en PostgreSQL y el worker completó los 72 contextos que recibieron posiciones. El cierre conservó cero posiciones aceptadas sin escanear. Los otros 28 contextos quedaron sin trabajo y el arnés agotó su ventana de drenaje de 12 min. El ACK p95 de los intentos exitosos fue de **10,02 s** y el p95 de oferta a entrega fue de **23,83 s** entre los lotes confirmados. Se registraron 376 HTTP 500 de GPS y 29 del mapa. El límite de la prueba de entrega y la contención en ráfaga quedan documentados por separado del umbral de promoción nominal.

En la repetición sincronizada con backoff se conciliaron **1.000 de 1.000 posiciones**, a 1,667 posiciones/s durante la ventana, y terminaron los 100 trabajos. El ACK de 200 lotes tuvo p50 de 5,39 s, p95 de **9,17 s** y p99 de 10,33 s. El p95 de oferta a entrega subió a **53,89 s** al recuperar los lotes pendientes. Hubo 543 solicitudes HTTP GPS, incluidas 342 respuestas 500 reintentadas. El mapa registró 41 HTTP 500. Se observaron hasta 110 solicitudes esperando pool y siete conexiones PostgreSQL. El p95 fue 8,46 s en el API, 6,76 s en espera de pool, 1,96 s en SQL y 0,38 s en commit. Las medias de CPU de API y worker fueron 2,95 % y 0,18 % de un núcleo. PostGIS alcanzó 99,85 % en el muestreo. Los máximos de memoria fueron 364,1 MiB para API, 66,0 MiB para el worker y 150,6 MiB para PostGIS. Quedaron cero posiciones sin escanear. La cola alcanzó 97 trabajos, con 560,82 s de antigüedad máxima y **276,37 s** de drenaje después de la ventana. [Evidencia de repetición](../../output/spec06-w6-r2/recheck.json).

## Latencia y throughput de carga regular

El ACK mide desde que se despacha el intento HTTP exitoso hasta recibir su cuerpo. Oferta a entrega incluye la espera del generador y los reintentos, y se calcula entre lotes que obtuvieron ACK. Se usan p95 a partir de 20 observaciones y p99 a partir de 100. La tasa de lotes programados excluye los reenvíos. La tasa HTTP incluye intentos y reenvíos sobre el tiempo de la ventana. Los objetivos son técnicos de laboratorio.

| Dispositivos · envío · worker | Ofrecidas / aceptadas / persistidas | ACK n | ACK p50 / p95 / p99 (s) | Generador p95 (s) | Oferta a entrega p95 (s) | Posiciones con ACK/s | Lotes programados/s | HTTP GPS/s (intentos) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 25 · distribuido · apagado | 375 / 375 / 375 | 75 | 0,30 / 1,72 / — | 0,02 | 1,72 | 0,417 | 0,083 | 0,084 (76) |
| 25 · distribuido · activo | 375 / 375 / 375 | 75 | 0,34 / 0,53 / — | 0,01 | 0,59 | 0,417 | 0,083 | 0,084 (76) |
| 25 · sincronizado · activo | 375 / 375 / 375 | 75 | 1,93 / 3,79 / — | 0,06 | 5,45 | 0,417 | 0,083 | 0,098 (88) |
| 25 · sincronizado · apagado | 375 / 375 / 375 | 75 | 2,55 / 3,91 / — | 0,05 | 3,96 | 0,417 | 0,083 | 0,084 (76) |
| 50 · distribuido · activo | 500 / 500 / 500 | 100 | 0,28 / 1,15 / 1,99 | 0,01 | 1,17 | 0,833 | 0,167 | 0,170 (102) |
| 50 · sincronizado · activo | 500 / 500 / 500 | 100 | 2,44 / 4,67 / 5,04 | 0,07 | 8,19 | 0,833 | 0,167 | 0,242 (145) |
| 100 · distribuido · activo | 1000 / 1000 / 1000 | 200 | 0,86 / 1,62 / 3,59 | 0,01 | 1,90 | 1,667 | 0,333 | 0,340 (204) |
| 100 · sincronizado · activo | 1000 / 536 / 536 | 108 | 7,31 / 10,02 / 10,58 | 0,08 | 23,83 | 0,893 | 0,333 | 0,808 (485) |

## Pool, SQL, commit y recursos

Los tiempos del servidor, pool, SQL y commit salen de las trazas por solicitud. La espera del pool acumula las adquisiciones de una misma solicitud. Los tiempos de etapas superpuestas se interpretan individualmente. Las conexiones y las solicitudes esperando pool son máximos observados en el muestreo. Se incluyen lecturas y escrituras durables atendidas por la misma instancia PostgreSQL.

| Fase | API p95 (s) | Pool p95 (s) | SQL p95 (s) | Commit p95 (s) | Espera API máx. (solicitudes) | Conexiones PG máx. |
| --- | --- | --- | --- | --- | --- | --- |
| 25 · distribuido · apagado | 1,72 | 0,57 | 1,59 | 0,32 | 0 | 5 |
| 25 · distribuido · activo | 0,53 | 0,13 | 0,43 | 0,10 | 0 | 6 |
| 25 · sincronizado · activo | 3,77 | 3,10 | 0,75 | 0,11 | 23 | 6 |
| 25 · sincronizado · apagado | 3,90 | 3,40 | 0,83 | 0,11 | 29 | 5 |
| 50 · distribuido · activo | 1,16 | 0,24 | 1,06 | 0,21 | 0 | 6 |
| 50 · sincronizado · activo | 4,65 | 4,05 | 0,74 | 0,07 | 60 | 6 |
| 100 · distribuido · activo | 1,80 | 0,26 | 1,46 | 0,37 | 11 | 6 |
| 100 · sincronizado · activo | 9,31 | 6,84 | 2,25 | 0,56 | 20 | 6 |

La CPU de API y worker es la media por proceso expresada como porcentaje de un núcleo. Los valores de PostGIS, RSS y conexiones son máximos de las muestras.

| Fase | API CPU media (%) | Worker CPU media (%) | PostGIS CPU máx. (%) | API RSS máx. (MiB) | Worker RSS máx. (MiB) | PostGIS RAM máx. (MiB) |
| --- | --- | --- | --- | --- | --- | --- |
| 25 · distribuido · apagado | 1,27 | — | 7,24 | 106,1 | — | 120,7 |
| 25 · distribuido · activo | 1,04 | 0,16 | 24,64 | 118,2 | 65,1 | 137,5 |
| 25 · sincronizado · activo | 1,31 | 0,15 | 35,45 | 155,7 | 61,7 | 137,6 |
| 25 · sincronizado · apagado | 1,13 | — | 87,17 | 166,6 | — | 128,6 |
| 50 · distribuido · activo | 1,97 | 0,13 | 54,58 | 193,5 | 65,9 | 148,3 |
| 50 · sincronizado · activo | 2,18 | 0,20 | 50,16 | 242,0 | 66,9 | 155,6 |
| 100 · distribuido · activo | 2,35 | 0,19 | 93,15 | 230,1 | 65,9 | 159,5 |
| 100 · sincronizado · activo | 1,14 | 0,11 | 98,63 | 245,9 | 66,2 | 159,0 |

## Consultas cartográficas

Los tiempos incluyen el intento HTTP completo. Se indica p95 a partir de 20 observaciones y el máximo con muestras menores. Un error de catálogo puede cortar la paginación solicitada por el supervisor.

| Fase | Catálogo (s) | Recorrido (s) | Visitas adicionales (s) | Cumplimiento (s) | HTTP mapa fallidos / total | Errores de fase |
| --- | --- | --- | --- | --- | --- | --- |
| 25 · distribuido · apagado | 3,22 máx. | 3,02 | 2,11 | 2,83 | 2/140 | 1 × `catalog_500`, 1 × `preview_500` |
| 25 · distribuido · activo | 0,24 máx. | 0,62 | 0,42 | 0,52 | 0/141 | — |
| 25 · sincronizado · activo | 2,39 máx. | 3,81 | 2,17 | 2,30 | 8/141 | 12 × `gps_500`, 2 × `catalog_500`, 3 × `preview_500`, 1 × `commercial_500`, 2 × `compliance_500` |
| 25 · sincronizado · apagado | 2,83 máx. | 3,67 | 1,07 | 0,89 | 3/141 | 2 × `catalog_500`, 1 × `preview_500` |
| 50 · distribuido · activo | 0,58 | 3,54 | 3,01 | 3,18 | 9/170 | 1 × `gps_500`, 4 × `preview_500`, 3 × `compliance_500`, 2 × `commercial_500` |
| 50 · sincronizado · activo | 2,71 | 4,76 | 1,12 | 1,37 | 5/170 | 44 × `gps_500`, 5 × `preview_500` |
| 100 · distribuido · activo | 0,54 | 3,99 | 3,26 | 3,44 | 12/200 | 3 × `gps_500`, 3 × `compliance_500`, 4 × `commercial_500`, 5 × `preview_500` |
| 100 · sincronizado · activo | 2,61 máx. | 3,98 | 2,98 | 3,34 | 29/168 | 92 × `GPS 500 internal_error 500 !== 200 `, 376 × `gps_500`, 11 × `preview_500`, 4 × `catalog_500`, 6 × `commercial_500`, 8 × `compliance_500` |

## Cola comercial

Con el worker apagado, las posiciones quedan disponibles para un escaneo posterior. Con el worker activo, el resultado de la cola distingue un trabajo completado de una visita que obtuvo los 600 s acumulados. Las fases de 10 min generan hasta 540 s entre la primera y la última captura por dispositivo. Las métricas de cola no incluyen el efecto de conectividad real ni de almacenamiento móvil.

| Fase | Posiciones sin escanear al cierre | Cola máx. | Antigüedad máx. (s) | Trabajos DONE / esperados | Visitas verificadas | Drenaje después de ventana (s) | Reintentos GPS |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 25 · distribuido · apagado | 375 | — | — | — | — | — | 0 |
| 25 · distribuido · activo | 0 | 6 | 56,73 | 25/25 | 25 | 55,27 | 0 |
| 25 · sincronizado · activo | 0 | 25 | 188,32 | 25/25 | 25 | 0,03 | 12 |
| 25 · sincronizado · apagado | 375 | — | — | — | — | — | 0 |
| 50 · distribuido · activo | 0 | 11 | 63,35 | 50/50 | 0 | 60,28 | 1 |
| 50 · sincronizado · activo | 0 | 50 | 300,93 | 50/50 | 0 | 10,06 | 44 |
| 100 · distribuido · activo | 0 | 97 | 520,93 | 100/100 | 0 | 437,08 | 3 |
| 100 · sincronizado · activo | 0 | 61 | 375,60 | 72/100 | 0 | 723,20 límite | 284 |


## Reconexiones y ráfagas

Las nueve primeras fases usaron lotes con capturas separadas por 60 s y un grupo de control que transmitió durante la ráfaga. Las ventanas de desconexión se simularon en los timestamps. Los tiempos de ACK y drenaje se midieron de forma real contra PostGIS. Se verificaron ID, dispositivo, fecha de captura y evidencia de reloj en las filas persistidas. Los ACK y las visitas verificadas bajo la regla de 600 s se muestran por grupo. El drenaje se mide después de los primeros 20 s o del fin de las solicitudes si es posterior. El guion indica que no se completó la confirmación o que el tamaño de muestra no permite el percentil.

| GPS desconectados | Minutos acumulados | Posiciones recuperadas / esperadas | Controles recibidos / esperados | ACK reconexión p50 / p95 / p99 (s) | Oferta a último ACK (s) | Drenaje tras ventana (s) | Trabajos DONE / esperados | Visitas verificadas |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 5 | 5 | 25/25 | 100/100 | 0,61 / — / — | 2,72 | 170,63 | 25/25 | 0 |
| 5 | 15 | 75/75 | 100/100 | 1,73 / — / — | 4,17 | 175,61 | 25/25 | 5 |
| 5 | 30 | 150/150 | 100/100 | 3,40 / — / — | 5,84 | 175,55 | 25/25 | 5 |
| 10 | 5 | 50/50 | 75/75 | 0,79 / — / — | 3,20 | 175,60 | 25/25 | 0 |
| 10 | 15 | 150/150 | 75/75 | 2,11 / — / — | 5,18 | 175,64 | 25/25 | 10 |
| 10 | 30 | 300/300 | 75/75 | 3,78 / — / — | — | 180,74 | 25/25 | 10 |
| 25 | 5 | 125/125 | 15/15 | 2,10 / 3,22 / — | 3,34 | 185,54 | 28/28 | 0 |
| 25 | 15 | 375/375 | 15/15 | 2,39 / 5,86 / — | 13,97 | 195,59 | 28/28 | 25 |
| 25 | 30 | 450/750 | 15/15 | 4,51 / — / — | — | 240,79 límite | 18/28 | 15 |

El primer ensayo de 10 dispositivos durante 30 min persistió las 300 posiciones acumuladas y las 75 de control. La comprobación del recibo repetido se interrumpió al recibir HTTP 500. En el máximo de 25 durante 30 min, el límite inicial de tres intentos dejó **300 posiciones sin ACK**. Se conciliaron las **450 posiciones acumuladas aceptadas** y las 15 de control. Los 18 trabajos de los dispositivos que entregaron posiciones terminaron y el cierre encontró cero posiciones persistidas sin escanear. Quedaron 10 dispositivos sin entrega ni un trabajo que el worker pudiera evaluar. Los campos de recuperación del primer arnés excluyen el lote cuyo último reenvío falló. La tabla usa el total confirmado por PostgreSQL y omite el tiempo hasta el último ACK de esos dos cruces.

| GPS · minutos | ACK controles p50 (s) | ACK controles máx. (s) | Cola máx. | Antigüedad máx. (s) | Reintentos GPS | Recibos idénticos tras reenvío | Errores |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 5 · 5 | 0,37 | 0,52 | 25 | 174,17 | 0 | 1 | — |
| 5 · 15 | 1,67 | 1,99 | 25 | 174,68 | 0 | 1 | — |
| 5 · 30 | 2,46 | 3,14 | 25 | 165,94 | 6 | 1 | 6 × `gps_500` |
| 10 · 5 | 0,50 | 0,78 | 25 | 174,22 | 0 | 1 | — |
| 10 · 15 | 2,56 | 2,80 | 25 | 169,71 | 3 | 1 | 3 × `gps_500` |
| 10 · 30 | 2,30 | 2,70 | 25 | 164,75 | 13 | 0 | 1 × `GPS 500 internal_error 500 !== 200 `, 14 × `gps_500` |
| 25 · 5 | 0,54 | 0,65 | 28 | 189,24 | 0 | 1 | — |
| 25 · 15 | 0,27 | 0,27 | 28 | 176,98 | 23 | 1 | 23 × `gps_500` |
| 25 · 30 | 1,52 | 1,63 | 18 | 118,53 | 35 | 0 | 11 × `GPS 500 internal_error 500 !== 200 `, 46 × `gps_500` |


### Confirmación de los cruces de 30 min

La repetición usó el arnés de `98c065780ff37e6b1ed57f874cb0b20f1f536770`, con hasta seis intentos HTTP y el backoff también en la comprobación del ACK perdido. Conservó el tamaño de lote, los mismos IDs para los reintentos y los límites de API y worker. Completó los dos cruces pendientes. En el mayor, el ACK repetido resultó idéntico al original después de cuatro reintentos de ese reenvío. El último ACK llegó a los **74,59 s** desde la oferta. Después del cierre de solicitudes, el worker tardó **140,48 s** en terminar los 28 trabajos, con 25 visitas verificadas. Los 15 eventos de control se recibieron con un ACK máximo de 1,69 s durante la ráfaga.

| GPS desconectados | Minutos acumulados | Posiciones recuperadas / esperadas | Controles recibidos / esperados | ACK reconexión p50 / p95 / p99 (s) | Oferta a último ACK (s) | Drenaje tras ventana (s) | Trabajos DONE / esperados | Visitas verificadas |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 10 | 30 | 300/300 | 75/75 | 6,85 / — / — | 17,28 | 180,72 | 25/25 | 10 |
| 25 | 30 | 750/750 | 15/15 | 3,77 / 4,33 / — | 74,59 | 140,48 | 28/28 | 25 |

| GPS · minutos | ACK controles p50 (s) | ACK controles máx. (s) | Cola máx. | Antigüedad máx. (s) | Reintentos GPS | Recibos idénticos tras reenvío | Errores |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 10 · 30 | 6,21 | 8,32 | 25 | 143,37 | 21 + 0 | 1 | 21 × `gps_500`, 1 × `commercial_500`, 1 × `preview_500`, 1 × `catalog_500` |
| 25 · 30 | 1,58 | 1,69 | 28 | 157,10 | 50 + 4 | 1 | 54 × `gps_500` |

En el conjunto de los nueve cruces confirmados, se conciliaron **2.000 de 2.000 posiciones acumuladas** y **570 de 570 posiciones de control**, con sus horas de captura y nueve recibos idénticos tras el reenvío. Cada cruce de 15 o 30 min verificó una visita por dispositivo reconectado. Se mantuvo el seguimiento de control durante el reenvío. La entrega de la ráfaga máxima quedó demostrada con reintentos, después de que el primer ensayo agotara tres intentos. [Matriz original](../../output/spec06-w6-r2/remaining.json) · [Repeticiones acotadas](../../output/spec06-w6-r2/recheck.json).

Entre las reconexiones y sus repeticiones, la mayor CPU media de API fue 8,57 % de un núcleo y la del worker 0,29 %. Los máximos de RSS fueron 364,1 y 63,2 MiB, respectivamente. PostGIS alcanzó 101,27 % de CPU y 144,6 MiB de memoria en el muestreo, con hasta siete conexiones. Los mayores p95 por fase fueron 5,99 s de espera de pool, 4,15 s de SQL y 0,46 s de commit.


## Preparación visual y comercial

**W7-A · Mejoras visuales `BLOCKED`.** Con GPS y consultas de mapa activos, el p95 del ACK con worker apagado fue de 3,91 s al sincronizar los 25 dispositivos. Se observaron tres HTTP 500 del mapa en esa fase y dos con envíos distribuidos. La cobertura funcional previa de clientes, rutas, pines, clustering, geozonas, candidatos KMZ y permisos se conserva.

**W7-B · Automatización comercial `BLOCKED`.** Con worker activo, el p95 sincronizado fue de 3,79 s y el de oferta a entrega fue de 5,45 s. Sigue pendiente la calibración física autorizada. La regla permanece en 600 s acumulados dentro de la ventana comercial autorizada, con los radios y la precisión vigentes. Los resultados sintéticos verifican la evaluación, el drenaje y la conciliación en el laboratorio.

La referencia para repetir la prueba de capacidad es **25 dispositivos, tres supervisores y 650 sedes**. El ensayo observó el objetivo de ACK con envíos distribuidos. Las ráfagas ordinarias sincronizadas y los errores cartográficos impiden recomendar 25 dispositivos como capacidad operativa aprobada. La flota real es inferior a ese límite. La capacidad aprobada y la cadencia de las APK instaladas quedan pendientes de verificación.

## Regresiones y aislamiento

Se preservan recuperación supervisada 0044, backup y restauración, rollback de imagen, estabilidad de 120 min, GPS e idempotencia, resiliencia del worker, observabilidad, catálogo multisedes, clientes y KMZ, visitas programadas y adicionales, clustering, geozonas, contexto comercial, recorridos extensos y seguridad/RBAC. W6-R1 registró 7.201,928 s continuos y 12.210 posiciones conciliadas. Se reutiliza esa evidencia porque los cambios de R2 se limitaron al arnés, los scripts de laboratorio y la documentación. R2 verificó OpenAPI, sintaxis y formato del arnés, tres pruebas del validador de continuidad y las integraciones PostGIS de catálogo y visitas adicionales, con 76 y 27 comprobaciones respectivamente. [Evidencia funcional y soak R1](w6-r1-lab-report.md) · [Recuperación y rollback](w6-recovery-and-rollback.md).

La ejecución usó un worktree de la rama indicada, tráfico de loopback, dispositivos y sedes sintéticos y bases PostGIS desechables. Los registros de Windows acreditan la liberación de las solicitudes de energía, cero suspensiones durante las ejecuciones medidas y el mismo plan de energía. [Primer par](../../output/spec06-w6-r2/all-windows.json) · [Matriz restante](../../output/spec06-w6-r2/remaining-windows.json) · [Repeticiones](../../output/spec06-w6-r2/recheck-windows.json).

## Estados de cierre

La matriz inicial registró 6.306 posiciones aceptadas y persistidas de las 7.070 ofrecidas. Los 764 eventos sin ACK se concentraron en dos fases agotadas bajo el límite inicial de intentos. Los resultados de los 17 escenarios, tomando la repetición acotada para las tres comprobaciones pendientes, conciliaron **7.070 de 7.070 posiciones** con captura preservada, **17 recibos idénticos** tras reenviar el lote y **ocho eventos reconocidos como duplicados** al reempaquetarlos. Cerraron **584 de 584 trabajos comerciales** de los casos confirmados, con cero fallos terminales y cero posiciones sin escanear con el worker activo. Las tablas conservan las latencias y fallas de la primera ejecución.

| Comprobación | Estado | Evidencia |
| --- | --- | --- |
| `GPS_60S_CONFIGURATION` | `VERIFIED_CODE_CONFIG` | 60 s de captura corporativa, 60 s de referencia en personal mediante política y 300 s de sincronización inicial. |
| `NOMINAL_25_DEVICES` | `PARTIAL` | Los dos repartos temporales cumplieron 2 s. Las fases sincronizadas superaron el objetivo. |
| `GROWTH_50_DEVICES` | `PASS_LAB` | El p95 de ACK del intento HTTP exitoso cumplió 5 s en ambas variantes y el backlog se recuperó. Oferta a entrega sincronizada de 8,19 s y errores cartográficos pendientes. |
| `STRESS_100_DEVICES` | `INFORMATIVE` | Entrega incompleta en el primer sincronizado. Integridad y drenaje verificados con seis intentos. Latencia informativa. |
| `GPS_ACK_NOMINAL` | `FAIL_LAB` | Con worker apagado, p95 de 1,72 s distribuido y 3,91 s sincronizado frente a 2 s. |
| `GPS_ACK_WITH_WORKER` | `FAIL_LAB` | El incremento relativo observado quedó dentro de +10 % en ambos pares. El p95 absoluto sincronizado fue de 3,79 s. |
| `RECONNECTION_BURST_RECOVERY` | `PASS_LAB` | Nueve cruces completos tras repeticiones acotadas. Máximo de 750 posiciones recuperadas y 15 de control. |
| `GPS_DATA_INTEGRITY` | `PASS_LAB` | Cero pérdida de posiciones aceptadas o duplicados persistidos. Coincidieron dispositivo, ID y fecha de captura. Entrega completa confirmada tras repeticiones. |
| `COMMERCIAL_JOB_INTEGRITY` | `PASS_LAB` | 584 trabajos completados en los escenarios confirmados, con cero fallos terminales. |
| `VISUAL_RELEASE_READINESS` | `BLOCKED` | ACK sincronizado de 3,91 s con worker apagado y HTTP 500 de las consultas del mapa. |
| `COMMERCIAL_RELEASE_READINESS` | `BLOCKED` | ACK sincronizado de 3,79 s con worker activo y calibración comercial de campo pendiente. |
| `COMMERCIAL_FIELD_CALIBRATION` | `PENDING_FIELD` | Calibración física autorizada pendiente. Regla de 600 s acumulados vigente. |
| `REGRESSION_VALIDATION` | `PASS_LAB` | Evidencia funcional W6-R1 preservada. Validaciones focalizadas e integraciones PostGIS verificadas en R2. |
| `OPERATIONAL_ISOLATION` | `PASS_LAB` | PostGIS desechable, loopback y configuración sintética. Recursos temporales liberados. |

W7 requiere autorización explícita.

```text
STAGING_DEPLOYMENT_AUTHORIZED=NO
PRODUCTION_DEPLOYMENT_AUTHORIZED=NO
OPERATIONAL_WORKER_ENABLED=NO
```
