# W2-R2 — Benchmark de capacidad y memoria

## Primera corrida mixta 54.000 / heap 256 MiB

Comando de laboratorio: `gradle storageWave2Benchmark -Pw2Heap=256m -Pw2Mix=true -Pw2Sizes=54000`. Imagen local JDK 17; ningún dispositivo operativo. Mezcla sintética del arnés: 70 % LOCATION, 20 % HEALTH, 10 % diagnósticos SESSION. Resultado: exit 0, 54.000 registros y digest antes/después de reapertura `dfa60a3bf512f67650d1f1ca8eb76c99117b3663f64149cdbb86d7760ac7e58b`.

| Métrica | W2-R1 | W2-R2 corrida 1 | Criterio |
|---|---:|---:|---:|
| Heap pico muestreado, 54.000/256 | 251,5 MiB | **251,85 MiB** | ≤192 MiB: FAIL |
| Bytes cifrados antes de compactar | — | 52.700.716 | <128 MiB |
| Pico temporal de disco | 105,40 MB | 105.401.402 bytes | Medido, no sustituye prueba física |
| Compactación | — | 74.242,6 ms | Sin objetivo aprobado |
| Reapertura | — | 0,54 ms con caché del proceso | No equivale a proceso frío |
| Persistencia p50/p95/p99 | — | 23,19 / 68,18 / 156,40 ms | Ruta de muestra mixta |
| Escrituras físicas del proceso | — | 132.526.080 bytes | `/proc/self/io` |
| RSS máximo del proceso | — | 458.548 KiB | JVM/contenedor, no Android |

El cambio de verificación por flujo no produjo el margen de heap exigido en esta corrida. El arnés todavía mantiene la cola principal completa y el camino `update` copia registros. Faltan la tercera repetición comparable de 54.000, repeticiones de 100.000, 86.400, demás tamaños, cortes por bytes/reserva, concurrencia y perfil físico Moto G06. Por tanto no se declara capacidad garantizada de 100.000 ni cumplimiento de 25 %.

La segunda corrida con el mismo camino genérico marcó **249,93 MiB**; picos por fase: siembra 249,86, reapertura 248,27, compactación 249,93 y escrituras posteriores 232,57 MiB. El digest fue idéntico. El ensayo exploratorio siguiente usó una inserción acotada distinta; sus tiempos de siembra no son directamente comparables.

Un tercer ensayo exploratorio con inserción acotada y digest durante la escritura marcó **251,76 MiB**; el digest siguió idéntico. La inserción acotada no proporcionó el margen y se retiró del código final. Estos resultados demuestran que el cambio de compactación por sí solo no resuelve el objetivo; no se promueve el perfil exploratorio como capacidad productiva.

## Primera corrida mixta 100.000 / heap 512 MiB

`gradle storageWave2Benchmark -Pw2Heap=512m -Pw2Mix=true -Pw2Sizes=100000` salió 0, conservó digest `d766648d2406b51c6fb46e5b7c5458d5b2f9c150e72705997d14c34d2048007e`, rechazó el registro 100.001 por `queue_full` y no tuvo OOM. **Pico de heap 504,22 MiB**, versus 501,6 MiB W2-R1 y objetivo ≤384 MiB: **FAIL de margen**. Picos por fase: siembra 484,51, reapertura 504,22, compactación 498,91 MiB. Cifrado al final: 97.615.120 bytes; pico temporal de disco: 173.266.318 bytes; RSS máximo: 712.232 KiB; compactación 219.936,5 ms. No hubo escrituras de muestra porque la cola estaba en el límite, así que p50/p95/p99 `-1` significan **no medidos**, no latencia cero.

Estas corridas alcanzaron primero el límite de registros con esta mezcla. No ensayan el límite de bytes con payloads grandes ni el límite físico/reserva; 100.000 no queda garantizado en un Moto G06 o con otra mezcla. Faltan repeticiones y matriz total.
