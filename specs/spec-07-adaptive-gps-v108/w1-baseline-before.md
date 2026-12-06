# W1-B — baselines antes de integración

Fuentes inmutables: SPEC-06 `18ebe13bda2c0af489cf0f76e0ea0a6cc16c60d2` (checkout SPEC-07 antes de W1) y GPS v16 `9fbc315a27ce6fa3dedba1768d81885c37342581` (archivo `git archive` extraído bajo `output/spec07-w1-gps-v16`, sin tocar la rama fuente). Node 24.16.0, npm 11.13.0, dependencias fijadas por el mismo `package-lock.json`; `npm ci --offline` terminó en ambos. Primer intento sandbox de `npm ci`: `spawn EPERM`; se repitió con permiso de ejecución, sin cambio de código.

| Check | SPEC-06 | GPS v16 | Comando |
|---|---|---|---|
| Typecheck | PASS | PASS | `npm run typecheck` |
| Lint | PASS | PASS | `npm run lint` |
| Contratos | PASS | PASS | `npm run contracts:check` |
| Seguridad estática | PASS | PASS | `npm run security:scan` |
| Unitarias API | PASS | PASS | `npm run test --workspace @geops/api` |
| Unitarias Web | PASS | PASS | `npm run test --workspace @geops/web` |
| Build API/Web | PASS | PASS | `npm run build` |
| Migración limpia | 44/44 PASS | 42/42 PASS | `npm run migrate --workspace @geops/api` |
| GPS events API/PostGIS | 77 aserciones PASS | 76 aserciones PASS | `node --import tsx apps/api/test/gps-events.integration.mjs` |
| MDM enrollment/API | PASS en base vacía | PASS en base vacía | `node --import tsx apps/api/test/mdm-managed-enrollment.integration.mjs` |
| Continuidad/API/PostGIS | 50 aserciones PASS | 52 aserciones PASS | `node --import tsx apps/api/test/gps-continuity.integration.mjs` |
| Upgrade de esquema poblado | 42→44 PASS | no corresponde (42) | `node --import tsx apps/api/test/spec06-r2-migration-upgrade.mjs` en `geops_verify_7005` |
| Android agent JVM | PASS, 5 tasks | PASS, 5 tasks | `gradle syntheticTest --no-daemon` en contenedores JDK 17 |
| Corporate/Personal debug build y unitarias | PASS; 102 tareas Gradle, 27m42s | PASS; 102 tareas, 7m31s en repetición secuencial | `gradle testCorporateDebugUnitTest testPersonalDebugUnitTest assembleCorporateDebug assemblePersonalDebug lintCorporateDebug lintPersonalDebug --no-daemon` con JDK 17 |
| SPEC-06 navegador E2E | PASS en repetición sin carga: catálogo 76, R2 27, W6-R1 Chromium 22 | no aplica a línea GPS sin mapa SPEC-06 | `pwsh -NoProfile -File scripts/run-spec03-wave5-browser-e2e.ps1 -OnlyR2 -WithW6R1` |
| SPEC-06 comercial/PostGIS/worker | PASS: seis integraciones, R2 27, worker W5 18 | no aplica a línea GPS sin comercial SPEC-06 | `pwsh -NoProfile -File scripts/run-spec06-w5-worker.ps1` en archivo fuente inmutable |

Las bases `geops_verify_7001`–`7004` se crearon dentro de un contenedor PostGIS 18.6 nuevo, puerto loopback 53129, modo `GEOPS_DATA_MODE=synthetic`. El test MDM exige ledger vacío y `applyMigrations` devuelve el número recién aplicado; el primer intento contra bases ya migradas dio `0 !== 44/42` por preparación incorrecta, luego pasó en `7003/7004`. No se clasifica como defecto de código. Logs completos de estos checks permanecen localmente bajo `output/spec07-w1-results/` durante W1; son datos sintéticos y no se publican.

Android: el primer `gradle syntheticTest` en contenedor de laboratorio quedó atascado al leer caché Gradle montada desde Windows y se detuvo solo ese contenedor descartable. La repetición con caché interna de una imagen JDK 21 resolvió dependencias pero falló por toolchain 17 ausente. Las dos suites JVM pasaron con JDK 17 (SPEC-06 17m54s; GPS v16 15m57s). Incluyeron 4 320 posiciones en cola cifrada, ciphertext esquema 1, rollover, anclas, pérdida de ACK y recuperación. Los builds debug Corporate y Personal, sus unitarias disponibles y ambos lint pasaron en las dos fuentes. La ejecución simultánea inicial de flavors saturó Docker; se detuvo solo el contenedor GPS descartable y se repitió secuencialmente. No hubo instalación, firma de release ni publicación.

El primer E2E Chromium SPEC-06 pasó catálogo (76), visitas R2 (27), fixtures y el primer escenario de mapa W6-R1 (22), pero el siguiente escenario agotó un `locator.waitFor` de 20 s mientras corrían dos JVM pesadas. La repetición sin esa carga pasó: W6-R1 Chromium 22 checks; R2 produjo 15 checks, 14 capturas y 72/72 teselas sin fallo. Se clasifica el primer timeout como **sensibilidad de temporización del arnés bajo carga**, no regresión de integración; log conservado bajo `output/spec07-w1-results/spec06/browser-e2e-first.log`. La evidencia histórica W6-R2 permanece en `specs/spec-06-map-ux-commercial-visualization/w6-r2-lab-report.md`; no se reinterpreta como resultado W1.

La repetición comercial/worker independiente terminó exit 0 en el archivo SPEC-06 con seis integraciones PostGIS, R2 27 y worker W5 18. Log: `output/spec07-w1-results/spec06/commercial-worker.log`.
