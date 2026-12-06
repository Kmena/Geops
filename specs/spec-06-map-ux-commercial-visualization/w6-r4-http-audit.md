# SPEC-06 W6-R4 · Auditoría HTTP y admisión

La auditoría parte de `4a0650e13bab5c07a8f20204f28e4d2b4d1e19e4` en la rama aislada `codex/spec06-map-ux-commercial-visualization`. El worktree estaba limpio. Los registros históricos pertenecen al laboratorio y las reproducciones nuevas usan datos sintéticos y PostGIS desechable.

## Clasificación por ruta y causa

| Evidencia | Worker | HTTP 500 de mapa | HTTP 503 de mapa | Causa observada |
| --- | --- | ---: | ---: | --- |
| W6-R3, baseline | Apagado | 10 | 0 | Agotamiento de la espera de conexión. Ocho recorridos y dos catálogos. |
| W6-R3, baseline | Activo | 12 | 0 | Agotamiento de la espera de conexión. Nueve recorridos y tres catálogos. |
| W6-R3, sin admisión | Apagado | 78 | 35 | 35 expiraciones de lectura y 43 excepciones sin clasificar en los 500. Los 503 siguieron a un segundo intento de adquisición. |
| W6-R3, sin admisión | Activo | 16 | 11 | 12 expiraciones de lectura y cuatro excepciones sin clasificar en los 500. Los 503 siguieron a un segundo intento de adquisición. |
| W6-R3, con admisión | Apagado | 14 | 65 | Los 14 500 quedaron sin clasificar. Los 503 entraron por la ruta de saturación o de expiración de lectura. |
| W6-R3, con admisión | Activo | 65 | 48 | Los 65 500 quedaron sin clasificar. Los 503 entraron por la misma ruta combinada. |
| W6-R4, reproducción original de una ráfaga | Apagado | 0 | 1 | El stack de cumplimiento ubica el fallo en la rama de expiración de lectura inicial. Dos solicitudes GPS expiraron esperando conexión antes de la auditoría PoP. |
| W6-R4, reproducción original de una ráfaga | Activo | 0 | 0 | Se confirmaron las 125 posiciones. ACK p95 de 12,85 s. Las muestras incluyen `WalSync`. |
| W6-R4, candidata de una ráfaga | Apagado | 0 | 2 | Dos cancelaciones de sentencia PostgreSQL, una en visitas y otra en cumplimiento. Hubo 32 expiraciones de adquisición en GPS. |
| W6-R4, candidata de una ráfaga | Activo | 0 | 6 | Tres cancelaciones PostgreSQL y tres expiraciones de adquisición en las respuestas de mapa. Hubo 34 expiraciones de adquisición en GPS. |

Los artefactos históricos conservan clasificación por ruta y razón sanitizada, con una sola categoría `unclassified` para mensajes sin código. No hay suficiente información para asignar una causa exacta a los 79 HTTP 500 sin clasificar de la variante R3 con admisión. La nueva reproducción no volvió a observar ese grupo. No hay evidencia que los atribuya a un error de serialización, al motor espacial o al generador. La telemetría nueva conserva el identificador HTTP, la razón conocida y los frames relevantes. `57014` se atribuye a `statement_timeout` solo con el mensaje explícito de PostgreSQL, porque otras cancelaciones comparten SQLSTATE. [W6-R3 baseline](../../output/spec06-w6-r3/baseline.json) · [W6-R3 sin admisión](../../output/spec06-w6-r3/candidate.json) · [W6-R3 con admisión](../../output/spec06-w6-r3/candidate-admission.json) · [Reproducción R4](../../output/spec06-w6-r4/audit-admission.json) · [Candidata R4](../../output/spec06-w6-r4/candidate-qualification.json).

## Consultas y recursos

Los fallos aparecieron en catálogo, recorrido, visitas y cumplimiento. Tres supervisores sintéticos inician en paralelo hasta cuatro lecturas por sesión. La autenticación previa a las lecturas hacía un `SELECT` y un `UPDATE` separado sobre la misma sesión. Se observó `WalSync` en ese `UPDATE` con PostGIS al 0,44 % de un núcleo en la muestra contigua. La inicialización del volumen desechable también registró 38,96 s de sincronización en un checkpoint. Una espera de I/O y un uso bajo de CPU pueden coexistir. El perfil de ráfaga incluye `WalSync` y `WALWrite`, además del tiempo de SQL y commit. El plano de PostgreSQL y el frontend ya usan, respectivamente, filtros de dispositivo/fecha indexados y cancelación de solicitudes obsoletas al cambiar el contexto. El timeout del cliente `pg` puede avisar a JavaScript antes de que el servidor termine una consulta. Al esperar una sentencia real de PostgreSQL se distingue cancelación de SQL de adquisición de conexión.

Los planes del contenedor nominal eligieron `position_event_tenant_device_time` para el recorrido y `client_geofence_current` para la revisión vigente de cada sede. El catálogo resolvió esa relación lateral dentro de una sola consulta, con un escaneo de sedes para ese volumen y un límite paginado. La pantalla GPS refresca cada 120 s solo si está visible y enfocada. El arnés consulta cada 60 s. Las peticiones de selección de mapa y originales tienen cancelación del lado del navegador. Los diagnósticos conservaron la autenticación y el ámbito de cada contexto. [Planes y configuración PostgreSQL](../../output/spec06-w6-r4/nominal-postgis-plans.json).

En Chromium se correlacionaron cuatro HTTP 500 de `gps-capabilities`, `client-capabilities`, capacidades KMZ y `gps-devices`. Los cuatro expiraron en `AdminAuthService.authenticate` por `statement_timeout`, antes del SQL funcional de cada ruta. El mismo paso observó un HTTP 503 en recorrido. Ese intento acabó unos cinco segundos antes de la ráfaga prevista de su propio contenedor. Otra ejecución sí se solapó con los envíos y registró un 500 al pedir el mapa KMZ. Se clasifican por separado la reproducción de la excepción administrativa y la indisponibilidad observada bajo carga. [Correlación de respuestas](../../output/playwright/spec06-w6-r4/results.json) · [Stacks de API](../../output/playwright/spec06-w6-r4/api-errors.json) · [Chromium con ráfaga coincidente](../../output/playwright/spec06-w6-r4/third-results.json).

La cola FIFO de R3 tomaba cuatro permisos para todo el flujo v2/v3, incluidos PoP, cuota, transacción y commit. Una operación lenta ocupaba el permiso durante toda esa secuencia. La espera de admisión quedaba fuera de la métrica de pool y dentro del ACK. Los supervisores y GPS seguían usando las mismas cinco conexiones y el worker sus dos conexiones en la misma instancia de almacenamiento. R3 pasó de 4,49 a 12,68 s de ACK p95 con worker. En la reproducción corta R4 y con admisión, el orden relativo se invirtió, con 17,69 s apagado y 12,85 s activo. La saturación y la cola están demostradas. Atribuir toda la diferencia al worker o a un único ajuste requeriría condiciones de I/O equivalentes. Un ensayo ajeno en el mismo host coincidió con parte de la calificación local y queda como fuente de interferencia.

La metrología R4 conserva latencia del primer intento, intentos fallidos y entrega completa. También corrige la atribución de consultas de mapa y de GPS bajo callbacks compartidos de `pg-pool`. El ensayo corto de admisión guardó las dos fases nominales de una ráfaga y comenzó una fase de 50 por un filtro demasiado amplio. Se interrumpió el controlador y se descartó esa fase. Se corrigió el selector para admitir exclusivamente 25 en esta reproducción.

## Ensayo con las mismas cinco conexiones

| Variante de ráfaga | Worker apagado, ACK p95 | Worker activo, ACK p95 | HTTP 503 de mapa, apagado / activo |
| --- | ---: | ---: | ---: |
| Admisión R3 de cuatro permisos | 17,69 s | 12,85 s | 1 / 0 |
| Candidata R4 con pool compartido | 8,30 s | 9,89 s | 2 / 6 |
| Candidata R4 con tres conexiones exclusivas de GPS mixto y dos para el resto | 10,71 s | 10,46 s | 5 / 7 |

Las tres variantes confirmaron 125/125 posiciones por fase de ráfaga. Separar las conexiones duplicó la latencia total p95 frente al pool compartido, de 17,12 a 42,26 s apagado y de 19,56 a 46,58 s activo. El worker mantuvo su pool de dos. La variante compartida de calificación usó una sesión de supervisor para las tres series, y la variante dividida usó tres sesiones. También hubo diferencias de I/O del host. El cambio de reparto queda descartado como configuración de esta candidata porque no demostró ventaja y mantuvo indisponibilidad cartográfica. El ensayo nominal usa tres sesiones administrativas separadas. [Ensayo 3+2](../../output/spec06-w6-r4/candidate-pool-split.json).

```powershell
$env:GEOPS_W6_R4_RUN = 'candidate-qualification'
pwsh -NoProfile -File scripts/run-spec06-w6-r1-soak.ps1 -CapacityPlan recheck -CapacityCases r4-qualification
```

La reproducción histórica de admisión requiere el código del HEAD de entrada. El arnés instrumentado ejecuta `r4-audit` con la etiqueta `audit-admission`. La fase de calificación agrega una conciliación determinista de 375 y usa una ráfaga de 125 por modo de worker. Estas ráfagas de 24 s no sustituyen el ensayo nominal.
