# Protocolo físico de 48 horas — Motorola Moto G06

## Preparación W6 para W7 — aún no ejecutada

ADB confirmó en el Moto G06 conectado `com.geops.corporate` 1.0.7.9/versionCode 16, certificado SHA-256 `539cc2a13063cc67a58749d96179e5b928dd1daef7e70bc21f4089f0a3374be8`. Esta fue una inspección de APK sin instalación ni lectura de datos privados. Antes de una instalación W7 autorizada: confirmar historial de publicación, MDM, identidad/tenant, permiso fino/background, política firmada, estado de captura, alias AndroidKeyStore accesibles, conteo/IDs/digest de pendientes, referencia de movimiento, outbox Alive y compatibilidad v4 del backend de laboratorio. Exigir firma idéntica y versionCode superior al máximo publicado; el debug local `1.0.7.7`/14 tiene firma distinta y no sirve para actualizar la instalación actual. Preparar corrección hacia adelante antes de instalar.

Con autorización W7 separada, actualizar **in-place** desde la base actual 1.0.7.9 sin desinstalar ni limpiar datos. Verificar identidad, política, claves, diarios, pendientes y listener antes/después de reinicio offline; después reconciliar cada ID con ACK y backend. Si falla la lectura de clave/diario, detener captura nueva y preservar todos los archivos para diagnóstico. El período físico de 48 h cubre pantalla apagada/Doze, estacionario, caminar, vehículo, GPS ausente/recuperado, Wi-Fi sin Internet, ausencia de red, reconexión, backlog, reinicio autorizado, heartbeat, batería, RSS/heap, CPU, temperatura disponible y huecos reales. Comparar los mismos escenarios con 1.0.7.9 y medir fix válido además del intento de recuperación. No calibrar 120/180/300/600 s hasta obtener esta evidencia. W6 no ejecuta instalación ni la prueba física.

## Preparación W4-R2 + W5 — comparación v1.0.7.8 / v1.0.8, pendiente de autorización física

En dos Moto G06 exclusivos de laboratorio con mismo Android, permisos, política firmada y condiciones controladas, documentar package, firma, versión, batería, red, MDM y reloj. Preparar la comparación v1.0.7.8 frente al candidato v1.0.8, una vez identificados sus artefactos verificables y autorizada la instalación de laboratorio; este cierre solo produjo builds debug con la versión actual del repositorio. Medir requests HTTP reales, cabeceras, payload, retransmisión, ACK GPS/Alive separados, IDs y cola antes/después de reinicio. Ensayar pantalla apagada, reposo, marcha a pie y vehículo, pérdida de GPS, ausencia/Wi-Fi sin Internet, recuperación de red, reinicio autorizado y permanencia prolongada.

Registrar en tiempo monotónico solicitud GPS, callback, fix válido/rechazado, persistencia, movimiento, proveedor, renovación a 180 s, alternativa a 300 s, alerta 120/600 s, cooldown y regreso al preferido. Reproducir huecos de 7m42 y 10m17 sin interpolar visita; verificar que validación de precisión y 600 s comerciales siguen iguales. Medir batería, RSS/heap, CPU y temperatura disponible con pantalla encendida/apagada y Doze. Toda prueba requiere dispositivo de laboratorio autorizado; la simulación no calibra Moto G06. Detener ante pérdida de pendientes o reactivación sin autorización.

## Adenda W4-R1 pendiente de campo

En Moto G06 exclusivo de laboratorio, con APK debug Corporate y política MDM firmada, registrar durante 48 h IDs/tiempos de todos los fixes, trayectoria >50 m, evidencia compacta, ACK y bytes del diario. Incluir 10 min inmóvil, cruce <50 m de geozonas de 60 y 100 m, GPS apagado, proceso terminado, reinicio offline, Wi-Fi sin VALIDATED, revocación válida, almacenamiento lleno y recuperación. Comparar evaluación SPEC-06 de los mismos fixes en modo legacy y compacto y verificar 600 s nominales, jitter 60 s, energía, RSS y escrituras físicas. Repetir con Personal para confirmar aislamiento. No ejecutar sobre dispositivos ni datos operativos; el estado permanece `PENDING_FIELD`.

## Adenda W3-R1 + W4, pendiente de ejecución física

En un Moto G06 exclusivo de laboratorio y autorizado, verificar radio mínimo 60 m sin alterar geozonas operativas, cruces <50 m, equivalencia de visitas con lotes compactos, 600 s solicitados frente a tiempos reales, Alive sin GPS, Wi-Fi con INTERNET y sin VALIDATED, reconexión con backlog, jitter entre 25/50/100 dispositivos y ACK/compactación/reboot. Registrar bytes HTTP, número de requests, heap/RSS, consumo y digest de pendientes. Mantener worker comercial operativo apagado. La simulación y los builds debug no certifican esta matriz.

## Adenda W3 — protocolo exclusivo de laboratorio

Sin tocar dispositivos operativos, preparar fixtures de reposo 1/8/24 h, 10/25/49/50/51/55 m, caminata, vehículo, pérdida real de GPS, reinicio offline, ACK/compactación, almacenamiento lleno y revocación. Registrar solicitud/callback/fix válido/posición/evidencia comercial por separado. Para geozonas ensayar entrada 20 m, salida 30 m, cercanas/superpuestas, 600 s acumulados y huecos. Comparar los mismos fixes con SPEC-06 antes de activar descarte. La duración simulada no equivale a ensayo físico ni certifica Moto G06. Medir memoria retenida tras GC y RSS además de pico de heap, sin alterar la cuota W2.

## Adenda W2-R2 — exclusivamente laboratorio autorizado

Medir en Moto G06 o equipo exclusivo autorizado: agotamiento por registros, bytes y reserva física; apertura única de incidente; listener retirado sin reinicios repetidos; reboot offline; proceso terminado; actualización in-place; ACK parcial/lost; compactación y reanudación <70 % con foreground permitido por Android; ausencia de reanudación tras revocación. Registrar heap/RSS, I/O, CPU, espacio temporal, batería, horas originales y conteos/digests. Las simulaciones JVM no sustituyen estas pruebas físicas. No tocar dispositivos operativos.

Ejecución futura en piloto autorizado por ManageEngine; W0 solo prepara protocolo. Registrar modelo/build Android, versión APK, package, versionCode, firma, política MDM, permisos, batería y hora fiable antes del inicio. Conservar identidad y datos; no desinstalar. Definir observador y cadena de custodia de exportes diagnósticos sin credenciales/coordenadas innecesarias.

## Matriz temporal

| Bloque | Condición | Evidencia mínima |
|---|---|---|
| Inicio | estacionario, pantalla encendida/apagada | solicitudes, callbacks y fixes válidos originales |
| 0–8 h | inmóvil prolongado con Wi-Fi utilizable | permanencia, heartbeat, cola/ACK, batería |
| 8–16 h | paseo a pie y vehículo | movimiento acumulado >50 m, geozona, saltos/precisión |
| 16–24 h | Wi-Fi sin Internet/portal, después ausencia total de red | captura y persistencia independientes, cola creciente |
| 24–32 h | GPS ausente con red presente; recuperación GPS | estados, watchdog, cooldown, primer fix nuevo, sync |
| 32–40 h | red recuperada con backlog; cambio Wi-Fi/datos cuando posible | primer intento, lotes, ACK parciales, drenaje |
| 40–48 h | pantalla apagada, reinicio autorizado, reposo y movimiento | continuidad tras reboot, referencia persistente, claves/identidad |

Repetir variantes con dispositivo exclusivamente Wi-Fi. Acompañar con ensayos offline controlados de 10/30/60 min, 8/24/48 h y >48 h **solo si la autorización de política lo permite**; documentar explícitamente el límite offline de 12 h de la base y no confundirlo con expiración de cola.

## Registro y aceptación

Para cada minuto registrar solicitud, callback, fix válido/rechazado, hora de captura/recepción, precisión, movimiento/permanencia, persistencia, provider, red, heartbeat, disparo sync, intento, ACK, pendientes, CPU/RSS, batería y temperatura disponible. Correlacionar por IDs y reloj monotónico; conservar evidencia de huecos de 7–10 min y el estado Android/MDM sin concluir causa solo por ausencia de callback. Un bloque PASS exige trazabilidad captura→archivo→transmisión→ACK y ninguna pérdida/duplicado comercial. App abierta por sí sola no es PASS. Reportar intervalos sin evidencia como discontinuidad, sin acreditar permanencia. Comparar visitas estacionarias 15 min, entrada/salida de geozona <50 m y evidencia acumulada no consecutiva con SPEC-06.
