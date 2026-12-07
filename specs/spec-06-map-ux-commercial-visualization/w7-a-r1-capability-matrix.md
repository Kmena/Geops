# W7-A-R1 · Matriz de capacidades

| Capacidad | Origen | Activa en staging | W6-R5 | Conservación en la candidata | Regresión |
| --- | --- | --- | --- | --- | --- |
| `MISSED_START` tardío tras inicio efectivo | `97e1b26` | Sí | Conservaba la escritura de `MISSED` para casos sin sesión resuelta | Usar el evento como diagnóstico y dejar que el scheduler decida el estado | `gps-events` |
| Ventana `MISSED` Corporate autorizada | `97e1b26` | Sí | Ausente | Conservar filtro de autorización vigente, asignación y vínculo MDM administrado en configuración, salud y monitor | `mdm-managed-enrollment`, `gps-health`, `gps-continuity` |
| Alerta `CAPTURE_STALE` hasta una captura posterior | `97e1b26` | Sí | Ausente | Preservar la alerta aun con retorno de comunicación y conservar la proyección Web | `gps-continuity`, `continuity-model` |
| Manejo móvil de cambio de ancla, rollover, listeners y cola | `d94d1fb`, `59244a2`, `97e1b26` | Depende de la APK instalada | Fuera del alcance de esta candidata | Mantener los contratos y las APK vigentes | GPS v1/v2/v3, compatibilidad de contratos. La verificación física permanece externa a R1. |
| PoP, RBAC, idempotencia, recibo y commit durable | Ancestro común, `5e7fd78`, `d52c956` | Sí | Sí, con optimizaciones | Integración en el manejador existente, sin alterar contrato ni límites | Catálogo/RBAC, GPS mixed, reenvío de 375 y reversión con v3 |
| Líneas, huecos, dirección, capas y recorrido extenso | `5931ab2`, `263c968`, `bf91d0d` | Parcial por funciones de la rama activa | Sí | Conservar la implementación y regresiones de SPEC-06 | Chromium de recorrido extenso y 22 comprobaciones |
| Clientes multisedes, clustering, geozonas, rutas, visitas existentes y KMZ | `02c9e65`, `f6d8cbe`, `e680f1e`, `adc07fa`, `cbfbce8` | Catálogos y rutas base | Sí | Conservar visualización, criterio comercial de 600 s y worker apagado | Rutas, catálogo, visitas, Chromium comercial y KMZ |
| Readiness y recuperación supervisada | Ancestro común, `928e44d` | Ledger estricto 0042 | Ledger estricto 0044 | Conservar ambas comprobaciones con un puente que reúne el runtime activo y el SQL 0044 | Backup de laboratorio, migración y ejercicio de recuperación |
