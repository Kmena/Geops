# W3 — Diseño de captura adaptativa

Por cada fix autorizado: validar tiempo/coordenadas, evaluar precisión, comparar contra referencia cifrada mediante Haversine y clasificar `MOVING`, `STATIONARY_CONFIRMED` o `MOVEMENT_UNKNOWN`. Primera observación calificada crea referencia. Solo `distance >50 m` avanza la referencia; una observación ≤50 m no la mueve. La referencia se confirma junto a una posición durable. Si falla la escritura, se conserva la anterior y aplica la pausa W2-R2. Sin referencia recuperable, la siguiente observación calificada establece una nueva y registra discontinuidad.

La fase implementada conserva cada fix como `LOCATION` y registra clasificación sin coordenadas. Activar descarte requiere antes contrato comercial compacto versionado, ingesta y prueba de equivalencia de geozonas/600 s. Solicitud GPS 60 s y sync 300 s continúan. El servidor no puede inferir inmovilidad a partir de ausencia de trayectoria.
