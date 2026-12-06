# W1-F — baseline integrado posterior

Rama `codex/spec07-adaptive-gps-v108`, base SPEC-06 `18ebe13bda2c0af489cf0f76e0ea0a6cc16c60d2`, GPS v16 `9fbc315a27ce6fa3dedba1768d81885c37342581`. Integración funcional trazada en `4af991f`, `f58f5e9` y `c56d61a`. Node 24.16.0, npm 11.13.0, PostGIS 18.6 descartable, modo sintético.

| Check | Resultado integrado | Comparación con las fuentes |
|---|---|---|
| `npm run typecheck` | PASS | PASS en ambas |
| `npm run lint` | PASS, 38 warnings | PASS en ambas; warnings no bloqueantes |
| `npm run contracts:check` | PASS | PASS en ambas |
| `npm run security:scan` | PASS, 2 047 archivos elegibles | PASS en ambas |
| `npm run test --workspace @geops/api` | PASS; subgrupos 55 y 8 visibles | PASS en ambas |
| `npm run test --workspace @geops/web` | PASS, 91 | PASS en ambas |
| `npm run build` | PASS | PASS en ambas; warning Vite de chunk >500 kB |
| Migración limpia integrada | 44/44, `geops_verify_7007` y `7008` | SPEC-06 44/44; GPS v16 42/42 |
| Migración de GPS v16 poblado | 42→44, tres posiciones preservadas en `geops_verify_7002` | Upgrade SPEC-06 0042→0044 PASS |
| MDM managed enrollment | PASS, base vacía `geops_verify_7006` | PASS en ambas fuentes |
| GPS events API/PostGIS | PASS, 80 aserciones `geops_verify_7007` | SPEC-06 77; GPS v16 76 |
| GPS continuity API/PostGIS | PASS, 52 aserciones en base limpia `geops_verify_7008` | SPEC-06 50; GPS v16 52 |
| Android agent sintético | PASS, 5 tareas en 4m01s, exit 0 | PASS en ambas fuentes |
| Corporate/Personal debug build, unitarias y lint | PASS; 102 tareas, 8m06s en repetición con log y exit 0; 17 tests Corporate, Personal `NO-SOURCE` | PASS en ambas fuentes |
| SPEC-06 comercial worker/PostGIS | PASS: 6 integraciones R1, R2 27, W5 worker 18 | PASS histórico W6; baseline fuente E2E pasó |
| SPEC-06 navegador E2E | PASS; catálogo 76, R2 27, W6-R1 Chromium 22, exit 0 | SPEC-06 PASS, GPS v16 no aplica |
| Capacidad 25 dispositivos | PASS_LAB limitado: cinco fases, 1 245/1 245, 0 perdidas, 0 duplicados | Comparación W6-R2 histórica y control SPEC-06 contemporáneo; [detalle](w1-performance-baseline.md) |

El primer `gps-continuity.integration.mjs` integrado se ejecutó en `7007` después de `gps-events.integration.mjs` y falló al acceder a `items` en una respuesta no inspeccionada. En una base limpia `7008` pasó 52/52. La primera migración de `7008` no creó ledger mientras Docker tenía esperas de I/O; el reintento aplicó 44/44. Estas incidencias de preparación/carga no se convierten en PASS de la primera ejecución ni en regresiones de producto sin evidencia adicional. La primera ejecución Android integrada mostró build/lint correctos pero perdió su exit code por reinicio de sesión de herramientas; la repetición guardada en `output/spec07-w1-results/integrated/android-flavors.log` terminó `BUILD SUCCESSFUL` y exit 0. No se instaló ni publicó APK.

La primera corrida comercial quedó interrumpida tras catálogo 76 por `401` en ruta cuando la sesión de laboratorio estuvo detenida varias horas; no se usó para afirmar PASS. La repetición independiente en DB nueva pasó catálogo 76, rutas 76, visitas 70, evaluación 41, vínculo/GPS 62, dashboard 76, R2 27 y worker 18, exit 0; log `output/spec07-w1-results/integrated/commercial-worker-retry.log`.

El E2E integrado `scripts/run-spec03-wave5-browser-e2e.ps1 -OnlyR2 -WithW6R1` terminó exit 0 en PostGIS/Chromium descartables. El arnés reescribió capturas históricas W6-R1; se copiaron a `output/spec07-w1-results/integrated/browser-captures/` y luego se restauraron los archivos tracked históricos. Log W1: `output/spec07-w1-results/integrated/browser-e2e.log`.

La suite JVM integrada cubrió 4 320 posiciones pendientes cifradas, rollover, anclas, ACK perdido, ciphertext previo, reintentos y reinicio; log en `output/spec07-w1-results/integrated/android-agent.log`. La prueba API conserva la ruta `locations/preview` con autorización, motivo y auditoría SPEC-06 junto con la semántica `MISSED_START` de GPS v16. Los cambios Android/GPS exclusivos coinciden con el árbol fuente GPS v16; los cambios comerciales y mapas SPEC-06 siguen en la base.
