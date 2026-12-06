# W1 — revisión de seguridad y privacidad

## Límites preservados

- `AgentStore.kt`, `DeviceTransport.kt`, `package-lock.json`, migraciones SQL 0001–0042 y contratos compartidos no difieren del ancestro GPS v16. No cambia AES-GCM, AndroidKeyStore, alias, formato local, identidad de instalación ni PoP/TLS.
- El drenaje foreground nuevo usa `PopHttpClient`, `RefreshingSessionProvider` y el mismo signer/ACK validado de `BatchSync`; `UploadDrainGate` evita colisión con JobScheduler. Ningún fallo HTTP debe borrar cola.
- `GpsDeviceConfigService` solo considera una ventana `MISSED` heredada si pertenece a MDM continuo y sigue en curso; la asignación y la autorización corporativa se validan antes. `GpsContinuityMonitor` exige vínculo gestionado, dispositivo activo y `tracking_authorized`; la revocación cierra la alerta. La prueba MDM de GPS v16 cubre recuperación y revocación.
- `GpsEventService` deja `MISSED_START` como diagnóstico de inicio bloqueado; no permite que un mensaje tardío anule una sesión efectiva. Se conserva la auditoría y RBAC del preview SPEC-06.
- Corporate conserva `com.geops.corporate`, Personal `com.geops.personal`; ningún cambio funcional GPS v16 en flavor Personal inicia seguimiento corporativo continuo. Ambos flavors pasaron build/lint debug y el código Personal coincide con SPEC-06; la privacidad fuera de jornada en un dispositivo físico sigue siendo gate de una wave posterior.

## Riesgos y límites de W1

El nuevo drenaje foreground aumenta oportunidades de transmisión y recursos, pero no altera el intervalo firmado ni la política de captura. Sus callbacks de conectividad comprueban `VALIDATED`, que no garantiza acceso al endpoint GEOPS; el JobScheduler y los reintentos existentes son respaldo. La autorización offline de 12 h permanece. El código de W1 no asigna versionCode 1.0.8 ni firma autorizada; la APK instalada y la configuración ManageEngine no se inspeccionan en esta wave. No se publican workflows de imágenes ni se activan servicios operativos.

Gates W1 ejecutados: `npm run security:scan` PASS (2 047 archivos elegibles), `npm run contracts:check` PASS, GPS events API 80 aserciones PASS con RBAC/tenant/preview, MDM enrollment PASS en DB sintética limpia y Android agent `syntheticTest` PASS (5 tareas, incluidas cola cifrada, ACK perdido, ciphertext previo y cambio de identidad). Corporate y Personal debug build/lint PASS; 17 unitarias Corporate pasaron y Personal no tiene fuente de unitarias en esta configuración. Ninguna APK release fue firmada, instalada o publicada. La actualización in-place contra Keystore/dispositivos reales queda fuera de W1. Cualquier incompatibilidad real de clave, migración o autorización detiene una wave posterior; no se resuelve desactivando controles.
