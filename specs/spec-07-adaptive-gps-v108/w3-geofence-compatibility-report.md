# W3 — Compatibilidad geozonas

Con el código actual, entrada 20 m y salida 30 m siguen llegando como `LOCATION` originales; SPEC-06 conserva la misma entrada de evaluación, precisión, timestamps y orden. Es una preservación estructural, no una prueba PostGIS W3 específica. Un filtro que descarte estas observaciones perdería cruces y podría acreditar tiempo indebido o negar una visita. Geozonas cercanas/superpuestas hacen inviable deducir el resultado usando solo la distancia al ancla.

Antes de activar reducción: fixtures PostGIS con entrada 20 m, salida 30 m, 600 s acumulados, 599 s, hueco GPS, jornada, sedes cercanas y polígonos superpuestos; comparar digests de decisiones y posiciones con SPEC-06. No se activa el worker comercial operativo.
