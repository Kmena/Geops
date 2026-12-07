# Investigación de `TIME_ANCHOR_INVALID` en el Moto (2 dic 2026)

## Alcance de la evidencia

El diagnóstico local registró `TIME_ANCHOR_INVALID` durante la prueba del 1 dic. El diario técnico conserva como máximo 24 horas y 256 eventos; no se dispone del callback original con su tiempo monotónico y la ancla vigente. Por ello no se puede atribuir ese evento histórico a una única subcausa. Las posiciones faltantes durante los huecos largos tampoco se pueden reconstruir desde la cola si nunca se persistieron. Una caída de red, por sí sola, no debería impedir la captura local.

## Defecto reproducido

En v2, `TrackingController.onLocationDecision` evalúa la política antes de validar el tiempo del fix. Esa evaluación puede avanzar `lastEvaluatedMs`. Después, `PolicyEngine.anchoredTime` somete el tiempo de adquisición del fix al mismo límite de retroceso de 30 s que protege el reloj **actual**. Un fix legítimo adquirido 45 s antes del callback, aunque siga dentro del límite explícito de 120 s para lotes, termina con `TIME_ANCHOR_INVALID` antes de alcanzar la comprobación `STALE_FIX`. La prueba sintética añadió un callback de 45 s y falló en el código previo; pasó con la corrección.

La descarga de política también crea una nueva ancla. Un fix adquirido antes de ella y entregado después no se puede adjuntar sin más al nuevo ID: el contrato del servidor exige `anchor_elapsed_realtime_ms <= elapsed_realtime_ms` y que `captured_at` no sea anterior a la entrega de esa ancla. Se comprobó que el servidor acepta la ancla anterior para la misma asignación; la candidata conserva temporalmente esa ancla en memoria para enviar el fix con su ID y base monotónica originales. Si la asignación o la política cambian, no reutiliza la ancla anterior.

## Corrección candidata (Corporate 1.0.7.6, versionCode 13)

- Convertir el tiempo del fix usando la ancla vigente al adquirirlo y el reloj monotónico de Android; validar la hora civil del fix contra el resultado con la tolerancia existente de 5 min.
- Usar la observación presente para protección contra retroceso; conservar la exigencia de misma sesión de arranque, ventana autorizada y máximo de 120 s de antigüedad. Para un fix anterior a una renovación sin cambio de asignación, conservar la ancla inmediatamente anterior en memoria y enviarla en el evento.
- Pedir a Fused que no entregue una posición histórica como primer resultado de una nueva suscripción (`setMaxUpdateAgeMillis(0)`). Una nueva lectura puede tardar más, pero evita tratar una muestra en caché como adquisición nueva.

## Verificación y límite operativo

La prueba sintética cubre fix demorado 45 s, fix vencido 121 s, tiempo futuro, deriva de reloj y fix anterior a una ancla renovada, comprobando el ID y el tiempo monotónico enviados. También verifica que una asignación reemplazada no hereda la ancla previa. `syntheticTest`, `testCorporateDebugUnitTest` y `assembleCorporateDebug` pasaron localmente. El APK final es `com.geops.corporate`, versionCode 13, versionName 1.0.7.6, SHA-256 `b15e70ec98cc2cf8c089477ce350d5f47cb0780e48f128ac941ac35a1686965e`, con el mismo certificado SHA-256 `539cc2a13063cc67a58749d96179e5b928dd1daef7e70bc21f4089f0a3374be8` que la v12 instalada. Esta candidata no se debe instalar antes de completar la prueba física de cambio de día de 1.0.7.5, porque actualizar el paquete reinicia el servicio y confundiría el resultado.

La corrección evita dos descartes demostrables, pero no garantiza una lectura por minuto: Android puede no entregar posiciones, el servicio puede detenerse y la ventana puede cerrar. Un fix anterior a una ancla nueva solo se recupera si la ancla anterior todavía está disponible en este proceso y la asignación sigue igual. Para atribuir cualquier nuevo hueco, conservar inmediatamente el diagnóstico técnico con horas de fix/callback, motivo de rechazo, estado de listener, cola y ACK, antes de que rote el diario.
