# Plan de rendimiento y costos

## Línea base antes de optimizar

W5 medirá en navegador de escritorio y móvil de referencia: tiempo a primer mapa útil, p50/p95 de render y actualización, FPS durante pan/zoom, heap máximo/retención tras 10 cambios de filtro, número/tamaño de peticiones GPS/comerciales/teselas, tiempo de clustering y uso de CPU. Registrar hardware, navegador, zoom, viewport, fuente de teselas, latencia y procedencia sintética. Definir umbrales de aceptación después de medir base y acordarlos antes de optimizar; no convertir cifras no medidas en promesas.

| Escenario de laboratorio | Clientes | Posiciones GPS | Propósito |
| --- | ---: | ---: | --- |
| Básico | 50 | 1.000 | Comparar con mapa actual. |
| KMZ de referencia | 650 | 10.000 | Clustering y recorrido largo; puntos sintéticos o fixture autorizado. |
| Escalabilidad | 2.000 | 50.000 | Explorar partición/viewport y memoria. |
| Estrés | 5.000 | 100.000 | Encontrar límite y degradación segura. |

La API GPS actual permite máximo 24 h y el cargador Web actual termina en 5.000 puntos. Por tanto 10.000–100.000 puntos **no pueden consultarse mediante la pantalla actual**; se ensayan con fixtures de laboratorio y, si el producto necesita ese volumen real, se diseña otro contrato/versionado antes de construirlo. Nunca se eleva un límite de API durante W0 o para cumplir una captura.

## Estrategias candidatas y gates

1. Mantener fuentes originales en memoria acotada y crear proyección visual simplificada por zoom; extremos, selección y huecos nunca se simplifican. Medir error espacial máximo de la proyección y comprobar que no modifica evaluación ni exportación.
2. Actualizar grupos Leaflet por delta de IDs cuando la respuesta cambie; evitar `clearLayers` global. El polling de 120 s solo con foco es base; medir peticiones redundantes y no añadir intervalos más frecuentes sin necesidad.
3. Recalcular flechas/clusters al zoom de forma diferida; comparar implementación Leaflet nativa y complemento de clustering por tamaño, mantenimiento, accesibilidad y soporte de coincidencias. No instalar dependencia hasta pasar prueba de 650/2.000 pines.
4. Paginar catálogo y cumplimiento según contratos actuales; la página de `/compliance` no representa el universo completo. Si hace falta consulta espacial por viewport, diseñar endpoint con filtros, orden estable, total/frescura, permisos, cuotas y cancelación. No cargar todos los clientes por defecto sin medir costo.
5. Mantener teselas OSM/local y atribución. Medir volumen de requests y licencia/cupo de la fuente aprobada; no usar proveedor de pago ni caché que viole condiciones. La vista debe funcionar sin teselas.
6. Limpiar capas, handlers y observadores al cambiar contexto; comprobar heap después de repetidas sesiones. Memoizar transformaciones por dataset y versión, no por referencia mutable.

## Criterios de salida W5

Un reporte incluye baseline y versión optimizada, p50/p95, memoria, solicitudes y capturas de los cuatro escenarios. Producto e ingeniería aprueban umbrales medidos antes de declarar PASS. Si un escenario supera límites del contrato actual, registrar degradación explícita y tarea de API; no ocultar puntos ni afirmar mapa completo. La medición de SPEC-03 Wave 5 (25 agentes/31 días, 10.000 posiciones adicionales, p95 API local) sirve de contexto, **no** demuestra rendimiento de este mapa.

## Medición R2 previa a W5

Repetir los cinco tamaños R1 (50/1.000, 650/10.000, 650/100.000, 2.000/50.000, 5.000/100.000) y distinguir catálogo, página GPS, carga completa y render del navegador. Registrar muestra, mediana, p95, bytes, peticiones, SQL y recursos de API/PostGIS. El cargador actual limita a 5.000 posiciones en 50 páginas de 100; un período con 10.000–100.000 posiciones debe reportarse como límite de contrato, no como descarga completa ni PASS. Para evaluación adicional, registrar `EXPLAIN (ANALYZE, BUFFERS)` sobre consultas sintéticas y el límite explícito de candidatos/posiciones. No inferir costos AWS de estas pruebas.
