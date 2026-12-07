# W4 — Ingesta y ACK backend

El API acepta el marcador aditivo `signal_kind=ALIVE` en diagnóstico v1 y mantiene snapshots anteriores. Su persistencia/ACK es independiente de `position_event`; no implica visita ni GPS nuevo. Los endpoints de posiciones v1/v2/v3 y sus IDs, timestamps y controles de autorización no cambian. Un lote compacto comercial y un ACK mixto tipo por tipo **no están implementados**; no se hizo downgrade ni reescritura de pendientes legacy. La consolidación Alive/GPS en una solicitud depende de un contrato posterior y pruebas de idempotencia PostGIS.
