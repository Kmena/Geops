# Alcance funcional y técnico

## Adenda W4-R2 y W5 — laboratorio

Un lote wire v4 puede transportar `diagnostic_snapshot` opcional, autenticado por el mismo PoP y validado por el contrato Alive estricto. La respuesta conserva los campos GPS previos y añade `diagnostic_ack` o `diagnostic_error`. El servidor persiste recibos de ambos dominios por separado; el cliente solo retira cada dominio tras su propio ACK. Sin posiciones, Alive conserva `/v1/device/diagnostics/snapshots`. GPS v1/v2/v3 y APK existentes no cambian.

El watchdog Corporate mide intervalos desde la última lectura válida con `elapsedRealtime`, y separa callback, fix válido, fix persistido, intento de recuperación y ACK. A los 120/180/300/600 s aplica advertencia, renovación, alternativa y alerta crítica, con cooldown y permisos/política/cuota como gates. Una renovación no crea posición ni permanencia comercial. La primera lectura válida posterior se conserva con sus ID/tiempo originales y solicita sync solo si existe red utilizable. Los umbrales son provisionales hasta Moto G06 físico.

## Adenda W4-R1 — captura y evidencia

En laboratorio Corporate debug con autorización MDM firmada, la primera observación GPS válida crea trayectoria; las siguientes crean trayectoria solo si el desplazamiento desde la referencia persistida es estrictamente >50 m. Toda observación estacionaria o de movimiento incierto se conserva como evidencia comercial compacta con ID, tiempo, coordenadas, precisión, sesión y ancla originales. Un Alive puede informar observación y cola sin convertirse en trayectoria. El backend conserva evidencia fuera de `position_event` y SPEC-06 evalúa ambas fuentes con la regla existente de 600 s y radios 60/100 m. Personal, datos legacy, retención, cuota y pendientes conservan sus garantías. La activación actual está limitada a `BuildConfig.DEBUG`; la liberación requiere equivalencia PostGIS de la ingesta nueva, ahorro medido y gates W2.

## Adenda W3 — autorización de laboratorio y estado

W3 está autorizado expresamente pese a W2 `PARTIAL_LAB`. Su alcance actual es el filtro de trayectoria >50 m y su evidencia comercial; sync 600 s y Alive Signal quedan para W4. La implementación incremental ha introducido distancia Haversine, clasificación de movimiento y referencia en metadatos AES-GCM independiente de ACK, sin descartar todavía `LOCATION`. El gate de salida es equivalencia de 600 s/geozonas en servidor con un contrato compacto versionado; mientras permanezca abierto no se activa reducción de posiciones y `SPEC07_W3_STATUS=PARTIAL_LAB`.

## Adenda W2-R2: capacidad segura y puertas de seguridad

Al primer rechazo seguro de la cola por registros, bytes o reserva física, se persiste una pausa y se desregistra GPS sin borrar pendientes; la subida y la actualización de política continúan. La reanudación exige autorización vigente, condiciones Android, espacio físico y ocupación estrictamente inferior al 70 % por bytes y registros. El incidente `GPS_EXTENDED_DEAD_TIME_STORAGE_FULL` conserva ID, inicio y ciclo `OPEN/RECOVERING/RESOLVED`; su integración remota crítica y cierre confirmado aún son puertas de W2-R2. La cuota sigue en 128 MiB/100.000 registros y reserva de 64 MiB.

Una marca independiente en AndroidKeyStore impide aplicar una política Corporate no revocatoria anterior después de un commit exitoso. La doble falla de checkpoint/diario, la ventana entre commit y marca, el ACK de revocación aplicada y la conciliación restringida de evidencia ambigua siguen pendientes; no constituyen criterios aprobados para release. Personal conserva 12 h y jornada. W3, 50 m, transmisión 600 s, Alive Signal y worker comercial operativo permanecen fuera de esta wave.

## Adenda W2-R1: continuidad Corporate y límites de esta wave

La autorización aprobada para Corporate MDM previamente autorizado persiste hasta una nueva política válida o revocación explícita verificable. La captura continúa sin red, con token API vencido o servidor/ManageEngine inaccesibles, incluso después de 12 h, 48 h, 7 días o 30 días, sujeta a Android, GPS, permisos, batería y capacidad física. Ninguna de esas fallas de comunicación revoca la captura. Personal conserva su límite offline de 12 h, jornadas y restricciones fuera de jornada. Toda transmisión sigue requiriendo autenticación válida y TLS.

La autoridad Corporate debe ser firmada por el servidor y ligada a dispositivo, instalación y tenant, con secuencia y revisión, contenido original, evidencia de recepción/aplicación y revocación durable. El cliente rechaza manipulación, replay, rollback, cruce de identidad/tenant y cambio de reloj que intente reactivar seguimiento. La política principal y su respaldo cifrado se escriben atómicamente y se recuperan sin perder pendientes; la imposibilidad de recuperar una autoridad válida impide iniciar seguimiento. Una revocación válida detiene captura y conserva la cola para conciliación autorizada.

El backend evalúa la revisión conocida al capturar y conserva IDs y timestamps originales. Una política nueva o revocación remota no se aplica retroactivamente como si el dispositivo desconectado la hubiera recibido; se registran por separado emisión, recepción verificable y aplicación. La evidencia ambigua o rechazada permanece en estado explícito para revisión restringida. La identidad, tenant, coordenada, precisión, idempotencia y controles temporales se mantienen.

La cuota W2 permanece en 128 MiB/100 000 registros y reserva física de 64 MiB, con alertas 70/85/95/100 %. Se ensayan 100, 1 000, 10 000, 43 200, 54 000, 86 400 y 100 000 registros y mezcla de tipos; 100 000 es límite configurado, no capacidad física garantizada. W2-R1 no inicia W3 ni modifica filtros >50 m, sync 600 s, Alive Signal o evaluación comercial de 600 s.

SPEC-07 prepara Corporate 1.0.8 mediante W0 documental. Se conservan la autorización de captura, el registro de dispositivo, la identidad de instalación, las claves, la cola cifrada y los contratos SPEC-06. Ninguna frecuencia solicitada garantiza callbacks o ejecución exacta de Android.

## Alcance autorizado W3-R1 + W4

Toda geozona circular comercial nueva debe tener radio >=60 m; el valor inicial es 100 m. El API rechaza radios menores y expone el límite, mientras que las revisiones históricas se leen sin alteración. La trayectoria representa únicamente la primera observación válida y desplazamientos estrictamente >50 m desde su referencia persistida; la evidencia comercial conserva cada fix necesario para reproducciones exactas de SPEC-06, incluso cruces menores de 50 m y huecos. La transmisión nominal es 600 s, con desfase estable por instalación, recuperación anticipada y reintentos con backoff; los ACK deben gobernar el borrado. Un Alive identifica comunicación y estado, no GPS nuevo ni permanencia. Corporate mantiene continuidad autorizada y Personal su jornada/límite de 12 h. Ninguna funcionalidad W3-R1/W4 se considera PASS sin pruebas de equivalencia y reducción real.

El wire v4 probado en laboratorio agrupa campos repetidos de sesiones y posiciones nuevas Corporate MDM, manteniendo los originales cifrados localmente y cada observación en `position_event`. El API usa el flujo de ingesta v3 tras expandir las tuplas. No es el formato durable de evidencia comercial solicitado; el filtro sigue en sombra y la reducción total de red, almacenamiento y registros queda pendiente de medición. Los pendientes anteriores no se reescriben.

## Requisitos

1. **Captura independiente (GPS-001/002):** solicitar ubicación cada 60 s durante la ventana autorizada aun sin Internet. Distinguir solicitud, callback, fix válido/rechazado/antiguo, persistencia y clasificación. La conectividad nunca reinicia el motor de captura ni elimina cola.
2. **Movimiento y permanencia (GPS-003–005):** nuevo punto de movimiento solo si la distancia geográfica respecto de la última referencia persistida es **>50 m** y la calidad permite atribuir el cambio. Igual a 50 m no cumple. Cada fix válido conserva hora original, precisión e identidad como evidencia de permanencia o movimiento. La referencia se recupera tras proceso y reboot. Estar a menos de 50 m no acredita permanencia dentro de una geozona.
3. **Almacenamiento (GPS-006):** cifrado, escritura atómica, IDs estables, capacidad y alertas. No eliminar pendientes por 48 h; fallar de forma visible al llegar al límite y estudiar ampliación sin destruir evidencia. Los límites de autorización offline actuales son un problema distinto de retención.
4. **Sincronización (GPS-007–009/013/014):** objetivo periódico 600 s; disparo extraordinario tras red utilizable o GPS recuperado con red; un drenaje por identidad, disparadores consolidados, desfase estable de periódico, backoff/jitter para reintentos. Solo ACK persistido y IDs aceptados/duplicados cierran registros; ACK parcial conserva resto. La recuperación de red no espera necesariamente toda la ventana periódica.
5. **Heartbeat y estados (GPS-010/011/019):** señal cada 600 s con conectividad utilizable y sin coordenadas sintéticas. Captura, movimiento, transmisión y comunicación del servidor son estados independientes. Un heartbeat no prueba movimiento ni permanencia comercial. Logs y contadores acotados sin coordenadas ni secretos.
6. **Proveedor (GPS-012):** watchdog por ausencia de callback y de fix válido; recuperación gradual del listener con cooldown, backoff y diagnósticos. Umbrales 120/180/300/600 s son propuestas de laboratorio, no calibración.
7. **Compatibilidad (GPS-015–018):** conservar la evidencia de 600 s acumulados dentro de geozona y jornada autorizada de SPEC-06, discontinuidades y hora de captura; no activar uso comercial operativo sin calibración. Corporate y Personal mantienen package IDs y políticas propias. Actualizar in-place mediante firma y versionCode verificados, preservando v1.0.7.8 pendiente.
8. **Recursos (GPS-020):** medir ACK, pool PostgreSQL, CPU, batería, bytes, almacenamiento y consultas antes de afirmar ahorro.

## Criterio W0

Entregar auditoría verificable, arquitectura, contratos, trazabilidad, protocolo de actualización, campo y gates. La implementación y validación física pertenecen a waves posteriores. Ver [test-plan.md](test-plan.md).
