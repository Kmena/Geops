# SPEC-06 W1/W2 — informe de laboratorio

Fecha: 2026-12-04. Rama: `codex/spec06-map-ux-commercial-visualization`. Base: `8f6ea49`. Se usaron posiciones sintéticas en `spec06-lab.html`, servido por Vite en `127.0.0.1:56306`, y Leaflet 1.9.4. La comparación anterior usa una copia del componente de la base en `spec06-before-map.tsx`. No hubo conexión a la API GPS: las únicas peticiones de la prueba fueron recursos del laboratorio y teselas OSM.

## Resultado por wave

- **SPEC06_W1_PASS_LAB.** Línea azul predeterminada, puntos diagnósticos opcionales, flechas, extremos, frescura, huecos temporales y cortes espaciales. Orden por captura, posición tardía, duplicados, precisión baja y coordenadas inválidas cubiertos por pruebas de proyección. El mapa y la polilínea se conservan en actualización normal; `setLatLngs` actualiza el segmento afectado.
- **SPEC06_W2_PASS_LAB.** Selector de cinco capas, leyenda, centrar recorrido/última, seguimiento pausado por arrastre y reactivable, pantalla completa y preferencias por usuario con restauración. Se comprobó la conservación de zoom y del host del mapa al añadir una posición y cambiar de contexto.

W3 (clientes, visitas, geozonas y ruta planificada) sigue pendiente. No se mostraron controles comerciales sin función.

## Capturas del navegador

| Caso solicitado | Evidencia |
| --- | --- |
| 1. Mapa anterior | [before-normal.png](../../../output/playwright/spec06/before-normal.png) |
| 2. Recorrido limpio | [w2-default.png](../../../output/playwright/spec06/w2-default.png) |
| 3. Flechas de dirección | [w1-track.png](../../../output/playwright/spec06/w1-track.png) |
| 4. Puntos activados | [w2-points.png](../../../output/playwright/spec06/w2-points.png) |
| 5. Discontinuidades | [w2-gap.png](../../../output/playwright/spec06/w2-gap.png) |
| 6. Última posición conocida | [w2-stale.png](../../../output/playwright/spec06/w2-stale.png) |
| 7. Capas | [w2-controls.png](../../../output/playwright/spec06/w2-controls.png) |
| 8. Pantalla completa | [w2-fullscreen.png](../../../output/playwright/spec06/w2-fullscreen.png) |
| 9. Recorrido extenso | [w2-long.png](../../../output/playwright/spec06/w2-long.png) |
| 10. Sin posiciones | [w2-empty.png](../../../output/playwright/spec06/w2-empty.png) |

Se inspeccionaron también [histórico](../../../output/playwright/spec06/w2-historical.png) y el indicador reciente. El estado vacío mostró el mensaje correcto tras corregir una espera indefinida de teselas. La captura larga esperó a que cargaran las 18 teselas visibles. La capa de calles depende de la disponibilidad de OSM; recorrido, marcadores y tabla siguen siendo independientes de las teselas.

## Rendimiento

Misma sesión de Chromium, una muestra por celda. Tiempo desde navegación local hasta trazo visible; actualización desde clic de añadir posición hasta actualización Leaflet. Heap medido después de `HeapProfiler.collectGarbage` con CDP. `SVG` cuenta paths interactivos; el mapa nuevo mantiene además entre 9 y 12 marcadores DOM de dirección. Las cifras son laboratorio, no p50/p95 ni carga de API real.

| Posiciones | Inicial anterior / nuevo (ms) | Añadir anterior / nuevo (ms) | Heap JS anterior / nuevo (MiB) | SVG anterior / nuevo | HTTP anterior / nuevo | API |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 000 | 143 / 104 | 124 / 61 | 6,0 / 7,6 | 1 001 / 4 | 40 / 40 | 0 / 0 |
| 10 000 | 595 / 456 | 793 / 92 | 22,0 / 10,3 | 10 001 / 4 | 37 / 37 | 0 / 0 |
| 50 000 | 1 803 / 445 | 3 226 / 209 | 81,2 / 22,6 | 50 001 / 4 | 46 / 46 | 0 / 0 |
| 100 000 | 3 396 / 686 | 7 499 / 359 | 155,3 / 37,9 | 100 001 / 4 | 40 / 40 | 0 / 0 |

El heap de objetos DOM (`embedderHeapUsedSize`) a 100 000 fue 246,6 MiB anterior y 1,7 MiB nuevo. La medición inicial usa una condición visible distinta para las dos implementaciones (todos los paths de puntos anteriores; trazo y etiqueta de frescura nuevos), coherente con sus representaciones predeterminadas. Los datos sintéticos de 100 000 puntos evalúan renderizado, no el límite de lectura de la API ni un recorrido de campo. Scripts reproducibles: [benchmark](../../../output/playwright/spec06/benchmark-lab.js), [incremental](../../../output/playwright/spec06/incremental-lab.js), [memoria](../../../output/playwright/spec06/memory-lab.js), [interacción](../../../output/playwright/spec06/interaction-lab.js) y [capturas](../../../output/playwright/spec06/capture-lab.js).

## Pruebas funcionales y gates

- Suite web: **70/70** pruebas. Incluye T01/T02, frescura 120/300 s, preferencias por usuario y regresión GPS/MDM Web. `npm run typecheck` del monorepo, `npm run contracts:check`, `npm run build --workspace @geops/web`, `npm run lint` y `git diff --check` pasaron. Lint reportó 24 advertencias de estilo sin errores; build advirtió sobre tamaño del bundle principal.
- Navegador: recorrido normal, hueco, última conocida, histórico, vacío, puntos y menú de capas. La última ubicación histórica se etiqueta como final del recorrido, sin actualidad. Preferencia de puntos persistió tras recarga; restaurar capas devolvió el estado predeterminado.
- Interacción: zoom 16 se conservó tras añadir posición (misma URL de tesela); el host Leaflet siguió conectado tras actualización y cambio de contexto. Seguir última pasó `false → true → false` con arrastre manual, volvió a `true` al reactivarlo y a `false` al cambiar contexto. Pantalla completa entró y salió correctamente.
- El número de peticiones HTTP por carga fue igual antes y después en cada escala; ninguna fue a `/api/`. No se modificó la frecuencia de polling ni se añadieron consultas en el frontend operativo.

T03 (flechas por zoom y ausencia sobre huecos) se verificó visualmente en el navegador: 7 flechas al zoom original, 0 tras alejar cuatro niveles y 7 al restaurarlo; no hay flechas sobre el tramo gris. Queda pendiente una prueba unitaria aislada de geometría. T04/T05 se cubrieron mediante navegador y preferencias unitarias; T08/T10/T11/T12/T13 mantienen sus ampliaciones planificadas para waves futuras. La prueba de 100 000 puntos es un estrés de dibujo y no reemplaza la medición p50/p95 prevista en T12.

## Alcance y riesgos

No se modificaron APK, servicios GPS/MDM, API, contratos, bases, contenedores, staging, producción ni `main`; tampoco se desplegó. El servidor local aislado no detuvo ni intervino en la prueba de resiliencia de campo. No se verificó el estado de esa prueba desde este laboratorio. Las cifras de 50 000 y 100 000 no equivalen a un historial real autorizado, y la capa de puntos diagnósticos puede ser costosa si se activa con cantidades extremas. La validación visual adicional de móvil, contraste, p50/p95 y datos de campo pertenece a las waves posteriores.
