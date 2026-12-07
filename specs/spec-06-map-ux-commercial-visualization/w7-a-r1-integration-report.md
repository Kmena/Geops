# W7-A-R1 · Integración de la candidata

Rama `codex/spec06-w7-a-integrated-release`, creada desde `554614115cfd6dcd026cbe5d6b732c336a2c904e`. Revisión funcional candidata `57e62fddab0de45a8378e362d9c49802c59e85f7`. La rama de referencia W6-R5 y `main` conservaron sus punteros.

En `57e62fd` se importaron los siete archivos sin cambios concurrentes y se aplicaron solo los hunks necesarios en `gps-event-service.ts` y su integración `gps-events`. Se mantuvieron la validación de ventanas v3, las escrituras agrupadas, el recibo durable y la persistencia que W6-R5 mejoró. Los parches aplicaron sin conflictos. El fixture MDM conservó después la expectativa 0044 de W6-R5. Los commits posteriores de R1 contienen arneses y evidencia, no otra revisión funcional.

La imagen Web usa la variante de laboratorio compilada con MDM habilitado para conservar su presencia declarada en el build activo. El API del ensayo lleva MDM deshabilitado y opera con identidades sintéticas. La diferencia de configuración limita los resultados del ensayo al laboratorio. El worker comercial permaneció fuera de los procesos del ensayo. Se preservó `COMMERCIAL_FIELD_CALIBRATION=PENDING_FIELD`. [Auditoría](w7-a-r1-branch-divergence-audit.md) · [Verificación GPS](w7-a-r1-gps-regression.md).
