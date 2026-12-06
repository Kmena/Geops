# W2-K — regresión de laboratorio

## Android y almacenamiento

`storageWave2MigrationMatrix` pasó 0/100/1 000/2 880/10 000 con digest, orden y ciphertext legado preservados; la suite sintética Kotlin cubre cifrado, ACK perdido/parcial, rollover, reinicio simulado, cola llena, espacio físico insuficiente y cortes. Las repeticiones añadieron compactación disparada por cuota de bytes, captura/ACK concurrentes desde dos instancias y rechazo de migración sin reserva física; todas pasaron. Corporate y Personal se ensamblaron como **debug**; Corporate tuvo 17/17 unitarias, Personal declara `NO-SOURCE`. El primer lint detectó `Stream.toList()` incompatible con `minSdk 26`; se sustituyó por `Collectors.toList()` y el gate completo posterior terminó **BUILD SUCCESSFUL, 102 tareas**, incluidos ambos lint. El rebuild del último cambio también terminó **BUILD SUCCESSFUL, 102 tareas**. Evidencia: `output/spec07-w2-results/agent-final-reserve-verified.log`, `agent-capacity-final.log`, `android-app-verified.log` y `android-app-reserve-verified.log`.

## API, contratos y Web

| Gate | Resultado |
|---|---|
| Typecheck API/Web/contratos | PASS |
| Lint Biome | PASS, 38 warnings preexistentes |
| Contratos | PASS |
| Escáner de secretos | PASS final, 1 727 archivos elegibles |
| Unitarias API | PASS, 20+55+2+8 = 85, cero fallos |
| Unitarias Web | PASS, 91/91 |
| Build API/Web/contratos | PASS; Vite advierte chunk >500 kB |

Los primeros intentos de unitarias, security scan y build en sandbox fallaron por `spawn EPERM` al crear procesos hijos; se repitieron con acceso adecuado y pasaron. Esas fallas de entorno no se ocultaron ni se corrigieron alterando pruebas.

Un runner final se inició con la caché Gradle montada en la ruta equivocada y se detuvo antes de ejecutar pruebas; `agent-final-reserve.log` conserva solo el arranque de Gradle. La repetición con el montaje original es `agent-final-reserve-verified.log` y pasó.

## PostgreSQL/PostGIS, GPS y SPEC-06

PostGIS 18.6 en contenedor descartable `geops-spec07-w2-db`, base `geops_verify_7201`, 44 migraciones. El primer comando llegó durante el reinicio de inicialización del contenedor y falló antes de crear el ledger; la repetición aplicó 44/44. Siete suites GPS (política, health, configuración, eventos, mezcla, operaciones y continuidad) terminaron **exit 0**. El test comercial exigía una base nueva para aplicar él mismo la migración 0024; su primer intento sobre `7201` migrada falló en esa precondición, por lo que se creó `geops_verify_7202` vacía. Los logs individuales quedan en `output/spec07-w2-results/postgis-*.log`. W1 ya había validado 44 migraciones, GPS, SPEC-06, Web y Chromium; W2 no cambia backend ni reglas comerciales, pero repitió la integración aplicable.

En `7202`, cinco suites comerciales pasaron y el dashboard falló en el umbral local de p95 7 días <1 500 ms mientras corría el benchmark Kotlin. El test agrega 10 000 filas GPS sintéticas y no es reanudable sin duplicarlas, así que `7203` comenzó vacía. Allí **8/8 suites** pasaron: catálogo cliente, rutas, agenda, evaluación, vínculos GPS, dashboard (76 checks; p95 1/7/31 días = 955/835/1 118 ms), visitas extra R2 (27 checks) y worker W5 (18 checks). La diferencia de latencia en el mismo host es un límite de reproducibilidad, no evidencia de una regresión funcional. Ningún worker operativo fue activado.

CI remoto, instalación Android E2E, upgrade firmado/MDM y ensayo físico Moto G06: **SKIP/PENDING_VERIFICATION**, fuera de laboratorio local disponible. No se redujo cobertura ni se modificaron casos para ocultar regresiones. El estado de autorización offline v2 y memoria a 86 400 se consignan como bloqueos separados, no como pases de regresión.
