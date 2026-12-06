# Auditoría W0 — evidencia y límites

## Repositorio y base

El 2026-12-05, `codex/spec06-map-ux-commercial-visualization` estaba en `18ebe13bda2c0af489cf0f76e0ea0a6cc16c60d2`; `gps-offline-rollover` (worktree de nombre histórico) estaba realmente en rama `codex/gps-connectivity-p0-v16`, HEAD `9fbc315a27ce6fa3dedba1768d81885c37342581`. La rama `codex/gps-offline-rollover` local estaba en `14646ecc543afab1e435c9451ebdfb1f366c00f7`; no confundir rama y nombre del worktree. `main` local `b5a5b5d` y `origin/main` local `f1b0aa8` no contenían la línea SPEC-06 completa. No existían rama ni directorio SPEC-07 antes de W0. El checkout principal tenía cambios ajenos sin confirmar; esta rama documental parte de SPEC-06 en un worktree aislado.

Las líneas GPS y SPEC-06 divergen desde `84367b3`; ninguna es ancestro de la otra. El diff de Android entre ambos contiene recuperación, continuidad, política, diagnósticos y versión. Antes de W1 hay que reconciliar en una rama de integración los commits GPS posteriores (`d94d1fb`, `59244a2`, `97e1b26` y pruebas) contra SPEC-06, sin sobrescribir contratos comerciales ni limitarse a un cherry-pick ciego. El fix original de rollover `9066fb7` tampoco es ancestro de SPEC-06. No se hizo merge en W0.

## Código de la base SPEC-06

| Área | Evidencia | Conclusión |
|---|---|---|
| Captura | `apps/android-agent/src/android/kotlin/com/geops/agent/GeopsLocationService.kt:157-183`; `apps/android-agent/src/main/kotlin/com/geops/agent/TrackingController.kt:166-230` | Fused pide intervalo y mínimo entre entregas según política; plataforma usa el mismo intervalo, sin distancia mínima de 50 m. Callback, autorización, timestamp anclado, rechazo de fix >120 s, coordenadas/precisión y mínimo de captura. Todo fix aceptado crea LOCATION; aún no hay referencia >50 m ni clase permanencia. |
| Ciclo de vida | `TrackingController.kt:142-149,293-325`; `apps/android-app/src/main/kotlin/com/geops/mobile/AgentRuntime.kt:180-272` | Listener recuperable y foreground service, pero captura, política y envío comparten estado/servicio. Revisar bloqueo durante drenaje y rutas de cierre. |
| GPS v2 | `apps/android-agent/src/main/kotlin/com/geops/agent/PolicyEngine.kt:185-195,286-287` | Intervalos separados; autorización offline expira después de 12 h en esta base. Esto puede detener captura autorizada prolongada aunque la cola no se borre. Requiere decisión de seguridad y prueba >12/48 h. |
| Cola | `AgentStore.kt:115-169,171-291` | AES-GCM, clave AndroidKeyStore, estado por dispositivo, temporal + fsync + move atómico, esquema 1. Límite 10 000 registros/32 MiB; fallo `queue_full`/`queue_bytes_full`, sin poda temporal de pendientes observada. |
| ACK | `BatchSync.kt:207-236,361-389` | Comprueba batch_id, persisted_at, accepted_event_ids y duplicate_event_ids; elimina IDs reconocidos. Auditar respuestas parciales y coexistencia v1/v2/v3 en integración. |
| Scheduler | `apps/android-app/src/main/kotlin/com/geops/mobile/PendingUploadJobService.kt:38-107,160-190` | Trabajo de red `NETWORK_TYPE_ANY`, persistido, backoff; prompt y sweep 15 min; AtomicBoolean evita doble drenaje del JobService. Enqueue usa 300 s por defecto. Android decide ejecución real; Wi-Fi sin Internet no basta. |
| Heartbeat | `LifecycleDiagnostics.kt:30,97-126`, `DiagnosticOutbox.kt:22-126` | Heartbeat de ciclo de vida 300 s y outbox/ACK propio; `health` v1 existe en TrackingController pero se omite para policy schema v2. Reusar contratos, definir 600 s y semántica antes de cambios. |
| Diagnóstico | `Diagnostics.kt:20-112`, `LocalDiagnostics.kt` | Callback, aceptación/rechazo, cola y sync ya instrumentados; diario acotado de 24 h. El hueco de 7–10 min requiere retención y granularidad de laboratorio suficientes. |
| Versión | `apps/android-app/build.gradle.kts:16-31` | Corporate en esta base: package `com.geops.corporate`, versionCode 8, versionName 1.0.7.1. Personal: `com.geops.personal`. No corresponde asumir que el dispositivo tenga esa versión. |
| Recuperación | `ProviderRecoveryPolicy.kt` falta en esta base; existe en rama GPS v16 con Fused 12 min y trial plataforma 180 s. | Integrar y recalibrar tras ensayos, sin copiar umbrales como definitivos. |

## SPEC-06 y backend

`specs/spec-06-map-ux-commercial-visualization/decisions.md` D-22 exige 600 s acumulados de evidencia válida durante jornada comercial explícita. `apps/api/src/commercial-extra-visits.ts:383-453` lee `position_event` por `captured_at`, geozona, sesión y vínculo temporal; `visit-dwell-engine.ts` calcula permanencia. Una cola que envíe solo puntos de movimiento rompería esa evidencia, especialmente entradas/salidas de geozona <50 m. `data-contracts.md` y `design.md` de SPEC-06 separan GPS original de simplificación visual y discontinuidades. W6-R2 reportó ACK p95 1,72 s (25 distribuidos), 3,91 s (25 sincronizados), 3,79 s con worker, espera de pool, 750 pendientes recuperados y HTTP 500 cartográficos bajo algunos escenarios; son deuda abierta, no resultado de SPEC-07.

## Operación no verificada

No se inspeccionaron APK instalada, firma, versionCode, política MDM real, tenant, servicio GPS operativo ni base operativa. `versionCode 15` para 1.0.7.8 es un reporte histórico, no constatación. Los huecos de 7:42 y 10:17 no tienen callbacks completos para atribución causal. W0 no modifica operación.
