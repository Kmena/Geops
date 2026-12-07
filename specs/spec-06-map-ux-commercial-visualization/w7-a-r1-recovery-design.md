# W7-A-R1 · Diseño de recuperación

El rollback de imagen sobre 0044 usa un **puente API derivado del runtime activo `97e1b26`**. La construcción agrega solo los archivos SQL `0043` y `0044` de la candidata al directorio de migraciones compiladas. El puente hereda el runtime, las correcciones de Corporate, las funciones operativas previas y el digest de contratos. La Web equivalente a staging acompaña al puente. El uso de SQL real y el readiness sin cambios permiten que la imagen arranque legítimamente sobre el ledger completo. No se ejecuta la cola comercial con el puente.

## Orden de operación previsto

1. Validar destinos, identidades, aislamiento, perfiles, digests inmutables, respaldo fresco y restauración verificada. Confirmar que el worker comercial está apagado. Comprobar que la imagen puente y Web previa están disponibles antes de iniciar la ventana.
2. Registrar la huella del ledger 0042, las posiciones y recibos. Detener ingreso mediante el procedimiento autorizado y cerrar la puerta con el marcador ligado al mismo OID. Drenar los procesos que usan la base.
3. Verificar el marcador y aplicar 0043 seguida de 0044 por el CLI de migración. Comprobar hashes, datos y el marcador antes de reabrir. Iniciar la candidata y verificar el servicio.
4. Ante un fallo que amerite reversión con ledger 0044 y sin corrupción, conservar la base y los volúmenes y sustituir los servicios API/Web por el puente y Web previa. Comprobar health, lecturas y recepción real firmada. Reconciliar recibos de antes y después del despliegue, incluidos reenvíos del mismo lote.
5. Reinstalar la candidata solo tras resolver el motivo que provocó el cambio de imagen. Ante discrepancias de integridad, pérdida de posiciones, esquema desconocido o fallo del marcador, mantener cerrado el ingreso y preservar la evidencia. Evaluar recuperación supervisada con un operador autorizado.

La imagen anterior de esquema 0042 queda reservada para un estado comprobado de 0042. El camino sobre 0044 conserva el mismo OID y las posiciones posteriores al respaldo. El dump inicial verifica que existe una copia recuperable y queda fuera del rollback normal del servicio. El procedimiento sobre staging requiere autorización nueva, inventario privilegiado y demostrar que el controlador protegido puede ejecutar el salto y el retorno al puente. [Compatibilidad del ledger](w7-a-r1-migration-reconciliation.md) · [Arnés local](../../scripts/run-spec06-w7-a-r1-recovery.ps1).
