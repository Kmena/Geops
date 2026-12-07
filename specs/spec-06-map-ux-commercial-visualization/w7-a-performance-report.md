# W7-A · Rendimiento y recuperación GPS

**Estado en staging `NOT_RUN`.** El aislamiento y el rollback pendientes impidieron generar tráfico de 25 dispositivos. Las mediciones de salud de staging se registraron por separado del GPS y el mapa autenticado.

| Escenario | Carga de referencia en staging | Evidencia disponible de W6-R5 |
| --- | --- | --- |
| A · Distribuido | 25 equipos, 375 posiciones, tres supervisores | ACK p95 0,38 s, 375/375 y 0 HTTP 500/503 del mapa. |
| B · Simultáneo | 25 equipos, 375 posiciones, tres supervisores | ACK p95 1,41 s, 375/375 y 0 HTTP 500/503 del mapa. |
| C · Ráfaga | 25 equipos y 125 posiciones con mapa abierto | Chromium final con ACK p95 4,10 s, 125/125 y un HTTP 500 GPS recuperado. |
| D · Pérdida de ACK | Reenvío de 375 posiciones | 375/375, posiciones y tiempos originales conservados, cero duplicados indebidos. |
| E · Reconexión | 60 minutos acumulados en 25 equipos. Conciliar 1.500 posiciones y medir primer ACK, último ACK y recuperación del mapa. | Pendiente para W7-A. |

La configuración de referencia usa locaciones sintéticas cada 60 s, sincronización cada 300 s, tres supervisores y el worker apagado. El criterio nominal incluye ACK p95 ≤ 2 s, cero 500 inesperados, cero 503 del mapa, conciliación y backlog estable. El preflight no obtuvo métricas de WAL, GPS o pool para compararlas con W6-R5. [Matriz de W6-R5](../../output/spec06-w6-r5/candidate-nominal.json) · [Recuperación W6-R5](../../output/spec06-w6-r5/final-recovery.json) · [Ráfaga Chromium W6-R5](../../output/playwright/spec06-w6-r5/settled/load.json).
