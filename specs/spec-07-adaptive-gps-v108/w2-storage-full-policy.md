# W2-D — almacenamiento lleno

Los umbrales propuestos y codificados para ocupación activa (bytes o registros, el mayor) son 70 % preventivo, 85 % elevado, 95 % crítico y 100 % agotado. Se mantiene un máximo explícito y una reserva física de 64 MiB libres; ninguna operación sobrescribe una posición pendiente. `JournalAgentStore.update` verifica el límite antes de anexar y puede intentar compactar primero. Si no hay capacidad, devuelve `queue_full`, `queue_bytes_full` o `queue_device_space_full`; si falla I/O, el estado confirmado anterior sigue siendo autoridad y la reapertura recupera o recorta solo el tail incompleto.

La misma reserva se comprueba antes del primer checkpoint al migrar un archivo v1. Si no alcanza, el v1 cifrado queda intacto y la migración puede repetirse después de liberar espacio físico; no se marca v2 como activo.

`TrackingController` distingue la lectura **no persistida** de `SAVED`, registra `BUFFER_UNAVAILABLE` en el diario técnico acotado cuando puede y deja el listener disponible para reintentar una lectura posterior cuando haya espacio. No adelanta `lastLocationDueMs` ni el contador de capturas confirmadas. La interfaz muestra “lectura no guardada: almacenamiento lleno o no disponible”. No se borran pendientes para aliviar presión. Un ACK válido permite retirar solo sus IDs; la compactación posterior libera el espacio físico.

El diario diagnóstico es secundario (256 eventos/128 KiB, 24 h) y su fallo no altera la cola GPS. La recuperación de red y el envío siguen sujetos a autorización; W2 no incrementa la frecuencia de transmisión de 300 s ni activa un worker operativo. Una discontinuidad por falta de capacidad debe aparecer en diagnósticos sin inventar una posición o un timestamp.

Los umbrales y el comportamiento en hardware Moto G06, batería, wear y espacio libre real requieren prueba física antes de release.
