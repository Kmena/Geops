# W2-R2 — Integridad de pendientes

La nueva ruta de pausa no modifica IDs, payloads, timestamps ni wire version. `JournalAgentStore.updateInternal` conserva la prohibición de retirar un ID sin incluirlo en el conjunto de ACK autorizado, y comprueba que los registros retenidos no cambien ni se reordenen. La verificación por streaming del checkpoint compara SHA-256 de metadatos y registros después de descifrar AES-GCM completo. `syntheticTest` pasó con overflow, ACK parcial, migración, reapertura y concurrencia; `storagePauseTest` conservó el registro al reabrir y solo lo retiró mediante `updateWithAck` explícito. Su carga a 10.000 registros comprobó conteo y secuencia de IDs de los 6.999 restantes después de 3.001 ACK.

Faltan conteos y digests de una matriz mixta W2-R2 completa hasta 100.000, interrupciones inyectadas de control y checkpoint, y prueba de reconciliación de evidencia histórica ambigua. No se ha tocado ningún dato operativo.
