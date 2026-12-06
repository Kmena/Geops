# W2-J — rendimiento del almacenamiento

Mediciones en contenedor JDK 17 sobre filesystem montado en Windows; latencias de `fsync` con variabilidad del host. El legado reescribe toda la cola en cada anexo; v2 anexa un frame cifrado y compacta por umbral. Muestras independientes, no benchmark pareado en dispositivo.

| Arquitectura/cola | Escrituras | p50 | p95 | p99 |
|---|---:|---:|---:|---:|
| v1 monolítica, 1 000 | 25 | 238 ms | 878 ms | 973 ms |
| v2 diario, 1 000 | 100 | 570 ms | 986 ms | 1 058 ms |
| v1 monolítica, 9 000 | 25 | 1 956 ms | 3 062 ms | 3 483 ms |
| v2 diario, 10 000 | 100 | 193 ms | 887 ms | 953 ms |
| v2 diario, 43 200 | 100 | 366 ms | 544 ms | 672 ms |
| v2 diario, 54 000 | 100 | 400 ms | 917 ms | 1 064 ms |
| v2 diario, 54 000 aislado final | 100 | 358 ms | 756 ms | 862 ms |

A 43 200: lectura de lote 1,47 ms, reapertura 1 795 ms, compactación 7 951 ms, checkpoint 23 093 918 B (22,02 MiB). A 54 000: lectura 1,60 ms, reapertura 1 495 ms, compactación 6 367 ms, checkpoint 28 871 918 B (27,53 MiB). El pico de pools JVM informado fue 565 MiB a 54 000 (suma de pools, no RSS ni límite de heap efectivo); 86 400 agotó el heap de 512 MiB al serializar checkpoint. **Riesgo de memoria para gamas bajas y colas superiores al objetivo**, pendiente de perfilado Android. Tiempo CPU de hilo en 100 anexos: 653 ms a 43 200 y 547 ms a 54 000; no es energía ni CPU total del proceso. La amplificación exacta de bytes escritos por `fsync`, batería, captura y transmisión concurrentes, startup de app completa y Motorola Moto G06 no se midieron.

La repetición aislada de 54 000 mantuvo el mismo digest y 27,53 MiB de checkpoint, con lectura 1,42 ms, reapertura 10 501 ms y compactación 18 775 ms; terminó exit 0. El pico agregado de pools JVM informó 582 MiB. Estas diferencias de E/S dentro del mismo host impiden dar una latencia de arranque garantizada.

En 1 000, v2 midió latencia mayor que v1 en esta muestra; a 9–10 mil el comportamiento se invierte. Las corridas tienen tamaños de muestra y carga del host distintos, de modo que esos números describen el laboratorio y no una mejora garantizada en cada dispositivo.

Fuentes: `output/spec07-w2-results/storage-legacy-benchmark.log`, `storage-optimized-benchmark.log`, `storage-margin-exploratory.log`, `agent-capacity-final.log`. La corrida optimizada de 43 200 terminó con error posterior por secuencia al pasar a 54 000; el defecto se corrigió y dos corridas siguientes completaron 54 000. La compactación disparada por cuota de bytes y la concurrencia de captura/ACK pasaron en la suite Kotlin final.
