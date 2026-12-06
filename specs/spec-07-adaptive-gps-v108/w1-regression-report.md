# W1-F — regresión comparada

## Resultado por dominio

| Dominio | Baseline independiente | Integrado | Estado |
|---|---|---|---|
| API, contratos, seguridad estática | Ambas fuentes PASS | Typecheck, lint, contratos, scan, 55+8 unitarias PASS | PASS_LAB |
| GPS ingesta, RBAC, ACK, MDM | SPEC-06 77 eventos; GPS v16 76; MDM PASS ambos | 80 eventos; MDM PASS en base nueva | PASS_LAB |
| Continuidad GPS | SPEC-06 50; GPS v16 52 | 52 en base nueva; primer intento reutilizó fixture y falló | PASS_LAB con incidente de arnés trazado |
| Persistencia cifrada, rollover, anclas | 5 tareas JVM sintéticas PASS en cada fuente | 5 tareas JVM PASS; 4 320 pendientes cifradas, reinicio, ACK perdido | PASS_LAB |
| Corporate y Personal | Debug build, unitarias disponibles y lint PASS en cada fuente | Debug build, unitarias disponibles y lint PASS, exit 0 | PASS_LAB |
| Comercial, mapa y worker | Web 91 en integrado; SPEC-06 browser fuente PASS; W6-R2 histórico | 6 integraciones PostGIS, R2 27, worker W5 18 y Chromium W6-R1 22 PASS | PASS_LAB |
| Migraciones | SPEC-06 44; GPS v16 42; upgrade poblado SPEC-06 PASS | 44 limpia, GPS 42→44 con tres filas preservadas | PASS_LAB parcial de conservación |
| Rendimiento | W6-R2 histórico | Muestra 25 dispositivos pendiente | PENDIENTE |

No se redujo cobertura ni se eliminaron pruebas. La prueba de continuidad que falló en fixture reutilizado se repitió en una base limpia; la causa precisa del cuerpo HTTP del primer intento no quedó capturada. Por ello el reporte conserva el incidente en vez de ocultarlo. No hay evidencia de regresión reproducible en esa suite después de aislarla.

La primera corrida comercial encontró 401 en una prueba de rutas después de una interrupción de varias horas del laboratorio. La repetición completa con base nueva pasó y terminó exit 0. El primer fallo es compatible con caducidad de sesión durante la interrupción; no se confirmó su causa exacta. El mismo escenario pasó sin alterar código.

## Pendientes antes de cierre

- Cotejar conservación de datos GPS y comerciales tras upgrade, con el mismo algoritmo de digest cuando esté disponible.
- Ejecutar y documentar la muestra de 25 dispositivos; mantener abiertos p95 >2 s y HTTP 500 históricos de W6-R2.
