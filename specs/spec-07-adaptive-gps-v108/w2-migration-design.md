# W2-F — migración local recuperable

1. `AgentStateFiles.resolve` localiza el archivo por identidad y falla si un marcador v2 existe sin manifiesto.
2. `JournalAgentStore` lee y autentica el ciphertext v1 con la **misma** clave AndroidKeyStore; nunca genera una clave de reemplazo ante un archivo existente.
3. Comprueba cuota y reserva física de 64 MiB antes de duplicar un archivo legacy; escribe un checkpoint v2 temporal, sincroniza, renombra, descifra y compara el estado completo (incluidos IDs, payloads, timestamps, wire version, ACK/flags, política y anclas).
4. Solo después escribe el manifiesto v2 y el marcador de formato requerido. Una interrupción antes del manifiesto reintenta desde el v1 intacto. Después del manifiesto, el diario v2 es autoridad; un marcador sin diario falla cerrado.
5. Las actualizaciones posteriores agregan frames autenticados. Reabrir el proceso reconstituye checkpoint + frames; un tail parcial se recorta hasta la última transacción verificable.
6. La compactación crea y verifica una generación nueva antes de conmutar el manifiesto. El v1 no se elimina en W2.

La migración es idempotente a nivel de estado confirmado y no exporta claves. El formato v1 de SPEC-06/GPS v16 y las variantes probadas en código se validan mediante fixtures. La APK Corporate v1.0.7.8 y su ciphertext real no están disponibles: la compatibilidad operativa es `PENDING_VERIFICATION`, sin inferirla del número de versión. Volver a un APK anterior después de escribir en v2 requeriría una migración inversa segura y reconciliación; W2 no autoriza ese rollback operativo ni una instalación.

El espacio físico temporal debe cubrir v1 + nuevo checkpoint + nuevo diario y, al compactar, dos checkpoints. Un fallo por falta de espacio deja la fuente intacta y **no confirma** la nueva posición. Los conteos/digests y pruebas están en [w2-migration-test-report.md](w2-migration-test-report.md).
