# W1-C — consolidación SPEC-06 + GPS v16

## Procedencia y commits

- Base SPEC-06: `18ebe13bda2c0af489cf0f76e0ea0a6cc16c60d2`.
- GPS v16 completo: `9fbc315a27ce6fa3dedba1768d81885c37342581`.
- Ancestro común: `84367b3f42fa6f59d1eea4d83e8d811171a3b9bf`.
- `4af991f` cherry-pick `d94d1fb`: rollover offline, separación foreground/sync y recuperación de proveedor.
- `f58f5e9` cherry-pick `59244a2`: fix atrasado y ancla de tiempo v2.
- `c56d61a` cherry-pick `97e1b26`: recuperación Corporate, continuidad MDM/API/Web.

Git fusionó automáticamente los tres archivos solapados (`gps-event-service.ts`, `gps-events.integration.mjs`, `mdm-managed-enrollment.integration.mjs`) sin conflicto textual. La revisión semántica confirmó que el servicio conserva la optimización de lock de lotes y preview autorizado SPEC-06, más `MISSED_START` GPS v16. Las pruebas conservan las aserciones GPS tardío/duplicado y preview/MDM 44. No hubo resolución global `ours`/`theirs` ni borrado de hunk.

Los tres commits CI de la rama fuente no se aplicaron: sus workflows de validación/publicación de candidatas anteriores no son necesarios para el código funcional W1 y podrían publicar imágenes fuera del alcance. La rama conserva las 55 aportaciones SPEC-06 como base y suma el código GPS v16. El árbol Android de GPS coincide con la fuente v16 después del cherry-pick; los módulos Web de mapa comercial y migraciones 0043/0044 permanecen de SPEC-06.

## Fronteras preservadas

No se implementó el filtro >50 m, la sincronización 600 s ni cambio de autorización offline 12 h. No se cambió esquema local, `AgentStore.kt`, `DeviceTransport.kt`, AES-GCM/AndroidKeyStore, ACK, 10 000/32 MiB ni SQL histórico. Corporate sigue `com.geops.corporate` v1.0.7.7/versionCode 14 de fuente GPS; Personal sigue `com.geops.personal`. No se asignó versionCode definitivo de v1.0.8 ni se instaló/publicó una APK.

La regla comercial de 600 s de presencia GPS original en geozona y jornada, worker independiente, RBAC/tenant, geozonas, trayectorias y diagnósticos SPEC-05 permanecen. La validación final depende de [w1-baseline-after.md](w1-baseline-after.md), [w1-regression-report.md](w1-regression-report.md) y [w1-performance-baseline.md](w1-performance-baseline.md).
