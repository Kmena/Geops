# W3 — Integridad de datos

`JournalAgentStore.appendLocation(record, reference)` cifra posición y referencia en el mismo frame: si `commit` falla, no actualiza el estado en memoria. La prueba `movementFilterTest` persistió un `LOCATION`, aplicó un ACK específico, reabrió el diario y verificó que la cola quedó vacía y la referencia/última observación sobrevivieron. `syntheticTest` sigue cubriendo migración legacy, cortes de tail, ACK parcial/perdido, concurrencia de captura/ACK y límites. W3 no transforma ni filtra posiciones previas, no cambia wire version y no elimina pendientes por edad.

El ensayo nuevo no verifica corte de energía físico, reinicio Android, migración in-place ni digest completo de cola antes/después del nuevo metadato en 54.000 posiciones. Estas pruebas permanecen pendientes. W2 mantiene sus gates antirollback, doble falla, ACK revocación y evidencia ambigua.

El caso de cuota usa el mínimo real `capacityRecords=10_000`: llena la cola, intenta una nueva referencia y espera `queue_full`; la referencia y los 10.000 pendientes anteriores siguen presentes. Una referencia ilegible en metadata autenticada no impide decodificar la cola y se reinicia con el siguiente fix calificado.
