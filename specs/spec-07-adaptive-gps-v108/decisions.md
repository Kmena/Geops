# Decisiones y aprobaciones

## W7-A — mecanismo de firma recuperado (7 diciembre 2026)

Se mantiene el almacén debug persistente de SPEC-04 como mecanismo histórico de las APK Corporate v15/v16. No se crea ni sustituye clave. La coincidencia debe comprobarse en el certificado de una APK generada, además del hash del archivo de almacén. La versión instalada 16 es el piso verificable; 17 queda sin asignar hasta consultar códigos publicados y reservados en ManageEngine. La recuperación de firma no autoriza instalar, publicar o iniciar W7-B. Véase [w7-a-signing-recovery-report.md](w7-a-signing-recovery-report.md).

## W6 — decisión de cierre de laboratorio (7 diciembre 2026)

W6 reutiliza funcionalidad y pruebas W1–W5 sin modificar parámetros GPS, regla comercial o backend operativo. La inspección ADB posterior confirmó Corporate instalado **1.0.7.9/16** y certificado SHA-256 `539cc2a13063cc67a58749d96179e5b928dd1daef7e70bc21f4089f0a3374be8`. El usuario eligió esta versión como base actual; 1.0.7.8/15 queda histórica. El debug local 1.0.7.7/14 lleva un certificado distinto y no puede actualizarla. No asignar versionCode definitivo ni firmar release hasta verificar máximo publicado y obtener firma candidata idéntica a la instalada. El backend sin v4 debe conservar pendientes y bloquear instalación operativa, sin degradar evidencia v4 a v3. La recuperación será hacia adelante con mismo certificado y versionCode mayor, conservando identidad, AndroidKeyStore y diario; no se supone rollback por reinstalación antigua. W6 queda parcial; W7 y W8 requieren autorización separada.

## W4-R2 y W5 — autorización de laboratorio

Se autoriza consolidar Alive con un lote GPS v4 mediante campo aditivo opcional y recibo `diagnostic_ack` independiente. El endpoint Alive original continúa para envío sin GPS y clientes legacy. Un error de diagnóstico no bloquea un GPS válido: se informa `diagnostic_error` y el outbox retiene el snapshot. Un ACK parcial de diagnóstico no confirma posiciones, y un ACK GPS no elimina Alive. La repetición conserva secuencia/ID y recibos idempotentes. La medición de HTTP se realiza por loopback real; no se atribuye ahorro de bytes de payload cuando crecen.

W5 sustituye la espera Corporate Fused de 12 min por advertencia a 120 s, renovación a 180 s, alternativa a partir de 300 s y alerta crítica a 600 s, medidos desde la última lectura válida con reloj monotónico. Callback rechazado, Alive, red o reinicio de listener no reinician ese reloj. La renovación exige autorización, permiso y capacidad de almacenamiento; los intentos tienen cooldown acotado sin desactivar permanentemente la captura. GPS_PLATFORM y NETWORK_PLATFORM se ensayan como alternativas sin asumir Internet ni aceptar fixes obsoletos. Umbrales físicos Moto G06 y gates W2 siguen abiertos. No se autorizan W6–W8 ni intervención operativa o SPEC-06.

## W3 — autorización y decisión de seguridad

El propietario autorizó W3 exclusivamente en laboratorio el 7 diciembre 2026, aunque W2 siga `PARTIAL_LAB`. W3 se limita a captura adaptativa, filtro >50 m, referencia, recuperación GPS, evidencia comercial y medición. Transmisión a 600 s y Alive Signal pertenecen a W4. No hay release, instalación, ManageEngine ni despliegue.

El motor SPEC-06 consume cada `position_event` original para geozonas y 600 s acumulados; Android no dispone del catálogo completo. Una observación a <50 m puede cruzar un límite. Por ello el filtro opera primero en **clasificación sombra**: cada fix autorizado sigue siendo `LOCATION` hasta que un contrato compacto versionado, ingesta y evaluación comercial demuestren equivalencia. La referencia se adelanta solo junto con una escritura duradera de la posición que la respalda. Esta decisión conserva la evidencia y deja W3 parcial; ninguna cifra de reducción teórica se presenta como ahorro real.

El umbral geodésico propuesto es >50 m, con tolerancia numérica submicrométrica. Se califica movimiento solo con precisión <100 m, alineada con la evaluación comercial existente; observaciones de menor calidad siguen el contrato GPS actual y se clasifican `MOVEMENT_UNKNOWN` en sombra. El umbral y calidad requieren ensayo físico antes de activar el filtro.

## W2-R2 — autorización expresa del propietario

- Corporate MDM conserva la última autorización corporativa auténtica sin vencimiento offline automático. Personal mantiene sus 12 horas y jornadas. Ningún fallo de red, API o MDM equivale a revocación.
- El primer límite seguro de registros, bytes, espacio físico o espacio temporal suspende nuevas solicitudes GPS. La cola pendiente permanece intacta; la suspensión no revoca la política. Tras ACK válidos y capacidad verificada, la captura se reanuda automáticamente con histéresis inicial al 70 % y autorización vigente.
- Una suspensión por espacio crea un incidente durable e idempotente `GPS_EXTENDED_DEAD_TIME_STORAGE_FULL`, severidad `CRITICAL`, con comienzo y finalización reales. El estado de almacenamiento, conectividad, transmisión y autorización permanece separado; no se interpolan posiciones ni se acredita permanencia comercial durante el hueco.
- Completar anti-rollback, recuperación de última política válida, ACK de revocación y conciliación restringida sin aceptar ni borrar evidencia ambigua tácitamente. Los objetivos de heap son ≤192 MiB para 54 000 a 256 MiB y ≤384 MiB para 100 000 a 512 MiB; cualquier incumplimiento queda explícito.
- Se mantienen 128 MiB, 100 000 registros y reserva física de 64 MiB. W2-R2 no autoriza W3, despliegue, instalación, ManageEngine, worker comercial operativo, filtro 50 m, sync 600 s, Alive Signal nuevo ni cambio de la regla comercial de 600 s.

**Resultado de laboratorio:** la decisión de pausa quedó implementada parcialmente; el margen de heap de 25 % falló en 54.000/256 y 100.000/512. Antirollback transaccional, doble falla de política, ACK de revocación y conciliación restringida siguen como puertas abiertas. Véase [w2-r2-final-report.md](w2-r2-final-report.md). Esta ejecución no constituye aprobación de release ni W3.


## W2-R1 — autorización expresa del propietario

Esta adenda sustituye, solo para Corporate MDM con prueba válida, la decisión histórica de W2 que mantenía el límite offline de 12 horas. Las secciones W1/W2 siguientes documentan el estado anterior; Personal conserva ese límite.

- Para **Corporate previamente autorizado y administrado por MDM**, la última política corporativa auténtica y aplicable sigue autorizando captura sin expiración temporal local; 12 h, 48 h, 7 días y 30 días desconectado no constituyen revocación. No se renuevan artificialmente tokens. Una nueva política válida reemplaza la anterior; una revocación explícita, autenticada y durable detiene captura y conserva pendientes.
- La autorización de captura, identidad/tenant, política GPS, sesión API, permiso de transmisión, vínculo MDM, revocación, red y proveedor GPS son estados independientes. Un 401/403 genérico, expiración de sesión, error de red/servidor o falta de ManageEngine no equivale a revocación. La transmisión requiere sesión válida, PoP y TLS.
- La autoridad Corporate persistente requiere prueba firmada por el servidor, anclada a dispositivo, instalación, tenant, secuencia y revisión de política; TLS/PoP de la entrega por sí solos no prueban la autenticidad de una copia restaurada. Una APK no puede declararse Corporate ni autorizarse con configuración local.
- Personal conserva el límite offline de 12 h y la jornada autorizada; no hereda continuidad Corporate. Una revisión posterior no invalida retroactivamente la evidencia capturada bajo la última política Corporate conocida. Revocación emitida, recibida y aplicada son tiempos distintos; los registros ambiguos se concilian con estado explícito, sin borrado ni falsificación.
- La cuota sigue en 128 MiB/100 000 registros con reserva física de 64 MiB. El OOM de 86 400 se resuelve reduciendo materializaciones en compactación, no aumentando cuota o heap. Capacidad garantizada depende del primer límite alcanzado por una mezcla real de tipos.
- W2-R1 no autoriza W3, instalación operativa, ManageEngine, staging, producción, filtro >50 m, transmisión 600 s, nuevo Alive Signal ni cambios a la regla comercial SPEC-06 de 600 s.

## Aprobado por propietario para Corporate 1.0.8

| Parámetro | Valor |
|---|---|
| Solicitud GPS | 60 s |
| Nuevo punto de movimiento | Distancia **>50 m** desde última referencia de movimiento |
| Sincronización periódica | Objetivo 600 s |
| Recuperación de Internet | Solicitar sincronización |
| Recuperación GPS | Solicitar sincronización si hay conectividad utilizable |
| Heartbeat sin movimiento | 600 s |
| Captura sin Internet | Sí, mientras autorización vigente |
| Pendientes previos | Conservación obligatoria |

Estos valores no prueban que la política instalada ya los use. Se conserva la regla SPEC-06 de evidencia acumulada 600 s dentro de geozona y jornada autorizada.

## Diseño provisional sujeto a validación

## W4-R1 — decisión de laboratorio (7 diciembre 2026)

Se activa el filtro >50 m solo en build Corporate debug con política Corporate MDM continua y firmada. Cada fix autorizado produce exactamente un ID durable: `LOCATION` si es la primera referencia o supera 50 m; `EVIDENCE` compacto en los demás casos. La referencia de trayectoria no avanza por tiempo, ACK ni evidencia compacta. Personal y pendientes legacy conservan su formato y conducta. El tag 2 aditivo de wire v4 transporta la observación exacta y el servidor la persiste en una tabla comercial separada, con validación Corporate y la misma autorización temporal, sesión e idempotencia. SPEC-06 consume una vista de trayectoria y evidencia; el mapa GPS conserva solo trayectoria. No se modifica la regla de 600 s ni las geozonas de 60/100 m. El Alive diagnóstico añade el conteo de evidencia pendiente. El envío en una única solicitud con el Alive diagnóstico y la reducción de escrituras físicas siguen abiertos; por ello el cierre W4-R1 no debe inferirse de la reducción de trayectoria.

1. **Base W1:** la autorización del propietario permitió reconciliar SPEC-06 y GPS v16 mediante tres cherry-picks funcionales auditados. La regresión y muestra de rendimiento W1 cerraron `PASS_LAB` con límites documentados; no autoriza W2.
2. **Permanencia:** primera implementación con fix original e identificación/clasificación aditiva, sin compactación destructiva; demostrar equivalencia antes de cualquier compresión.
3. **Calidad/histéresis:** usar timestamp, reloj monotónico y precisión del fix; definir umbrales numéricos mediante Moto G06 y fixtures de campo. No acreditar saltos inciertos.
4. **Recuperación:** 120/180/300/600 s de laboratorio; cooldown, backoff, proveedor alterno y retorno a Fused por calibrar.
5. **Sync:** desfase estable por identidad para periódico; recuperación de Internet pronta, jitter solo de reintento; tamaño de lote/concurrencia por medir.
6. **Heartbeat:** evaluar reutilización de `DiagnosticOutbox` y `health` v1, sin duplicar telemetría; contrato schema v2 pendiente.
7. **Almacenamiento:** W2 seleccionó diario v2 AES-GCM, 128 MiB/100 000 registros y migración recuperable; validó 54 000 registros sintéticos. La política offline >12 h y la compatibilidad física/release siguen pendientes. Ninguna eliminación automática de pendientes.
8. **Actualización:** versionCode final > instalado, firma, backup/recuperación y compatibilidad exacta con v1.0.7.8 pendientes de inspección.
9. **Personal:** cambios compartidos solo tras regresión de privacidad, permisos y jornada; ninguna publicación Personal autorizada.
10. **Comercial:** activar solo tras calibración física y gates SPEC-06; preservar revisión y evaluación tardía.

No se ha aprobado decisión destructiva ni promoción operativa.

## W3-R1 + W4, autorización de laboratorio (7 diciembre 2026)

Se aprueban conjuntamente el radio comercial circular mínimo de 60 m, radio predeterminado de 100 m, trayectoria >50 m, evidencia comercial compacta, transmisión nominal 600 s, Alive Signal, recuperación y jitter. El mínimo se aplica a nuevas revisiones; revisiones históricas son inmutables y no se corrigen sin revisión de negocio. La regla SPEC-06 de 600 s acumulados no cambia. Una política firmada antigua de 300 s sigue siendo válida hasta sustitución verificable; no se reescribe localmente. La activación del descarte de puntos depende de equivalencia comercial exacta y ACK durable. W2 permanece `PARTIAL_LAB`. No se autoriza W5, release, despliegue, MDM ni datos operativos.

Se añadió wire v4 de sesiones/posiciones con cabecera de cliente/asignación y tuplas que preservan cada fix original. Solo capturas nuevas Corporate MDM continuas lo emiten; Personal y pendientes v2/v3 conservan el wire anterior. El API expande v4 a v3 antes de autorizar y persistir. Un 404/405 no permite descartar ni degradar automáticamente los pendientes v4; cualquier rollout exige backend v4 previamente disponible. Esta optimización de wire no cumple el gate de evidencia comercial compacta local ni autoriza el filtro >50 m.

## Alcance y decisiones W2

- W2 se autorizó para persistencia segura, capacidad de 43 200 posiciones nominales con margen, migración y regresión de laboratorio. El filtro >50 m, sincronización 600 s y Alive Signal no se implementan aquí.
- Se seleccionó un diario AES-GCM append-only con checkpoints, 100 000 registros/128 MiB activos y reserva de 64 MiB libres para el fixture medido. La cuota no preasigna espacio; Moto G06, energía y payload de permanencia futura requieren calibración física.
- La política de **nueva captura** offline de 12 h no se amplía. La capacidad de conservar 30 días de pendientes no autoriza captura durante 30 días. La discrepancia preexistente entre v2 local y `offline_not_after` del servidor está documentada en [w2-offline-authorization-review.md](w2-offline-authorization-review.md) y requiere decisión de seguridad antes de release.
- La compatibilidad release con ManageEngine y la APK reportada v1.0.7.8 queda `PENDING_VERIFICATION` hasta verificar certificado y formato instalados. W2 no asigna versionCode final, firma ni instala APK.

## Decisiones de consolidación W1

- Se eligió cherry-pick selectivo `d94d1fb` → `59244a2` → `97e1b26` sobre SPEC-06. Los workflows CI de publicación de la fuente GPS v16 no se copiaron.
- Se conservan límites actuales de 10 000 registros/32 MiB, autorización offline de 12 h y borrado de cola solo tras ACK reconocido. Un incremento de capacidad o plazo de autorización requiere decisión de negocio y seguridad posterior; no se infiere de la retención de posiciones ya capturadas.
- La versión Corporate fuente GPS v16 es v1.0.7.7/versionCode 14. La versión instalada, firma y versionCode final v1.0.8 quedan pendientes para una wave de actualización autorizada. W1 solo genera debug de laboratorio.
- La muestra W1 usa cuatro casos de 25 dispositivos de 300 s y recuperación acumulada; el arnés histórico mantiene por defecto 900 s. Los resultados cortos no cierran SPEC06 W6-R3 ni certifican capacidad operativa.
- El rollback específico al servidor GPS v16 requiere snapshot consistente del esquema 0042 previo al upgrade y conciliación de eventos posteriores; su gestor rechaza un ledger 0044. El ensayo de restauración conservó tres posiciones y el digest de `event_id`/timestamps. El regreso a SPEC-06 sobre 0044 conserva compatibilidad de esquema. Ninguna reversión operativa se ejecutó.
