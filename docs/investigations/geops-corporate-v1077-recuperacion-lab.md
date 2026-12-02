# GEOPS Corporate 1.0.7.7 — laboratorio y reconciliación

Fecha: 2 de diciembre de 2026. Dispositivo de referencia: Moto G06, `f2c5d59b-a27b-4be8-9f75-ba2b79decf0d`. Horas de la evidencia física en `America/Guatemala`.

## Evidencia conservada antes de intervenir

El expediente local `output/gps-continuity-v13-2026-12-02/server-gps-results.md` y los exportes de ese directorio registran la ventana `419eb2d0…` de 1 dic 18:00 a 2 dic 18:00, su sesión efectiva iniciada 2 dic 10:07:54, la última captura 11:30:31, `MISSED_START / FGS_START_BLOCKED` 11:43:24 y el cambio posterior de la ventana a `MISSED`. El monitor cerró la alerta a las 11:44:32 sin una nueva captura. La política seguía autorizada. Estos archivos y las consultas del operador se conservaron antes de cualquier reconciliación. No se editaron la base ni el teléfono para fabricar una recuperación. El expediente local no se adjunta al PR por contener evidencia del dispositivo.

## Resultado del laboratorio

| Comprobación | Antes | Candidata 1.0.7.7 | Límite |
| --- | --- | --- | --- |
| `FGS_START_BLOCKED` tardío tras sesión efectiva | **FAIL** reproducido: el test encuentra la ventana `MISSED` | **PASS**: `gps-events` 76 aserciones; el evento queda como diagnóstico y la ventana sigue vigente | Falta repetición física |
| Ventana Corporate heredada como `MISSED` | Ocultada por configuración y monitor | **PASS** en `mdm-managed-enrollment`: configuración y monitor la incluyen solo con autorización y MDM verificados | No se probó todavía en el Moto tras despliegue |
| Revocación Corporate durante el caso heredado | Riesgo de reapertura | **PASS** sintético: configuración inactiva y cierre `POLICY_CHANGED`, distinto de recuperación GPS | Revisar cierre físico |
| Alerta de captura y comunicación recuperada | **FAIL** físico: cierre sin fix nuevo | **PASS**: `gps-continuity` 52 aserciones; heartbeat solo no cierra la incidencia | El origen sigue siendo inferencia del servidor |
| Listener y cola local | **FAIL** físico en 1.0.7.6 | **PASS** sintético: reintento dentro de ventana, nueva captura y eventos pendientes intactos | Android puede restringir el FGS en segundo plano; repetir E/F/H/L |
| Red, buffer, ACK, Doze y tiempo | Pasaron parcialmente en 1.0.7.6 | Suite sintética del agente y pruebas Corporate APK pasaron; no cambió el esquema 0042 | I/J y recuperación física siguen pendientes |

La APK candidata usa `com.geops.corporate`, `versionCode=14`, `versionName=1.0.7.7` y el mismo certificado de depuración SHA-256 `539cc2a13063cc67a58749d96179e5b928dd1daef7e70bc21f4089f0a3374be8`. El hash del archivo final se consigna en el manifiesto local junto al APK. Personal/BYOD conserva su versión y sus reglas.

## Reconciliación controlada del Moto

1. Antes del despliegue, volver a exportar el diagnóstico local y guardar consultas de solo lectura de `gps_scheduled_session`, `gps_effective_session`, `gps_session_event`, `gps_device_ownership`, `gps_effective_assignment`, `gps_policy_delivery` y `gps_continuity_alert` para ese dispositivo. Registrar hora, operador, revisión y conteo de pendientes. No borrar ni reinstalar la aplicación.
2. Tras aprobar y desplegar API/Web por el procedimiento existente `geops-staging-simple`, verificar que la API nueva entrega la ventana `419eb2d0…` dentro de `/v1/device/config` **solo si** siguen vigentes la asignación, autorización Corporate y vínculo MDM. El estado histórico `MISSED` puede quedar intacto; la compatibilidad de lectura evita que bloquee la recuperación.
3. Actualizar la APK en sitio únicamente después de comparar paquete, versión y certificado con la instalación y respaldar el diagnóstico. Usar el procedimiento MDM o `adb install -r`; no desinstalar. Confirmar identidad, versión de asignación, cola cifrada y ausencia de capturas fuera de autorización. Observar sin abrir GEOPS.
4. Si todavía hiciera falta reparar la fila `MISSED`, ejecutar una transacción **separada**, con autorización del operador, en la ventana aún vigente. El `UPDATE` debe identificar un único `scheduled_session_id`, exigir una sesión efectiva previa, política y asignación actuales, autorización Corporate vigente y MDM administrado. Insertar en `audit_event` el actor, motivo, ID de ventana, hora y estado previo/nuevo en la misma transacción. Si no actualiza exactamente una fila, `ROLLBACK`. No modificar otras ventanas, sesiones efectivas, posiciones, ACK ni historial de alertas.
5. La reparación manual de la fila solo desbloquea el laboratorio; **no cuenta** como PASS de recuperación autónoma. Repetir con una incidencia nueva sin intervención en datos. Confirmar nueva posición capturada tras abrir la alerta, recepción, ACK y cierre posterior. Si la autorización venció o fue revocada, no reconciliar: debe permanecer inactiva.

La secuencia de pruebas físicas pendiente es E (alerta GPS sin fixes), F (retorno de GPS sin abrir la app), H (recuperaciones independientes), L (reinicio con buffer), I (transmisión interrumpida con Internet) y J (drenaje autónomo). A/B/C/D/G/K/M conservan sus resultados observados en 1.0.7.6, dentro de su alcance. **No hay PASS global ni autorización de despliegue implícita en este documento.**
