# SPEC-06 W6-R3 · Integración con GPS v1.0.8

SPEC-07 define la arquitectura móvil GPS-001 a GPS-020. Esta revisión delimita cómo SPEC-06 consume la evidencia y cómo se valida el backend antes de incorporar la candidata. El código GPS más reciente debe reconciliarse por revisión de cambios con la base comercial. Los artefactos y verificaciones de cada worktree mantienen su procedencia.

## Captura, recorrido y permanencia

La solicitud al proveedor se mantiene en 60 s. El motor evalúa callbacks reales dentro de la autorización y guarda las observaciones válidas antes de notificar al planificador de transporte. La captura y el reloj original siguen disponibles sin conexión y sin una ruta comercial asignada. Android determina cuándo entrega los callbacks. La jornada personal y el seguimiento corporativo autorizado conservan sus controles respectivos.

La posición inicial válida y las siguientes posiciones a más de 50 m de la **última referencia persistida** pertenecen al recorrido de movimiento. La referencia se escribe en la misma operación cifrada que la observación que la creó y se recupera al iniciar por identidad y sesión autorizadas. La decisión de movimiento considera incertidumbre horizontal y vigencia de la lectura. Se conserva la referencia cuando existe duda. Geometría, captura y precisión de cada observación se mantienen para evaluar presencia, incluidas entradas y salidas de geozona con desplazamientos menores de 50 m. En una primera candidata, usar las observaciones originales para evaluación evita compactar evidencia antes de probar equivalencia.

En el mapa, el último punto de movimiento, la última observación válida y la última comunicación tienen relojes distintos. La simplificación es derivada. La ubicación sin observaciones válidas suficientes se conserva como antigua o desconocida y los huecos siguen visibles. El evaluador mantiene 600 s acumulados dentro de la geozona, por vendedor y jornada autorizada, con las mismas condiciones de precisión y visitas fuera de ruta.

## Transmisión y Wi-Fi

El planificador comparte una única cola de transmisión, con ciclo nominal de 600 s y disparadores extraordinarios al recuperar acceso al endpoint, recibir una lectura válida después de una interrupción confirmada o detectar trabajo pendiente recuperable. Los disparos concurrentes se consolidan. Los reintentos conservan IDs y usan backoff con dispersión y `Retry-After`. La comparación de ventanas de 30, 60 y 120 s debe registrar p95 de entrega, máximo de demora añadida, reintentos y drenaje por cohorte junto al ACK del servidor. La ventana definitiva depende de esa medición. Un reloj monotónico gobierna la espera durante el arranque actual y la cola conserva lo necesario para reconstruirla después de reiniciar.

Se evalúa conservar JobScheduler y complementar el disparo con `NetworkCallback` mientras el proceso vive. Como propuesta, una red candidata con capacidad `INTERNET` sin `VALIDATED` puede someterse a un intento acotado de HTTPS autenticado hacia GEOPS por `Network.openConnection` o el transporte equivalente ligado a esa red. DNS, TLS, certificado, autenticación y respuesta del endpoint siguen siendo condiciones de éxito. La disponibilidad de Wi-Fi y la validación general tienen significado distinto del alcance a GEOPS. El caso de portal cautivo, DNS fallido y Wi-Fi exclusivo exige verificación en Android. El trabajo diferido cubre procesos que el sistema detiene. [Estados de red Android](https://developer.android.com/develop/connectivity/network-ops/reading-network-state) · [Red explícita para HTTPS](https://developer.android.com/reference/android/net/Network#openConnection(java.net.URL)) · [Restricciones de JobScheduler](https://developer.android.com/reference/android/app/job/JobInfo.Builder#setRequiredNetworkType(int)).

## Alive que consume SPEC-06

El contrato de salud existente recibe lotes en `/v1/device/health/batches`; el diagnóstico de dispositivo ya usa versión, último callback, última captura y pendientes. SPEC-07 debe resolver la extensión negociada o reutilización para evitar publicar un contrato paralelo. La siguiente tabla documenta el significado que exige el mapa. Los consumidores deben aceptar ausencia explícita de un dato.

| Dato | Interpretación |
| --- | --- |
| Identidad y hora de observación | Identidad del dispositivo e instalación verificadas por el transporte. Timestamp del estado distinto del timestamp de captura. |
| GPS y última lectura válida | Estado del proveedor y de captura. Hora original, última ubicación y precisión solo cuando exista observación autorizada. |
| Movimiento | `STATIONARY_CONFIRMED` con evidencia fresca, `MOVING` ante desplazamiento válido, `GPS_UNAVAILABLE`, `LOCATION_STALE` o `MOVEMENT_UNKNOWN` según la condición y antigüedad. |
| Conectividad y pendientes | Estado observado, número de pendientes y edad del más antiguo. Disponibilidad de red y entrega reciente son valores distintos. |
| Versión | Versión de la APK y capacidad negociada. Los clientes previos preservan sus contratos. |

El ciclo sin movimiento comunica estado cuando hay conectividad utilizable. La observación GPS anterior mantiene su hora original. Un Alive no acredita permanencia ni genera un punto de trayectoria. Para medir la reducción del 50 %, contar por dispositivo HTTP periódicos, Alive, lotes GPS, recuperación, reintentos y renovación de sesión separadamente. Pasar de 300 a 600 s reduce un 50 % las oportunidades periódicas teóricas. Los bytes, CPU, almacenamiento, energía y costos requieren su propia medición.

## Protección, actualización y rollback

La verificación de compatibilidad requiere una APK base v1.0.7.8 de laboratorio con procedencia, firma y versión comprobadas, y una fixture producida por esa versión. Antes de construir candidatas, reconciliar la rama GPS y comprobar el `versionCode` publicado mayor por paquete. Corporate conserva `com.geops.corporate` y Personal `com.geops.personal`. La firma de cada paquete debe coincidir con la autorizada para una actualización in-place. Verificar una cola de 100, 1.000 y 10.000 posiciones, con y sin conexión, después de reinicios en escritura y envío, y con ACK perdido y captura original mayor de 48 h. El tope actual incluye eventos de sesión y salud. El ensayo de 10.000 debe cubrir una cola al límite y la recuperación visible de espacio por ACK, sin descartar pendientes ni regenerar IDs.

El plan debe conservar archivo, alias, clave, identidad y versiones de registro dentro del mismo dispositivo. La recuperación de una actualización interrumpida parte de la última escritura atómica. Versiones antiguas y candidatas deben poder procesar la cola previa con la misma identidad. Si una candidata cambia el formato y el binario anterior no puede leerlo, bloquear esa actualización. Para recuperar Android tras una candidata instalada se requiere una compilación compatible con `versionCode` superior y firma idéntica, con la cola preservada. Desinstalar, limpiar datos, reemplazar el Keystore o rebajar forzosamente el código no son mecanismos de recuperación. Para API y Web, el procedimiento aprobado W6-R1 conserva la base y restaura la imagen anterior. Al cambiar código de aplicación, repetir verificación de rollback y estabilidad de 120 min para la candidata nueva. [Recuperación W6](w6-recovery-and-rollback.md) · [Evidencia de rollback W6-R1](w6-r1-lab-report.md#rollback-de-imagen).

## Medición y dependencia de promoción

Para 25, 50 y 100, contrastar distribuciones, simultaneidad y reconexión masiva bajo PostGIS de 1 CPU y 1 GiB con protocolo previo y candidato, worker apagado y activo, movimiento e inmovilidad y desconexión histórica. A 250 la medición es exploratoria. En el backend se conservan comparaciones por revisión y tipo de evidencia. Protocolo sintético, APK en emulador y prueba física reciben resultados separados. Para estimar AWS, el componente fijo depende de capacidad reservada y servicios existentes. Bytes, escrituras, solicitudes y CPU medidos informan el componente variable. La facturación y los recursos operativos están fuera de este laboratorio.

W7-A depende de ACK nominal, estabilidad y consultas del mapa sin HTTP 500 en casos válidos. W7-B añade integridad del worker y calibración física. La aprobación técnica conserva la autorización de promoción por separado.
