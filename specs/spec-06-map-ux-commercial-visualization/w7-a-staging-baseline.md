# W7-A · Línea base de staging

**`STAGING_BASELINE=PARTIAL`.** Lectura del controlador del 7 de diciembre de 2026. La última promoción registrada ocurrió el 2 de diciembre a las 13:25, hora de Guatemala. Puerta de recuperación `open` y servicios API, Web y DB `running/healthy`.

| Elemento | Referencia observada |
| --- | --- |
| Aplicación activa | `97e1b26f07b92cad8f4377e328075ce5f66893d4` |
| Promoción activa | `9fbc315a27ce6fa3dedba1768d81885c37342581` |
| API | `ghcr.io/kmena/geops-api@sha256:5652fe99ddc4b58999218a59d3b4fada7014da542b052430ec44faabbe56ea52` |
| Web | `ghcr.io/kmena/geops-web@sha256:932196780d7157e7c69d24b4a6e88adb8ac8257a5c7bd6d2eacbd64ca6a65d00` |
| PostgreSQL/PostGIS | Referencia `postgis/postgis:18-3.6`, id de imagen `sha256:60f6ad1d21ea86a67d47780b9a0d1e1d200500f62b19293fa834d0dea80b8677`. El estado de salud confirma disponibilidad. Faltan consultas privilegiadas de versión y configuración efectivas. |
| Ledger anterior y posterior | 0042 en ambos cortes. SHA-256 `1589cb3bf483e171b4e50aa0e33c06f71e504564b4a6e402eda4ecb4e5ac21a8`. Coincide con el inventario de 42 archivos del SHA activo. |
| Worker | La política de W7-A lo exige apagado. `check/status` no enumeran todos los procesos del proyecto. La verificación debe distinguir el programador de visitas preexistente en la API del worker comercial de SPEC-06. |
| Pool de referencia | El entry point del SHA activo declara cinco conexiones, adquisición de 2 s y lectura del driver de 2 s. W6-R5 declara cinco conexiones, adquisición de 2 s, `statement_timeout` de 2 s y lectura de 5 s. Las esperas y conexiones reales de staging quedan sin medir. |
| Salud y latencia | HTTP 200 en la raíz Web y en las dos rutas de salud. TTFB cercano a 24 ms en esas sondas. Latencia GPS, disponibilidad de rutas cartográficas autenticadas, pool, conexiones, CPU de contenedores e I/O/WAL de PostgreSQL quedan sin medir. |

La línea base nominal de 25 dispositivos queda pendiente por el gate de aislamiento. Una consulta al final confirmó los mismos digests, ledger, gate y servicios saludables. [Estado inicial](../../output/spec06-w7-a/controller-status.json) · [Estado final](../../output/spec06-w7-a/postflight-status.json) · [Ledger comparado](../../output/spec06-w7-a/ledger-comparison.json).
