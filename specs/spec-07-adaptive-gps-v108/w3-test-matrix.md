# W3 — Matriz de pruebas

| Escenario | Estado | Evidencia/límite |
|---|---|---|
| Primera referencia; 10/25/45/49/50/51/55 m; acumulación desde ancla | PASS_JVM | `movementFilterTest`, clasificación sombra |
| Coordenadas inválidas, gran distancia, precisión 100 m, fix anterior | PASS_JVM | Clasificación desconocida sin avance |
| Referencia tras ACK y reapertura | PASS_JVM | Diario AES-GCM, mismo ID |
| Reposo 24 h, movimiento 2/4/8/12 h, offline 48 h/7 días | PASS_SIMULATED_SHADOW | Conteos de proyección; no hay ahorro real |
| Corporate/Personal debug | PASS_BUILD_LOCAL | Sin nueva autorización ni cambio de política |
| Diagnóstico API `last_valid_observation_at` opcional | PASS_API_UNIT_9 | Reposo válido sin `GPS_CAPTURE_STALE`; valor inválido rechazado |
| Callbacks inválidos con GPS válido ausente | PASS_ANDROID_UNIT | Umbral v16, frescura de fix separada |
| GPS perdido/recuperado, reboot Android, proceso terminado | PENDING_ANDROID_FIELD | Mecanismo v16 conservado |
| Cruces geozona 20/30 m, 600 s y huecos | PENDING_CONTRACT | Originales conservados; nuevo contrato no existe |
| Cuota/almacenamiento lleno, revocación, Personal fuera de jornada | PASS_EXISTING_REGRESSION | No se cambió ruta de autorización/cola; falta reensayo físico |
| Reducción real de registros/bytes, memoria, CPU/RSS | FAIL_TARGET | Clasificación sombra no descarta trayectoria |
| Migraciones y contratos GPS PostGIS vigentes | PASS_SYNTHETIC | 45 migraciones, ingesta mixta 70, continuidad 52; volumen retirado |
| Equivalencia PostGIS de evidencia comercial compacta W3 | PENDING_CONTRACT | El wire compacto todavía no está implementado |

Ninguna simulación temporal equivale a prueba física. La matriz no certifica 30 días, MDM ni Moto G06.
