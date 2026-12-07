# W2-R2 — Revisión de seguridad de laboratorio

| Control | Evidencia actual | Estado |
|---|---|---|
| Política Corporate firmada, identidad/tenant y Personal 12 h | W2-R1 y `corporateContinuityTest` | Conservado; repetir tras cambios finales. |
| Piso de revocación en AndroidKeyStore | W2-R1; no se alteró | Conservado. |
| Piso de política no revocatoria | Alias monotónicos por versión/hash y comparación en `assess()` | Implementación inicial; ventana de caída commit→alias pendiente. |
| Principal y respaldo cifrados de diario | W2-R1 | Conservados; doble fallo y backup de última actualización sin checkpoint pendientes. |
| Pausa por cuota | Dos ranuras AES-GCM, AAD identidad, secuencia, `fsync` | Prueba JVM pasó; disco absolutamente lleno/dispositivo físico pendientes. |
| Revocación aplicada con ACK | Solo entrega firmada | Pendiente. |
| Evidencia ambigua con revisión restringida | No hay nuevo contrato operativo | Pendiente. |

No se usaron claves privadas ni datos operativos. Los tests sintéticos no prueban resistencia ante root, pérdida de AndroidKeyStore, clonación de hardware ni compatibilidad MDM. Estos gates impiden declarar release o W2-R2 PASS completo.
