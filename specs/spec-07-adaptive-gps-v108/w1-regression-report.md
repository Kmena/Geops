# W1-F — regresión comparada

## Resultado por dominio

| Dominio | Baseline independiente | Integrado | Estado |
|---|---|---|---|
| API, contratos, seguridad estática | Ambas fuentes PASS | Typecheck, lint, contratos, scan, 55+8 unitarias PASS | PASS_LAB |
| GPS ingesta, RBAC, ACK, MDM | SPEC-06 77 eventos; GPS v16 76; MDM PASS ambos | 80 eventos; MDM PASS en base nueva | PASS_LAB |
| Continuidad GPS | SPEC-06 50; GPS v16 52 | 52 en base nueva; primer intento reutilizó fixture y falló | PASS_LAB con incidente de arnés trazado |
| Persistencia cifrada, rollover, anclas | 5 tareas JVM sintéticas PASS en cada fuente | 5 tareas JVM PASS; 4 320 pendientes cifradas, reinicio, ACK perdido | PASS_LAB |
| Corporate y Personal | Debug build, unitarias disponibles y lint PASS en cada fuente | Debug build/lint PASS; 17 tests Corporate (0 fallos), Personal sin fuente de unitarias | PASS_LAB para build; privacidad in-place no probada |
| Comercial, mapa y worker | Web 91 en integrado; SPEC-06 browser fuente PASS; W6-R2 histórico | 6 integraciones PostGIS, R2 27, worker W5 18 y Chromium W6-R1 22 PASS | PASS_LAB |
| Migraciones | SPEC-06 44; GPS v16 42; upgrade poblado SPEC-06 PASS | 44 limpia, GPS 42→44 con tres filas preservadas | PASS_LAB parcial de conservación |
| Rendimiento | W6-R2 histórico y dos controles SPEC-06 contemporáneos | Cinco fases, 1 245/1 245, 0 pérdidas/duplicados; ACK y pool de reconexión y distribuido activo mejores que controles mismo host | PASS_LAB limitado; W6-R3 pendiente |

No se redujo cobertura ni se eliminaron pruebas. La prueba de continuidad que falló en fixture reutilizado se repitió en una base limpia; la causa precisa del cuerpo HTTP del primer intento no quedó capturada. Por ello el reporte conserva el incidente en vez de ocultarlo. No hay evidencia de regresión reproducible en esa suite después de aislarla.

La primera corrida comercial encontró 401 en una prueba de rutas después de una interrupción de varias horas del laboratorio. La repetición completa con base nueva pasó y terminó exit 0. El primer fallo es compatible con caducidad de sesión durante la interrupción; no se confirmó su causa exacta. El mismo escenario pasó sin alterar código.

No se ejecutaron workflows remotos de CI/CD ni firma de APK release. Los gates locales de build, lint, typecheck, contratos, scan, unitarias, integración, E2E, migraciones y artefactos debug se ejecutaron; los workflows antiguos de publicación GPS v16 se excluyeron deliberadamente de W1.

## Límites posteriores a W1

- El upgrade GPS 42→44 conservó tres posiciones con digest idéntico antes/después; snapshot y restauración 0042 reprodujeron el mismo digest y el CLI GPS v16 aceptó la base restaurada. La compatibilidad comercial se verificó con el fixture SPEC-06 y sus regresiones PostGIS/worker.
- La muestra de 25 dispositivos pasó la conciliación de IDs/timestamps, sin pérdida ni duplicados. Los p95 >2 s, HTTP 500 y variabilidad de reconexión siguen abiertos en SPEC06 W6-R3. La muestra de 300 s y el laboratorio no certifican operación ni reemplazan la calibración física.
