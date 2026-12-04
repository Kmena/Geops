# SPEC-06 W5 — auditoría de recuperación 0043/0044

Fecha: 2026-12-04. Alcance: lectura de código y pruebas de laboratorio; ningún utilitario operativo fue modificado o ejecutado.

## Hallazgo y efecto

`maintenance-recovery.ts` fija `RECOVERY_TARGET_SCHEMA = 42`, enumera un manifiesto cerrado que termina en `0042_mdm_policy_workflow.sql` y tipa el estado hasta 42. `recoveryCatalog()` exige que la cantidad y los nombres de `loadMigrations()` coincidan exactamente con ese manifiesto. Con 0043 y 0044 en la candidata W5, esa comprobación rechaza el binario **antes** de abrir la recuperación supervisada, incluso si la base restaurada sigue en 0042. Si una base ya contiene 0043/0044, `schemaState()` también la rechaza porque `actual.size > 42`.

El gestor de migraciones normal calcula SHA-256 del texto SQL, verifica el ledger y en laboratorio aplicó 0043 y 0044 a una base 0042 poblada sin perder sus datos. Ese resultado no prueba que el flujo de recuperación supervisada pueda restaurarla: son caminos distintos. `checkReadiness()` exige exactamente todos los archivos de migración y sus checksums; una restauración detenida en 0042 tampoco está lista para esta candidata.

## Componentes y riesgos

| Componente | Estado W5 | Riesgo |
| --- | --- | --- |
| Manifiesto y tipo `SchemaVersion` de `maintenance-recovery.ts` | Hasta 0042 | Rechazo de 0043/0044 y de binario con catálogo extendido. |
| `schemaState()` y guardas estructurales | Hasta 0042 | No valida tablas, índices y FKs comerciales de 0043/0044. |
| `applyMigrations()` y `checkReadiness()` | Hasta 0044 en laboratorio | Checksums íntegros, pero ruta normal no reemplaza la recuperación supervisada. |
| `spec03-maintenance-recovery.integration.mjs` y restore histórico SPEC-05 | Expectativas 0042 | No demuestran recuperación de una candidata W5. |
| Manifestaciones y empaquetado de publicación | Requieren regeneración por versión | Un paquete anterior podría declarar compatibilidad que no tiene. |

La recuperación supervisada conserva controles de identidad, dos custodios, aislamiento de conexiones, marker/epoch, locks y auditoría por migración. La corrección no puede reducir esos controles ni editar checksums existentes. Una 0043/0044 incompleta, un checksum distinto o un ledger fuera de orden deben fallar de forma cerrada; no deben repararse implícitamente.

## Gate de W6

1. Versionar manifiesto y objetivo hasta 0044, con revisión explícita de 0043 y 0044 y checksums del catálogo final. Mantener compatible el comportamiento de utilitarios ya instalados hasta definir el paquete de promoción.
2. Añadir guardas estructurales de jornadas, geozonas, evaluaciones adicionales, punteros actuales, cola comercial y marca de barrido. Revisar especialmente datos previos que la migración 0044 indexa.
3. Ensayar restauraciones supervisadas desde 0042 y 0043, además de base 0044; provocar checksum alterado, versión desconocida, fallo entre migraciones, interrupción, reintento y rollback. Comprobar identidad/roles antes y después, eventos de auditoría y reapertura de gate únicamente tras readiness final.
4. Revalidar retención y restauración de `position_event`, evaluaciones inmutables y trabajos `PENDING/RUNNING` sin volver a acreditar visitas duplicadas.
5. Regenerar y verificar los manifiestos de publicación y ejecutar pruebas en un entorno aislado de promoción. La candidata no está lista para desplegar hasta superar este gate.

Estado: `SCHEMA_0043_RECOVERY_READINESS = BLOCKED_W6`. W5 documenta el plan; no inicia W6.
