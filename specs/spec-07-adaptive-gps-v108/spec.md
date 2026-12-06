# Alcance funcional y técnico

SPEC-07 prepara Corporate 1.0.8 mediante W0 documental. Se conservan la autorización de captura, el registro de dispositivo, la identidad de instalación, las claves, la cola cifrada y los contratos SPEC-06. Ninguna frecuencia solicitada garantiza callbacks o ejecución exacta de Android.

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
