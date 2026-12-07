# W2-E — autorización offline de 12 horas

**Resultado de auditoría:** la capacidad para guardar 30 días de pendientes no autoriza 30 días de nueva captura. El servidor calcula `offline_not_after` como mínimo de ahora+12 h y los límites de asignación, política, autorización y primera ventana (`gps-device-config.ts`). Ingesta GPS y health rechazan evidencia fuera de esa ancla. El v1 móvil usa tiempo monotónico del mismo boot, un máximo de 12 h desde verificación y compara el reloj de pared con el ancla; al reiniciar requiere refresh. La sesión API se renueva por separado para transmitir pendientes y su vencimiento no borra la cola.

En v2, `PolicyEngine.validate` limita el campo `offlineNotAfterMs` a 12 h, pero `assessLocal` comprueba `authorizedUntilMs`/vigencia de política y **no comprueba ese campo al autorizar una captura**. Una prueba existente (`ADR-020 v2 authorizes later offline journeys...`) ejercita ventanas 24 h después de la verificación. El servidor, sin embargo, valida `offline_not_after` al recibir posiciones. Esto crea una discrepancia de autorización/aceptación preexistente: el móvil puede conservar evidencia cuya ingesta será rechazada. W2 no cambia unilateralmente la política ni elimina esos pendientes; antes de release deben alinearse cliente, contrato firmado y aceptación del servidor.

| Alternativa Corporate | Beneficio | Riesgo principal |
|---|---|---|
| Mantener 12 h y exigir refresh autenticado | Revocación acotada; coincide con servidor actual | Captura cesa al vencer si no hay red |
| 24/48/72 h firmadas | Tolera cortes más largos | Revocación diferida, pérdida de equipo y reloj |
| 7/30 días firmados | Mayor continuidad sin red | Ventana de revocación amplia y exposición de privacidad |

**Recomendación para decisión:** mantener 12 h como máximo activo hasta que propietario y seguridad aprueben otro TTL, y corregir la discrepancia v2 como cambio de control explícitamente revisado, con pruebas de reloj, reboot, MDM y aceptación backend. Si el objetivo de negocio exige capturar 24–48 h o más sin comunicación, definir una autorización firmada vinculada a instalación/MDM, vigencia, revocación y reglas de recepción histórica antes de habilitarla. Una sesión API caducada puede renovarse para transmisión, pero no crea autorización de captura. Corporate requiere vínculo MDM vigente; Personal mantiene jornada y OFF fuera de horario. En ambos, expiración o revocación nunca elimina posiciones ya persistidas.

**Estado:** `PENDING_SECURITY_DECISION`; no se cambió el límite de 12 h ni la lógica comercial. Se requieren artefactos y revisión de seguridad antes de activar una política nueva.
