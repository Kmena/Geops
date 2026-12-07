# W7-A · Ensayo continuo de 120 minutos

**`SOAK_120_MIN_CONTINUOUS=NOT_RUN`.** No se inició el ensayo de staging. Las lecturas de salud y el muestreo corto del host no miden estabilidad bajo carga.

| Métrica de referencia | W6-R5, laboratorio |
| --- | --- |
| Ventana continua | 7.203,57 s, 25 dispositivos y worker apagado |
| ACK p95 | 5,06 s global. Primera hora 5,64 s y segunda 1,02 s. |
| Mapa y GPS | 0 HTTP 500 y 4 HTTP 503 del mapa en 1.098 lecturas. 26 HTTP 500 GPS recuperados por reenvío. |
| Integridad | 3.000/3.000 posiciones y 600/600 recibos durables. |
| Sincronización WAL | 101,68 ms de media en la primera hora y 18,45 ms en la segunda. |

Para evaluar W7-A se exige una única ventana monotónica de al menos 7.200 s, con el generador verificado, API y PostGIS reales, tres supervisores, 25 equipos, worker apagado y conciliación de las 3.000 posiciones. La evidencia debe incluir todos los intentos, disponibilidad, continuidad y reinicios, OOM, WAL, backlog y presión de recursos. [Ensayo de referencia W6-R5](../../output/spec06-w6-r5/candidate-stability.json).
