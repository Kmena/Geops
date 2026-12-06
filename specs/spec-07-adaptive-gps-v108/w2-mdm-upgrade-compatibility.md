# W2-H — preparación de actualización ManageEngine

| Campo | Evidencia W2 | Estado |
|---|---|---|
| Application ID | Corporate `com.geops.corporate`; Personal `com.geops.personal` en Gradle | Verificado en fuente |
| Versión fuente | Corporate `versionCode 14`, `versionName 1.0.7.7`; W2 no cambia valores | Verificado en fuente |
| Certificado instalado / historial release | No se dispone de APK firmada instalada ni huella verificable de v1.0.7.8 | `PENDING_VERIFICATION` |
| Clave y datos | Mismo alias AndroidKeyStore; `allowBackup=false`; migración lee ciphertext v1 con esa clave | PASS_LAB sintético; in-place físico pendiente |
| Permisos / MDM | Manifiesto y política de enrollment sin cambio W2; ninguna acción ManageEngine | Revisión documental, piloto pendiente |
| Rollback | APK anterior no lee el diario v2 actualizado; requiere migración inversa/conciliación y snapshot verificado | No autorizado |

Procedimiento futuro: obtener APK y huella de firma realmente instaladas, verificar versionCode, Application ID, permisos/managed config y alias; preparar backup consistente sin exportar clave privada; ejecutar piloto in-place en dispositivo exclusivo de laboratorio con pendientes sintéticos y sin red; cotejar IDs/digests antes/después, transmisión, reboot y rollback planificado. No asignar versionCode final ni firmar/instalar release en W2.
