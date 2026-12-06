# Decisiones y aprobaciones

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

1. **Base W1:** reconciliar SPEC-06 con línea GPS v16/rollover en integración auditada; mantener esta base SPEC-06 para W0. Aprobación del merge técnico pendiente.
2. **Permanencia:** primera implementación con fix original e identificación/clasificación aditiva, sin compactación destructiva; demostrar equivalencia antes de cualquier compresión.
3. **Calidad/histéresis:** usar timestamp, reloj monotónico y precisión del fix; definir umbrales numéricos mediante Moto G06 y fixtures de campo. No acreditar saltos inciertos.
4. **Recuperación:** 120/180/300/600 s de laboratorio; cooldown, backoff, proveedor alterno y retorno a Fused por calibrar.
5. **Sync:** desfase estable por identidad para periódico; recuperación de Internet pronta, jitter solo de reintento; tamaño de lote/concurrencia por medir.
6. **Heartbeat:** evaluar reutilización de `DiagnosticOutbox` y `health` v1, sin duplicar telemetría; contrato schema v2 pendiente.
7. **Almacenamiento:** esquema y capacidad futura, política offline >12 h, migración y retención por aprobar. Ninguna eliminación automática.
8. **Actualización:** versionCode final > instalado, firma, backup/recuperación y compatibilidad exacta con v1.0.7.8 pendientes de inspección.
9. **Personal:** cambios compartidos solo tras regresión de privacidad, permisos y jornada; ninguna publicación Personal autorizada.
10. **Comercial:** activar solo tras calibración física y gates SPEC-06; preservar revisión y evaluación tardía.

No se ha aprobado decisión destructiva ni promoción operativa.
