# W3 — Benchmark de reducción

Fixture determinista: una observación válida/minuto durante 24 h, desplazamiento 60 m/min durante las primeras 0/2/4/8/12 h y reposo posterior. El mismo flujo se cuenta como arquitectura anterior (una posición/observación) y se clasifica con `MovementFilter`. En el código actual **se persistieron todas las posiciones**; las cifras candidatas son una proyección sombra, no ahorro real.

| Movimiento | Baseline `LOCATION` | Trayectoria candidata sombra | Reducción teórica de trayectoria | `LOCATION` real actual |
|---|---:|---:|---:|---:|
| Reposo 24 h | 1.440 | 1 | 99,93 % | 1.440 |
| 2 h | 1.440 | 121 | 91,60 % | 1.440 |
| 4 h | 1.440 | 241 | 83,26 % | 1.440 |
| 8 h | 1.440 | 481 | 66,60 % | 1.440 |
| 12 h | 1.440 | 721 | 49,93 % | 1.440 |
| Reposo offline 48 h | 2.880 | 1 | 99,97 % | 2.880 |
| Reposo offline 7 días | 10.080 | 1 | 99,99 % | 10.080 |

El fixture conserva igual número de observaciones comerciales que baseline. Reducción **real** de posiciones `LOCATION`: **0 %** para W3 actual. No se midió el delta de registros diagnósticos, bytes locales ni escrituras; el nuevo metadato puede aumentar su costo. Los payloads GPS enviados no cambiaron, así que no hay reducción de bytes de posición bajo el protocolo vigente. HTTP sigue a 300 s. No hay medición de CPU/RSS, tamaño de payload mixto ni falsos movimientos físicos. Las filas 48 h/7 días son tiempo simulado, no pruebas físicas.
