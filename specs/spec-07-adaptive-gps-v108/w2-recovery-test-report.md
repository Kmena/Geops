# W2-G — recuperación y fallos

| Escenario | Resultado de laboratorio |
|---|---|
| Reapertura/reinicio simulado tras migración y tras 43 200/54 000 pendientes | PASS, conteo y digest conservados |
| Corte antes del manifiesto de migración | PASS, se reintenta desde v1 intacto |
| Corte después del manifiesto | PASS, v2 verificado y marcador recuperado |
| Corte antes de elegir checkpoint compactado | PASS, generación anterior sigue vigente |
| Corte tras `fsync` del frame sin respuesta al llamador | PASS, registro reaparece con mismo ID |
| Tail parcialmente escrito | PASS, se trunca solo el tail incompleto |
| Cifra alterada, clave incorrecta o directorio v2 requerido ausente | PASS fail-closed; no se declara recuperación |
| ACK perdido/parcial/duplicado, 429/5xx, 401/403, cambio de identidad | PASS, pendientes conservados y reintento controlado |
| Cuota lógica y reserva de espacio físico | PASS, nueva lectura `BUFFER_UNAVAILABLE`; pendientes previos conservados |
| Reserva física insuficiente al migrar v1 | PASS, rechaza el nuevo checkpoint antes de copiar y deja ciphertext v1 byte a byte intacto |
| Capacidad restablecida por ACK válido | PASS, captura posterior reanudada |
| Compactación forzada por cuota de bytes tras ACK | PASS, secuencia reiniciada y registro nuevo conservado en reapertura |
| Dos instancias con captura y ACK concurrentes | PASS, 30 pendientes finales en orden y sin pérdida |
| Corte eléctrico/dispositivo Moto G06 real, upgrade in-place MDM | SKIP, requieren piloto físico autorizado |

Los ensayos son de proceso JVM y contenedor, no de `fsync` del directorio frente a pérdida de energía. El estado de captura insuficiente se informa como discontinuidad, sin fabricar una posición. Evidencia: `output/spec07-w2-results/storage-migration-synthetic-final.log`.
