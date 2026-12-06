# W1-D — autorización offline, cola y rollover

Ambas ramas conservan `AgentStore.kt` byte a byte desde el ancestro: AES-GCM, alias Keystore de Android, esquema local 1, escritura temporal con fsync/rename, límite de 10 000 registros y 32 MiB, alertas 70/90 %. No se autoriza ampliar capacidad ni cambiar el cifrado en W1. `BatchSync` elimina del arreglo `pending` solo IDs presentes en ACK validado. No se encontró una expiración por edad de 48 h.

Cuatro conceptos distintos:

1. **Autorización de nueva captura:** `PolicyEngine.kt:187,193,278` limita a 12 h la vigencia offline (y exige `offlineNotAfterMs` acotado). Al vencer, no debe inventarse una ventana ni capturar sin permiso. W1 no toca el umbral.
2. **Retención:** un registro ya capturado sigue en `pending` durante expiración o rollover hasta ACK/quarantena conforme al contrato. Actualización de APK no genera IDs nuevos.
3. **Capacidad:** `queue_full` y `queue_bytes_full` impiden escritura nueva al límite. Es riesgo de pérdida de nuevas muestras, no permiso para podar las pendientes; se mantiene diagnóstico y se requiere diseño/medición antes de W2/W6.
4. **ACK:** solo los IDs persistidos y reconocidos se retiran. Reintento, red caída, sesión vencida y ACK perdido conservan identidad y hora original.

`d94d1fb` corrige rollover de ventanas **todavía autorizadas**: `TrackingIntentRules` separa instancia legada v1 del v2, y el listener se reutiliza al cambiar sesión corporativa autorizada. El JobScheduler y el drenaje foreground se excluyen mediante `UploadDrainGate` sin borrar cola. `59244a2` conserva el ancla firmada del fix en vuelo al refrescar la política v2; no reescribe posición antigua como captura nueva. `97e1b26` recupera el inicio corporativo bloqueado solo con autorización MDM vigente. La conectividad puede impedir envío, no alterar estos límites de captura.

**Decisión abierta:** para pruebas de 24/48 h offline, el propietario y seguridad deben decidir si autorizar una ventana más larga o documentar que captura se detiene legalmente tras 12 h; ninguna interpretación permite borrar posiciones previas. También quedan pendientes dimensionamiento local, alerta al llenarse y respuesta del operador. W1 conserva controles existentes.
