# SPEC-06 W6-R1 · Benchmark comparativo

Ejecución sintética del 5 de diciembre de 2026. La referencia usa `1fd3ff0`. La candidata incorpora `add9334`. Cada matriz completó 40 fases y procesó 5.952 solicitudes. PostgreSQL confirmó las 16.368 posiciones nuevas informadas en los ACK. Se reconocieron 2.976 reenvíos sin persistencia duplicada. No hubo errores ni timeouts en las matrices completas. [Referencia](../../output/spec06-w6-r1/benchmark-before.json) · [Candidata](../../output/spec06-w6-r1/benchmark.json).

## Candidata

Las latencias están en segundos. Se muestran las dos repeticiones como rango. Para un dispositivo se presenta la mediana de cada fase, con cuatro solicitudes. En las demás filas se presenta el rango de p95.

| Dispositivos | A GPS | B GPS y worker | Variación B/A | C mapas espaciados | D mapas y ráfaga | C/D posiciones/s | C/D máximo esperando pool |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 0,09–0,78 | 0,09–0,70 | Muestra pequeña | 1,03–1,25 | 0,74–1,24 | 0,65–1,30 | 49 |
| 10 | 1,88–2,44 | 1,95–2,08 | −14,7 a +3,7 % | 13,85–17,39 | 13,47–15,25 | 4,72–5,44 | 56 |
| 25 | 3,54–3,87 | 3,56–4,51 | +0,5 a +16,6 % | 15,96–17,03 | 17,19–20,40 | 7,16–8,87 | 68 |
| 50 | 7,32–7,83 | 7,86–10,66 | +0,3 a +45,7 % | 18,00–19,05 | 24,54–28,36 | 8,30–12,59 | 92 |
| 100 | 12,98–22,20 | 16,69–17,60 | −24,8 a +35,6 % | 23,00–32,57 | 23,88–28,93 | 13,40–15,87 | 138 |

En referencia, las fases A/B de 50 dispositivos lograron 0,27–0,40 s. En C/D a 100 dispositivos oscilaron entre 24,10 y 36,97 s, según la fase. La variación de entorno y saturación impiden atribuir la diferencia de p95 entre matrices a la optimización. Ambas usan el mismo generador y límites. En la candidata se amplió la propagación del contexto para atribuir correctamente SQL asíncrono cuando el pool está lleno. En A, las lecturas de `gps_effective_session` bajaron de 240 a 40 por fase de 10 dispositivos y de 2.400 a 400 con 100. A 10 dispositivos, la mediana cayó de 38 a 33 sentencias por solicitud. El ACK sigue a la confirmación de PostgreSQL.

El p95 absoluto supera 2 s en fases ordinarias y 5 s en escenarios elevados. La candidata también supera el objetivo de +10 % en las segundas fases de 25 y 50 y en la primera de 100. La espera del pool y el tiempo anterior al inicio HTTP crecen al acercar la oferta de 20 solicitudes/s y 55 posiciones nuevas/s a la zona de saturación. Los 13,40–15,87 eventos nuevos/s de C/D a 100 se midieron mientras se drenaba una oferta finita. La prueba corta no establece una capacidad sostenible ni un umbral preciso de crecimiento continuo. Los dos criterios de latencia y el de capacidad sostenida quedan abiertos.

## Recursos

Las fases candidatas usaron hasta 539,4 MiB de RSS en Node y 14 conexiones PostgreSQL simultáneas. El worker llegó a usar una de sus dos conexiones disponibles. Se observaron 11 conexiones aguardando bloqueos y hasta 99 trabajos comerciales pendientes, con antigüedad máxima de 60,24 s. El worker conserva el presupuesto de 100 posiciones y un trabajo por tick. Los 51 puntos de Docker desde mitad de la matriz candidata registraron 59,19 % de CPU y 304,2 MiB de memoria como máximos observados en PostGIS. Docker informó 0 B de E/S de bloques en estos puntos. Los deltas PostgreSQL de buffers y WAL y los tiempos de commit quedan en el JSON. La E/S física del host sigue sin un desglose concluyente. [Muestreo del contenedor](../../output/spec06-w6-r1/benchmark-postgis.json).

La siguiente validación de capacidad requiere escalones sostenidos y repetibles, un generador separado de la API y medición del almacenamiento durante los checkpoints. Registrar la pendiente de trabajo pendiente y el tiempo de drenaje tras cada ráfaga. Comparar el límite de conexiones y los presupuestos de worker solo con recursos constantes. La prioridad es reducir espera de persistencia y proteger el ACK poscommit, con el mismo ritmo y contrato de captura y transmisión de las APK.
