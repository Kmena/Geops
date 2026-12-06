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

Las bases `geops_verify_7001`–`7004` se crearon dentro de un contenedor PostGIS 18.6 nuevo, puerto loopback 53129, modo `GEOPS_DATA_MODE=synthetic`. El test MDM exige ledger vacío y `applyMigrations` devuelve el número recién aplicado; el primer intento contra bases ya migradas dio `0 !== 44/42` por preparación incorrecta, luego pasó en `7003/7004`. No se clasifica como defecto de código. Logs completos de estos checks permanecen localmente bajo `output/spec07-w1-results/` durante W1; son datos sintéticos y no se publican.

Android: el primer `gradle syntheticTest` en contenedor de laboratorio quedó atascado al leer caché Gradle montada desde Windows y se detuvo solo ese contenedor descartable. La repetición con caché interna de una imagen JDK 21 resolvió dependencias pero falló por toolchain 17 ausente. Se están ejecutando los baselines JVM en imágenes JDK 17. Builds de APK, pruebas de flavors y E2E navegador/PostGIS pendientes de registro en esta misma línea base. La evidencia histórica W6-R2 permanece en `specs/spec-06-map-ux-commercial-visualization/w6-r2-lab-report.md`; no se reinterpreta como resultado W1.
