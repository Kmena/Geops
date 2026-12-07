# W7-A · Respaldo, migración y rollback

**`BACKUP_VALIDATION=BLOCKED` · `ROLLBACK_READINESS=BLOCKED` · `MIGRATION_VALIDATION=PARTIAL`.** El operador puede consultar `check/status`. El inventario privilegiado de Docker y PostgreSQL requiere autenticación adicional. `lastDeployment.backup` es `null` en el estado observado. Este campo no permite determinar si existe un respaldo en otro registro protegido.

| Verificación | Resultado |
| --- | --- |
| Hash del ledger activo | Las 42 entradas del código activo coinciden con el hash reportado por el controlador y con el prefijo de la candidata. |
| Migraciones pendientes | `0043_spec06_commercial_workdays.sql` (`395b4e963fae74c3a0584c75a933d7ec9f5134e570be95ff984fd790bdc46bd0`) agrega tablas, restricciones y auditoría comercial. `0044_spec06_commercial_queue.sql` (`d6598678eabb9b5e32f9b475d8d4599c7cbc538a5af378dd60af8bafcbd97f3a`) agrega una columna, índices y tabla de cola. |
| Respaldo fresco y restauración descartable | Sin ejecutar. La evidencia anterior pertenece a otros cortes del esquema y otros datos. |
| Rollback por imagen | Bloqueado para 0042→0044. Se ejecutó la función exacta de readiness de cada SHA con sus archivos SQL de Git y filas simuladas de ambos ledgers. El API anterior aceptó 0042 y rechazó 0044. La candidata aceptó 0044 y rechazó 0042. Este ensayo comprueba la condición de readiness en el código, sin afectar PostgreSQL. |
| Posiciones recibidas después de una promoción | No existe una ruta ensayada sobre el ledger y las imágenes de este salto que las preserve al retroceder. La reversión local de W6-R5 probó 0044→0044 en una base sintética. |

La prueba que falta requiere un inventario privilegiado sanitizado, respaldo consistente con SHA-256 y restauración aislada, seguida de un ensayo 0042→0044 con posiciones y recibos emitidos después del punto de respaldo. El ensayo debe demostrar recuperación con RPO GPS cero mediante una imagen de recuperación compatible o un procedimiento supervisado de avance. Una restauración anterior sobre la base de servicio podría eliminar posiciones nuevas. RTO, RPO y tamaños de respaldo para este salto quedan sin medir. [Comparación y checksums](../../output/spec06-w7-a/ledger-comparison.json) · [Reversión local 0044→0044](../../output/spec06-w6-r5/image/rollback.json).
