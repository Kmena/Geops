# W3 — Contrato de filtro de movimiento

`MovementFilter.assess(reference, fix, thresholdM=50)` devuelve estado, distancia y `advanceReference`; no concede autorización. La distancia usa Haversine con radio terrestre 6.371.008,8 m y umbral estricto >50 m, con tolerancia de redondeo 1e-7 m. Se validan latitud/longitud, números finitos y umbral positivo. Precisión ≥100 m da `MOVEMENT_UNKNOWN` sin avanzar; es el límite ya usado por la evaluación comercial para calidad. Una referencia inválida se reemplaza solo al persistir el próximo fix calificado. Un fix anterior a la referencia no la mueve.

En W3 actual, el contrato produce clasificación sombra. El descarte real de `LOCATION` y la configuración firmada del umbral están pendientes. Ningún fix legado se reevalúa. La precisión <100 m es provisional para clasificación y requiere calibración física; el validador GPS existente sigue aceptando hasta 10 km para no perder evidencia.
