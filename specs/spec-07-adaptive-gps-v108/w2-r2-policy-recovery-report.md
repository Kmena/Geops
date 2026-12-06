# W2-R2 — Recuperación de política

El diario W2-R1 conserva `checkpoint.bin` y `checkpoint.bak` cifrados y autenticados, conmuta manifiesto atómicamente y reproduce segmentos; su test de migración y cola pasó nuevamente en `syntheticTest`. W2-R2 añade un piso de política aplicada fuera de esos archivos, por lo que una copia antigua con versión inferior no autoriza captura. `corporateContinuityTest` pasó la prueba ampliada de rollback no revocatorio, revocación, nueva autorización y Personal 12 h.

No existe todavía un respaldo independiente de la **última actualización** de política si tanto checkpoint como diario que la contiene fallan. El piso de AndroidKeyStore evita reactivar una copia vieja, pero no reconstruye la nueva política firmada. Esa doble falla cierra captura hasta obtener una nueva entrega válida; no se debe inventar autorización ni descartar pendientes. Recuperación de doble falla: **NO PASS**.
