# W2 — modelo de amenazas de almacenamiento

| Amenaza | Control W2 | Límite pendiente |
|---|---|---|
| Lectura de archivos privados | AES-GCM por checkpoint/frame, clave AndroidKeyStore existente, `allowBackup=false`; AAD separa tipos/versiones | No se midió resistencia física del Moto G06 ni hardware-backed status de la clave instalada |
| Modificación de ciphertext o clave errónea | Autenticación GCM falla cerrado; no se regenera clave ante datos existentes | Corrupción irreparable exige incidente y recuperación externa, sin declarar datos recuperados |
| Corte durante escritura | Frame con longitud y fsync; tail incompleto se recorta, estado previo verificado permanece | No hay fsync portable del directorio tras rename; requiere prueba de corte real |
| Corte durante migración/compactación | Reserva física comprobada antes de copiar v1; checkpoint verificado antes de manifiesto; legado/generación anterior permanecen hasta commit | Pico temporal de espacio y rollback de APK deben planificarse |
| Borrado sin ACK | API de actualización ordinaria rechaza remoción; `updateWithAck` solo recibe IDs tras validar batch/persisted_at/conjuntos | Servidor y cliente deben mantener contrato idempotente; una app antigua no lee v2 |
| Rollback de archivos privados por atacante con acceso al sistema | Secuencias detectan huecos internos, marcador evita fallback accidental al v1 | No hay contador monotónico externo que detecte rollback íntegro de directorio y marcador |
| Almacenamiento lleno | Límite duro, rechazo explícito de nueva lectura sin sobrescribir cola; diario diagnóstico acotado | No se garantiza captura futura sin espacio; medir aviso y drenaje en hardware |
| Autorización offline y equipo perdido | No se amplía TTL; cifrado y MDM siguen vigentes | Discrepancia v2 local/servidor de 12 h requiere decisión de seguridad |

El contenido GPS original, IDs y timestamps no se registran en logs W2. La integridad criptográfica y la capacidad de almacenamiento son controles distintos de la legitimidad de nueva captura.
