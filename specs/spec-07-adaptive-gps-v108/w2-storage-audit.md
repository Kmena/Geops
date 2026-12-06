# W2-A — auditoría de persistencia

Base inspeccionada: `089dc65` (W1). `AgentStore.kt` conservaba un único JSON de estado cifrado AES-256-GCM (versión de archivo 1, nonce de 12 bytes generado por AndroidKeyStore, AAD `GEOPS-AGENT-STATE-V1`). Cada `update` descifraba y serializaba toda la cola, sincronizaba un temporal y lo reemplazaba con `ATOMIC_MOVE`. Los límites eran **10 000 registros / 32 MiB**, con alertas a 70/90 %. `StateCodec` preservaba `id`, payload, `createdAtMs`, wire version y datos de reintento; el archivo se escoge por hash de dispositivo mediante `AgentStateFiles.resolve`. Android usa la clave `STATE_ALIAS` existente, `filesDir` privado y `allowBackup=false`.

| Ruta | Hallazgo y riesgo | Evidencia reproducible |
|---|---|---|
| `TrackingController.onLocationDecision` | Genera ID una vez y actualiza posición, contador y `lastLocationDueMs` en una transacción local. Al llenarse la cola, la operación no se confirma; el runtime anterior detenía el servicio ante la excepción. | `SyntheticTests.kt`: límite 4 320 y fallo de escritura; nueva prueba W2 de capacidad y discontinuidad. |
| `BatchSync.once` / `onceMixedLocations` | Solo dos rutas hacen `pending.removeAll`; ambas verifican `batch_id`, `persisted_at` y conjuntos exactos `accepted_event_ids`/`duplicate_event_ids`. HTTP 202, cuerpo ambiguo, ACK perdido, 429/5xx conservan la cola. | Suite sintética de ACK parcial/ambiguo, duplicado, pérdida y reintento. |
| `PolicyEngine` / rollover | Sesión y autorización gobiernan *nueva captura*; no borran `pending`. Rollover conserva IDs y payloads; cambio de instalación no puede reatribuir pendientes. | Tests W1 de rollover, recuperación, identidad y anclas. |
| `EncryptedDiagnosticJournal` | Diario técnico separado, AES-GCM, máximo 256 eventos/128 KiB y retención 24 h. Su poda no toca posiciones GPS. | `Diagnostics.kt`; pruebas R1 de diario acotado. |
| `AgentStateFiles` | El archivo legado puede persistir tras una migración; una vuelta inadvertida al lector v1 sería obsoleta. W2 introduce marcador de formato requerido y falla cerrado si desaparece el diario v2. | Prueba W2 de migración y reapertura. |

No se encontró eliminación GPS por antigüedad, sesión vencida, reinicio, actualización o rollover. Sí existe **rechazo de nuevas posiciones** al llegar al límite; no puede interpretarse como captura guardada. La cola monolítica reescribía todos los bytes por cada posición y obligaba a materializarla entera en memoria. `fsync` del archivo y rename atómico cubrían la sustitución normal, pero no había un protocolo de migración ni una medida de 30 días. La APK v1.0.7.8 instalada no se ha inspeccionado; su formato real y firma siguen sin verificar.

W2 conserva el lector v1 para migrar ciphertext verificable y usa `JournalAgentStore` en el runtime. La revisión de política offline está separada en [w2-offline-authorization-review.md](w2-offline-authorization-review.md).
