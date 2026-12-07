# W2-R2 — Regresión de laboratorio

| Prueba | Resultado observado |
|---|---|
| `gradle corporateContinuityTest` (JDK 17 contenedor) | PASS final: firma, revocación, reautorización, rollback no revocatorio y Personal 12 h. |
| `gradle storagePauseTest syntheticTest` (JDK 17 contenedor) | PASS final: pausa/reapertura/ACK, cola real de 10.000, cifrado, migración, overflow, ACK parcial, concurrencia y controles GPS previos. |
| Android `testCorporateDebugUnitTest testPersonalDebugUnitTest assembleCorporateDebug assemblePersonalDebug` | PASS final, 83 tareas (15 ejecutadas, 68 al día) tras cambios de pausa, política, diagnóstico y outbox. No hubo instalación. |
| API `device-diagnostics.test.ts` | PASS, 8 tests; incidente acotado e identidad de hallazgo. Repetir por persistencia de hallazgo stale. |
| API `tsc --noEmit` | PASS tras contrato y validación final del servicio. |
| Web `npm run build --workspace @geops/web` | PASS tras etiqueta `CRÍTICO`. |
| API `npm test --workspace @geops/api` | PASS: grupos de 20, 55, 2 y 8 pruebas; incluye SPEC-06 dwell y continuidad GPS unitaria. |
| API `npm run build --workspace @geops/api` | PASS tras contrato diagnóstico aditivo. |
| Web `npm test --workspace @geops/web` | PASS: 91 pruebas, incluidos modelos GPS/comercial y superficies MDM. |
| `device-diagnostics.integration.mjs` en PostgreSQL/PostGIS descartable | PASS: 30 aserciones, PoP, tenant, incidente, ACK de snapshot e idempotencia. |
| `gps-continuity.integration.mjs` en la misma base descartable | PASS: 52 aserciones de continuidad y clasificación, sin worker operativo. |
| `gps-mixed.integration.mjs` en la misma base descartable | PASS: 70 aserciones de ingesta/contratos GPS mixtos. |
| 54.000 mixtos/256 MiB | PASS de integridad, FAIL de margen de heap: 251,85 y 249,93 MiB; ensayo exploratorio 251,76 MiB. |
| 100.000 mixtos/512 MiB | PASS de integridad y límite de registros, FAIL de margen de heap: 504,22 MiB. |

Pendientes: matriz completa 100/1.000/10.000/43.200/86.400 y repeticiones críticas; más integración PostgreSQL/PostGIS GPS/SPEC-06, worker comercial **solo sintético**, prueba de apagón/reboot/actualización, CI remoto, Moto G06 y ManageEngine verificable. No declarar resultados de esos gates como PASS por pruebas JVM.
