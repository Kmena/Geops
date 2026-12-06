# W1-E — migraciones y contratos de datos

La línea GPS v16 conserva los SQL 0001–0042 y `migration-manager.ts` del ancestro sin diferencias. SPEC-06 añade exclusivamente `0043_spec06_commercial_workdays.sql` y `0044_spec06_commercial_queue.sql`; no hay colisión de identificadores ni modificación de SQL histórico. `package-lock.json`, `AgentStore.kt` y `DeviceTransport.kt` GPS tampoco difieren del ancestro. La integración funcional GPS no necesita una migración nueva ni cambio de formato de cola.

En PostGIS 18.6 descartable, `geops_verify_7001` recibió 44/44 migraciones limpias desde SPEC-06 y `geops_verify_7002` recibió 42/42 desde GPS v16. `spec06-r2-migration-upgrade.mjs` en `geops_verify_7005` pobló esquema 0042 con datos sintéticos, aplicó 0043/0044, comprobó conservación y readiness: **PASS**. La base GPS 0042→baseline integrado 0044 se repetirá después de integrar, sin modificar históricos ni usar DB operativa.

Los contratos de ingesta `POSITION`/ACK y esquema local no cambian con los commits GPS; `gps-event-service.ts` sí requiere reconciliar el diagnóstico `MISSED_START` con preview/optimización SPEC-06. El contrato de visita mantiene originales `position_event`, `captured_at`, 600 s acumulados, jornada y geozona. La prueba posterior debe demostrar que GPS antiguo, filas comerciales y consultas siguen accesibles tras 42→44.
