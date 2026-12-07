# W3 — Referencia persistente

`AgentState.movementReference` guarda versión, ID de posición, latitud, longitud, timestamp original y precisión. `lastValidObservationAtMs` guarda la hora de la observación aceptada más reciente. `StateCodec` añade ambos campos opcionales compatibles con checkpoints anteriores. `JournalAgentStore.appendLocation` los incorpora a los metadatos del mismo frame AES-GCM que agrega el fix; el estado en memoria solo cambia después de `commit`. `copyMetadata` los repone durante replay. ACK y compactación no los borran. La referencia es distinta de `lastLocationCapturedMs` y del último ACK.

Prueba JVM: frame, ACK que retira el único pendiente y reapertura conservan el ID y la observación. No se ha ensayado reboot Android, actualización in-place ni fallo de energía físico. La referencia está cifrada con la clave del diario; pérdida de clave impide recuperación segura y exige discontinuidad y autorización antes de reiniciar captura.

Un objeto de referencia con formato ilegible dentro de estado autenticado se trata como ausente; el siguiente fix calificado crea una referencia nueva, y si existen capturas anteriores se registra `GPS_REFERENCE_RESET`. Una escritura rechazada por `queue_full` conserva referencia y pendiente previos; el test final lo comprueba.
