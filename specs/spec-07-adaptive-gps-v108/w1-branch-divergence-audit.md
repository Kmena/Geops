# W1-A — auditoría de divergencia

Fecha local: 2026-12-05. Objetivo `codex/spec07-adaptive-gps-v108` en `1feb14b96d2475fd31280b47cd0cbe957c784943` antes de integrar. SPEC-06: `18ebe13bda2c0af489cf0f76e0ea0a6cc16c60d2`. GPS v16: `9fbc315a27ce6fa3dedba1768d81885c37342581`. Ancestro común: `84367b3f42fa6f59d1eea4d83e8d811171a3b9bf`. `git rev-list --count --left-right SPEC06...GPS` dio **55/6** commits exclusivos; 236/33 archivos cambiados respecto del ancestro, solo tres en ambas líneas.

## Commits GPS exclusivos

| Commit | Contenido | Clasificación |
|---|---|---|
| `d94d1fb` | rollover offline, foreground upload aislado, listener/proveedor, diagnósticos, pruebas Android, versionCode 12 | complementario; integrar |
| `59244a2` | timestamp de fix retrasado con ancla v2 previa, pruebas, versionCode 13 | complementario; integrar |
| `97e1b26` | recuperación tras inicio bloqueado, continuidad y autorización MDM, pruebas API/Web/Android, versionCode 14 | compatible con reconciliación de tres cruces |
| `df18b3f`, `3d50433` | workflow de validación ligado a ramas candidatas anteriores | obsoleto para esta rama; no ejecutar ni copiar sin rediseño |
| `9fbc315` | workflow de publicación de imágenes v1.0.7.7 | excluido: publicación no autorizada en W1 |

SPEC-06 aporta los 55 commits de mapa, catálogo multisedes, geozonas, tracks, visitas, worker, migraciones 0043/0044, rendimiento y pruebas W6-R2. No sustituir ninguno con la versión anterior de GPS v16.

## Cruces y riesgos funcionales

| Archivo | SPEC-06 | GPS v16 | Resolución requerida |
|---|---|---|---|
| `apps/api/src/gps-event-service.ts` | optimiza locks de lote v1 y añade preview visual con RBAC/auditoría | `MISSED_START` tardío es diagnóstico, no revoca ventana activa | conservar las tres conductas; resolver hunk local |
| `apps/api/test/gps-events.integration.mjs` | cubre preview autorizado y posiciones originales | prueba `MISSED_START` tardío/duplicado | conservar ambos fixtures/assertions |
| `apps/api/test/mdm-managed-enrollment.integration.mjs` | espera 44 migraciones | prueba reparación de `MISSED` bajo autorización corporativa y revocación | conservar conteo 44 y prueba nueva |

El resto GPS toca principalmente Android (`AgentRuntime`, `ProviderRecoveryPolicy`, `PolicyEngine`, `TrackingController`, `GeopsLocationService`, diagnósticos, JobScheduler), API de config/continuidad/health y un modelo Web de continuidad; SPEC-06 no modificó esos paths desde el ancestro. `AgentStore.kt`, `DeviceTransport.kt`, `package-lock.json`, contratos `packages/api-contracts` y migraciones SQL 0001–0042 son idénticos entre ancestro y GPS v16 (`git diff --exit-code`: 0). SPEC-06 solo añade 0043/0044; ningún identificador SQL duplicado. La versión Corporate de GPS v16 es 1.0.7.7/versionCode 14; no afirma ser v1.0.8 ni superar la APK instalada reportada.

## Persistencia y seguridad

GPS v16 conserva el esquema cifrado, AES-GCM, alias Keystore, IDs y ACK del ancestro. Cambia rutas de drenaje, no formato ni eliminación de pendientes. La autorización offline de 12 h y límites 10 000/32 MiB permanecen: rollover solo mantiene captura durante sesiones autorizadas; no amplía autorización ni retención. `gps-device-config` permite reparar una ventana `MISSED` histórica únicamente para Corporate MDM continuo con autorización vigente; `gps-continuity-monitor` también exige vínculo MDM y autorización actuales. Esto requiere pruebas de revocación y privacidad Personal.

Comandos de auditoría: `git merge-base`, `git rev-list --count --left-right`, `git log --oneline`, `git diff --name-only`, `git diff --exit-code` sobre los SHAs indicados. Los hallazgos de capacidad SPEC-06 W6-R2 siguen abiertos.
