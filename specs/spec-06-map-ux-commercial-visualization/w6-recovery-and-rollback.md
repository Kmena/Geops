# SPEC-06 W6 · Recuperación y rollback

La candidata de laboratorio parte de `dc1fd7e`. Su objetivo es **0044**, con 44 entradas de ledger. 0043 depende del catálogo, la identidad comercial, las geozonas y el motor de permanencia existentes. 0044 añade la marca de barrido GPS, el índice parcial y la cola comercial. Los SQL históricos conservan sus checksums.

| Componente | Control verificado en la rama |
| --- | --- |
| Gestor normal de migraciones | `migration-manager.ts` calcula SHA-256 de cada SQL, usa el bloqueo transaccional 350001 y exige el catálogo completo para readiness. |
| Recuperación supervisada | `maintenance-recovery.ts` compara manifiesto y ledger, verifica los objetos según la versión, identifica la base por OID/epoch/nonce, exige aislamiento, autentica dos custodios y registra las migraciones por separado. W6 extiende los controles hasta 0044. |
| Gate y CLI | `maintenance-gate.ts`, `restore-gate.ts` y `maintenance-recovery-cli.ts` determinan identidad, tráfico, reapertura y requisitos de operación. El gate restaurado de otra base debe ser rechazado. |
| Respaldo lógico | `run-spec06-w6-recovery.ps1` crea origen y destino independientes, genera un archivo custom de PostgreSQL, registra SHA-256, verifica el índice del respaldo y restaura en una transacción. Las evidencias publican hashes y conteos, no el archivo con datos. |
| Empaquetado histórico | `scripts/deploy/b30-staging`, `b31-staging`, `b32-staging` y `simple/spec05_w6r2_operator_rehearsal.py` conservan sus versiones históricas. No se reutilizan como controladores de la candidata 0044. |
| Restauración histórica | `scripts/restore-synthetic.mjs` y los ensayos SPEC-05 tienen un ciclo propio de cuarentena/epoch. El ensayo W6 prepara una identidad nueva en una base descartable antes de iniciar mantenimiento. |

El ensayo pierde deliberadamente la transacción de 0044 entre validación y commit. Comprueba que 0043 siga en el ledger, que 0044 no quede aplicada a medias y que el gate continúe en mantenimiento. La reanudación lleva a 0044, compara el ledger completo y verifica que el gate reabra para esa base. La huella de clientes, sedes, rutas, visitas, GPS y evidencia comercial se compara antes y después. En 0044 también se comprueba la reanudación de un claim abandonado.

## Estrategias de retorno

| Acción | Condición y procedimiento |
| --- | --- |
| Desactivar worker | Detener únicamente el proceso comercial en el entorno autorizado y mantener la cola durable. Verificar que las lecturas GPS y el diagnóstico sigan disponibles. Para activarlo en laboratorio se requieren modo sintético, base exacta `geops_verify_*` en loopback y `GEOPS_COMMERCIAL_AUTO_EVALUATION=lab`. |
| Revertir configuración | Recuperar los valores de configuración de la revisión anterior y validar las variables efectivas. La desactivación no modifica el ledger ni acredita nuevas visitas. |
| Revertir imágenes | Usar un artefacto construido y probado contra 0044. Una imagen cuyo catálogo esperado termine en 0042 o 0043 falla readiness con el ledger 0044. El ensayo de imágenes previas contra el esquema nuevo queda pendiente. |
| Restaurar un respaldo | Cerrar tráfico, verificar hash, restaurar en otro destino y aplicar la recuperación de identidad autorizada para ese destino. Comprobar ledger, integridad, acceso y smoke antes de habilitar tráfico. Conservar copia del estado fallido para comparar y reconciliar las capturas posteriores al respaldo. |

Los tiempos de laboratorio están en [backup-restore.json](../../output/spec06-w6/backup-restore.json). El tiempo de restablecimiento técnico incluye al menos restauración, reanudación supervisada y verificación. El RPO observado para el contenido existente al crear el respaldo es cero filas perdidas en las tablas comparadas. Cualquier GPS o actualización posterior al punto de respaldo requeriría reconciliación y queda fuera de esa medición. El RTO observado excluye transferencia de archivos, coordinación de custodios, controles operativos y reconciliación posterior. No se ensayaron migraciones inversas destructivas.

## Condiciones de promoción pendientes

Se requiere un paquete verificable del SHA final, inventario de dependencias e imágenes por digest, cadena completa de ledger/checksums, manifiesto y controlador específicos para 0044, aislamiento probado, plan de cierre y restauración, pruebas de compatibilidad del binario anterior y aceptación de carga y estabilidad. El worker queda desactivado por defecto en cualquier futuro ambiente operativo. La autorización W6 es de laboratorio.
