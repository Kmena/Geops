# W4-R1 — Regresión ejecutada

- Typecheck y build raíz API/contracts/Web: PASS; `assembleCorporateDebug` y `assemblePersonalDebug`: PASS, sin instalación.
- Parser v4, Alive y equivalencia comercial pura: 16 pruebas PASS.
- Migración limpia 0046: 46/46 PASS en PostGIS sintético.
- Upgrade sobre esquema 0042 poblado: 0043–0046 PASS; agente, cliente y sitio sintéticos conservados; readiness PASS.
- Integración GPS mixta v2/v3/v4: 81 aserciones PASS, incluidas dos nuevas de rechazo tag 2 no Corporate.
- Integración Corporate firmada: tag 2 aceptado con ID/timestamp intactos, vista comercial y replay de ACK PASS.
- SPEC-06 R2: 27/27 aserciones legacy en `geops_verify_7410` y 27/27 compactas en `geops_verify_7411`, incluidos 600 s, extra visita y cumplimiento.
- Vista PostGIS y medición reversible de 1.440 filas: PASS.
- Scheduler sintético 25/50/100: 4 aserciones por escala PASS.
- Kotlin: `test`, continuidad Corporate (incluida activación debug/aislamiento Personal), movimiento, wire compacto y benchmark 1.440 fixes PASS; este último en tmpfs, repetido con muestreo de heap/CPU/reapertura, tras detener una corrida lenta sobre overlay Docker, sin pérdida de datos operativos.
- Suite raíz `npm test`: 189 pruebas PASS en API, Web, contratos, migración y mantenimiento; lint PASS con 38 advertencias existentes; escáner de secretos PASS (1.325 archivos elegibles).

Pendientes: regresión completa SPEC-05/GPS v16, Moto G06 y gates W2. El build Web conserva una advertencia de chunk >500 kB; no impidió compilar. No se deduce PASS global de los fixtures sintéticos.
