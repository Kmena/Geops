# W1-G — baseline de rendimiento integrado

## Referencia anterior

SPEC-06 W6-R2 (`18ebe13b`, [reporte](../spec-06-map-ux-commercial-visualization/w6-r2-lab-report.md)) midió 25 dispositivos con 300 s entre envíos, tres supervisores sintéticos, API/PostGIS real de laboratorio: ACK p95 1,72 s distribuido sin worker; 3,91 s sincronizado sin worker; 3,79 s sincronizado con worker. La espera de pool dominó. Recuperó 750/750 posiciones acumuladas en la repetición de reconexión; hubo HTTP 500 cartográficos y gates W7 bloqueados. No son resultados de W1 ni prueba de capacidad operativa.

## Muestra W1

Ejecutar el mismo arnés de cargas firmado en base integrada y PostGIS **descartable**, con cuatro casos de 25 dispositivos (distribuido/sincronizado × worker activo/apagado) y una recuperación de 750 acumuladas. Para limitar duración de W1, una ventana de un ciclo de 300 s por caso conserva el intervalo y todos los 25 desfases; esto produce menos lotes que W6-R2 de 900 s y por ello los p95 no son directamente equivalentes. Mantener `capture_s=60`, `sync_s=300` en el arnés; W1 no implanta 600 s. Registrar p50/p95/p99, pool, transacciones, HTTP, IDs/timestamps, duplicados, reintentos, CPU/RSS, conexiones y tiempo de drenaje. No declarar PASS operativo ni cerrar SPEC06 W6-R3 por una muestra corta.

**Estado:** pendiente de ejecución posterior a integración. La implementación del arnés original permanece intacta; cualquier parámetro W1 se agrega como opción de laboratorio con valor por defecto histórico.
