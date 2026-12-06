# Plan de pruebas y gates

## Unitarias

Distancia geográfica <50, =50 y >50 m; 20→40→55 m desde misma referencia; ruido, precisión insuficiente, saltos, coordenadas inválidas, duplicados y lectura antigua. Persistencia de referencia tras proceso/reboot; clasificación de permanencia y geozona <50 m. Estados independientes y heartbeat sin GPS/movimiento, sin acreditar visita. Watchdog ausencia de callback frente a fix inválido, cooldown/backoff, proveedor alterno, recuperación. Fase estable/jitter, consolidación de triggers, un envío por identidad, ACK parcial/perdido/tardío, idempotencia y migración con corte. Regresión de políticas Corporate/Personal y firma/versionCode en pipeline.

## Integración con API/PostgreSQL/PostGIS de laboratorio

Captura con/sin Internet, Wi-Fi sin Internet/VALIDATED, solo Wi-Fi, cambio de red, GPS sin red y red sin GPS; reinicio de servicio/proceso/dispositivo; servidor caído, respuesta interrumpida, ACK perdido y 750 pendientes. Reconciliar IDs y timestamps del archivo con `position_event`; ejecutar evaluación SPEC-06 con visita estacionaria 15 min, entrada/salida <50 m, permanencia no consecutiva, pérdida GPS, heartbeat sin fix, visita adicional fuera de ruta, llegada tardía, pre-upgrade, cambio jornada/dispositivo. Contrastar resultados con motor actual y revisar HTTP 500 del mapa. No sustituir todos estos escenarios por mocks.

## Offline

10/30 min, 1/8/24/48/>48 h sujeto a autorización vigente: medir captura, persistencia cifrada, ocupación, reinicio, batería, drenaje y duplicados. El límite de autorización de 12 h actual debe tratarse como gate abierto, sin borrar cola ni afirmar continuidad >12 h antes de resolverlo.

## CI/CD y promoción

Kotlin unit/lint/build; almacenamiento y migración; contrato/API/Web; PostgreSQL/PostGIS; regresión GPS/MDM/SPEC-06/Personal; seguridad, ACK/idempotencia, carga y firma/versionCode/integridad. En W0 solo verificar documentos y diff. W6 exige gates de laboratorio; W7 requiere APK reproducible firmada, piloto y 48 h; W8 aprobación explícita y distribución ManageEngine. Nada de publicar artefactos en W0.
