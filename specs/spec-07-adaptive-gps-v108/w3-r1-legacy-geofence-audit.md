# W3-R1 — Auditoría y migración de geozonas legacy

La consulta de solo lectura [spec07-w3r1-geofence-audit.sql](../../scripts/spec07-w3r1-geofence-audit.sql) lista revisiones <60 m y distingue la última de la histórica. Sobre la base descartable `geops_verify_20261207` encontró una revisión sintética de 50 m, ya histórica después de publicar una nueva de 60 m. **No se consultó una base operativa**: el número real de geozonas afectadas sigue desconocido.

Procedimiento para una futura operación autorizada: exportar resultados con tenant/sede/revisión; revisar cada centro, radio, superposición y visitas históricas; aprobar radio/razón por sede; publicar una nueva revisión con `If-Match` e idempotencia; cotejar conteos, mapas y evaluaciones; conservar revisión histórica y rastro de auditoría. Nunca actualizar filas históricas ni ejecutar corrección masiva sin revisión.
