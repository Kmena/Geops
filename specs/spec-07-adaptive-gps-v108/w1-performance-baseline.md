# W1-G — baseline de rendimiento integrado

## Referencia anterior

SPEC-06 W6-R2 (`18ebe13b`, [reporte](../spec-06-map-ux-commercial-visualization/w6-r2-lab-report.md)) midió 25 dispositivos con 300 s entre envíos, tres supervisores sintéticos, API/PostGIS real de laboratorio: ACK p95 1,72 s distribuido sin worker; 3,91 s sincronizado sin worker; 3,79 s sincronizado con worker. La espera de pool dominó. Recuperó 750/750 posiciones acumuladas en la repetición de reconexión; hubo HTTP 500 cartográficos y gates W7 bloqueados. No son resultados de W1 ni prueba de capacidad operativa.

## Muestra W1

Ejecutar el mismo arnés de cargas firmado en base integrada y PostGIS **descartable**, con cuatro casos de 25 dispositivos (distribuido/sincronizado × worker activo/apagado) y una recuperación de 750 acumuladas. Para limitar duración de W1, una ventana de un ciclo de 300 s por caso conserva el intervalo y todos los 25 desfases; esto produce menos lotes que W6-R2 de 900 s y por ello los p95 no son directamente equivalentes. Mantener `capture_s=60`, `sync_s=300` en el arnés; W1 no implanta 600 s. Registrar p50/p95/p99, pool, transacciones, HTTP, IDs/timestamps, duplicados, reintentos, CPU/RSS, conexiones y tiempo de drenaje. No declarar PASS operativo ni cerrar SPEC06 W6-R3 por una muestra corta.

**Ejecución:** `GEOPS_W1_SAMPLE_SECONDS=300` con `scripts/run-spec06-w6-load.ps1 -CapacityPlan recheck -CapacityCases nominal-25-distributed-off,nominal-25-distributed-on,nominal-25-synchronized-off,nominal-25-synchronized-on,reconnection-25-30`. El arnés conserva 900 s por defecto y escribe W1 en `output/spec07-w1-results/performance/recheck.json`; los archivos históricos W6-R2 siguen intactos. La fase de reconexión se ejecutó primero por el orden del arnés, seguida de los cuatro nominales.

## Reconexión 25 × 30

| Medida | W1 integrado | W6-R2 recheck histórico |
|---|---:|---:|
| Posiciones ofrecidas / aceptadas / persistidas | 765 / 765 / 765 | 765 / 765 / 765 |
| Pendientes recuperadas | 750 / 750 | 750 / 750 |
| ACK p95 | 8,24 s | 4,33 s |
| Espera pool p95 | 3,24 s | 2,57 s |
| GPS HTTP 500 recuperados | 49 | 54 |
| Tiempo de recuperación | 45,82 s | 74,59 s |
| Drenaje comercial | 180,67 s, completo | 140,48 s, completo |

La segunda corrida limpia produjo esta fila de reconexión sin suspensión (hueco máximo de recursos 17,6 s). La diferencia de ACK/pool frente al W6-R2 histórico es desfavorable y no se oculta. El tipo de error HTTP 500 ya existía y todos los IDs se recuperaron. El control SPEC-06 contemporáneo de abajo permite atribuir mejor la diferencia. Los problemas ACK/pool/HTTP siguen abiertos para SPEC06 W6-R3.

## Nominales de 25 dispositivos

Las cuatro filas proceden de la segunda matriz limpia, sin pausas ni sesión caducada.

| Fase | Ofrecidas/aceptadas/persistidas | ACK p50/p95 | Pool p95 | HTTP fallidos | Worker/drenaje |
|---|---:|---:|---:|---:|---|
| Distribuido, worker apagado | 120/120/120 | 0,377/0,484 s | 0,143 s | 0 | apagado; pendientes comerciales esperados |
| Distribuido, worker activo | 120/120/120 | 0,383/0,631 s | 0,198 s | 0 | 25/25 DONE; drenaje 55,24 s |
| Sincronizado, worker activo | 120/120/120 | 1,967/3,147 s | 2,730 s | 9 (4 GPS 500, 5 mapa 500) | 25/25 DONE; drenaje 0,024 s |
| Sincronizado, worker apagado | 120/120/120 | 2,540/3,653 s | 3,087 s | 0 | apagado; pendientes comerciales esperados |

El p99 de ACK no se estima en estos casos porque el arnés registró 25 muestras por fase. Los 120 puntos de W1 no equivalen a los 375 de la ventana histórica de 900 s. La ingesta `POSITION` de `gps-event-service.ts` coincide con SPEC-06; el único diff del servicio es la interpretación diagnóstica de `MISSED_START` de sesión. Esto acota una causa de código para variación de latencia, sin convertir el ensayo corto en prueba de capacidad operativa.

Windows registró evento Kernel-Power 42/107 de suspensión/reanudación durante el drenaje del nominal distribuido con worker. El arnés midió `drain_s=10951,88` y `drained=false` pese a que el último tick posterior registró 25/25 trabajos DONE y backlog GPS 0; esos dos valores de drenaje son **inválidos**. Se inició un helper temporal `SetThreadExecutionState` para prevenir otra suspensión durante el resto del ensayo, sin modificar la configuración permanente.

La primera matriz completa se conserva como `output/spec07-w1-results/performance/interrupted.json`: cinco fases, todas las posiciones GPS persistidas, pero el hueco de 10 911 s caducó la sesión administrativa. Las dos fases sincronizadas posteriores muestran respuestas 401 del mapa; no son comparables. La segunda matriz se ejecutó en DB nueva con el helper de vigilia activo y se usa como resultado W1.

La segunda matriz terminó `complete=true`, exit 0, cinco fases, huecos máximos de muestreo 17,2–17,6 s y delta pared/monotónico <1 ms. Conciliación exacta: **1 245/1 245** posiciones ofrecidas, aceptadas y persistidas; el arnés comparó cada `event_id`, dispositivo, `captured_at` y evidencia de tiempo. No hubo IDs perdidos ni filas duplicadas. En reconexión hubo 49 reintentos efectivos por GPS 500, todos recuperados; el sincronizado con worker tuvo cuatro reintentos GPS 500 y cinco lecturas de mapa 500. Son clases ya presentes en W6-R2. Las fases distribuidas y el sincronizado sin worker tuvieron 0 errores.

| Fase | SQL p95 | Commit p95 | CPU API media | RSS API máx. | CPU PostGIS máx. | RAM PostGIS máx. | Conexiones PG máx. |
|---|---:|---:|---:|---:|---:|---:|---:|
| Reconexión 25 × 30 | 5,282 s | 0,616 s | 8,69 % | 443,3 MiB | 104,07 % | 137,5 MiB | 6 |
| Distribuido apagado | 0,364 s | 0,126 s | 1,28 % | 132,3 MiB | 25,46 % | 126,0 MiB | 5 |
| Distribuido activo | 0,507 s | 0,110 s | 1,15 % | 132,0 MiB | 8,04 % | 136,5 MiB | 6 |
| Sincronizado activo | 0,726 s | 0,045 s | 1,27 % | 179,3 MiB | 35,53 % | 137,0 MiB | 6 |
| Sincronizado apagado | 0,764 s | 0,047 s | 1,31 % | 179,0 MiB | 43,57 % | 131,3 MiB | 5 |

El worker activo tuvo CPU media 0,11–0,18 % y RSS máximo 59,0–61,7 MiB. El p99 de ACK/pool queda `null` en el arnés porque cada fase nominal tomó solo 25 lotes y la reconexión 28; se informa p50/p95 y máximo en el JSON, sin inventar un percentil extremo. La comparación con W6-R2 de 900 s es orientativa. SPEC06 W6-R3 y la calibración de campo permanecen abiertos.

## Control SPEC-06 en el mismo host

Se extrajo SPEC-06 `18ebe13bda2c0af489cf0f76e0ea0a6cc16c60d2` sin modificar su rama y se ejecutó `scripts/run-spec06-w6-load.ps1 -CapacityPlan recheck -CapacityCases reconnection-25-30` en otra base nueva, con el mismo límite PostGIS de 1 CPU/1 GiB, Node 24 y host despierto. El primer intento falló antes de fixtures porque el archivo aún no tenía compilado `@geops/api-contracts`; tras compilar ese paquete, la repetición terminó exit 0 y se guardó en `output/spec07-w1-results/performance/spec06-control.json`.

| Reconexión 25 × 30 | Integrado W1 | SPEC-06 mismo host |
|---|---:|---:|
| Ofrecidas / aceptadas / persistidas | 765 / 765 / 765 | 765 / 765 / 765 |
| Recuperadas | 750 / 750 | 750 / 750 |
| ACK p95 | 8,24 s | 10,65 s |
| Pool p95 | 3,24 s | 7,22 s |
| GPS 500 recuperados | 49 | 41 (+1 mapa 500) |
| Recuperación | 45,82 s | 30,54 s |
| Drenaje comercial | 180,67 s | 185,75 s |

Ambas corridas tuvieron 0 posiciones perdidas, 0 duplicados persistidos y timestamps conciliados. En este control el ACK p95 integrado fue 22,7 % menor y la espera de pool 55,1 % menor que SPEC-06; no se reproduce una penalización nueva de ingesta. La recuperación W1 tardó más y hubo más reintentos, por lo que el control no certifica capacidad operativa ni sustituye W6-R3. La mejora de latencia respecto al control es evidencia de laboratorio, no promesa para dispositivos físicos.

Para acotar el p95 distribuido con worker (0,631 s en W1 frente a 0,53 s en el W6-R2 histórico de 900 s), se ejecutó un segundo control SPEC-06 en el mismo host, con idéntica ventana de 300 s, 25 dispositivos, worker activo y base nueva. Solo se copió al archivo fuente el cambio del arnés que permite 300 s y dirige la salida W1; el código de aplicación SPEC-06 permaneció en `18ebe13b`. La corrida terminó exit 0, `complete=true`, hueco máximo de recursos 17,67 s y delta pared/monotónico <1 ms. Evidencia: `output/spec07-w1-results/performance/spec06-distributed-control.json` y `output/spec07-w1-results/integrated/spec06-distributed-control.log`.

| Distribuido, worker activo | Integrado W1 | SPEC-06 mismo host |
|---|---:|---:|
| Ofrecidas / aceptadas / persistidas | 120 / 120 / 120 | 120 / 120 / 120 |
| ACK p50 / p95 | 0,383 / 0,631 s | 1,762 / 4,599 s |
| Pool p95 | 0,198 s | 1,993 s |
| Errores HTTP auxiliares | 0 | 15: preview, catálogo, cumplimiento y comercial 500 |
| Worker / drenaje | 25/25 DONE, 55,24 s | drenaje completo, 55,21 s |
| Integridad / duplicados persistidos | completa / 0 | completa / 0 |

El control no reproduce la pequeña desventaja aparente frente al histórico: el ACK p95 W1 fue 86,3 % menor que SPEC-06 en esta pareja de corridas. La variación entre corridas es grande y SPEC-06 tuvo 15 respuestas 500 auxiliares; estas mediciones no prueban que el código integrado mejore latencia de forma estable. Sí apoyan el criterio W1 de ausencia de regresión nueva reproducible. Los 500 auxiliares y el p95 histórico elevado siguen abiertos en SPEC06 W6-R3.
