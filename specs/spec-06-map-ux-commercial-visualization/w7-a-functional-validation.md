# W7-A · Validación funcional del mapa

**`FUNCTIONAL_MAP_VALIDATION=NOT_RUN` · `CHROMIUM_22_CHECKS=NOT_RUN`.** Las sondas de la página principal y salud devolvieron HTTP 200. Se conservaron las mediciones de preflight. Las comprobaciones de comportamiento requieren la candidata instalada y fixtures sintéticos autorizados.

| Grupo de comprobaciones | Alcance pendiente en staging |
| --- | --- |
| GPS visual | Líneas, puntos originales, dirección, discontinuidades, última posición, frescura, capas y recorridos extensos. |
| Mapa comercial | Clustering, clientes multisedes, pines por estado, geozonas, ruta planificada esquemática, visitas programadas y adicionales existentes, tarjetas y candidatos KMZ. |
| Contexto y visualización | Cambio de vendedor, dispositivo, fecha y jornada, y vista móvil. |

Las 22 comprobaciones y capturas del laboratorio son una referencia para ejecutar el guion sobre staging. El ensayo ahí debe conservar capturas de escritorio y móvil, resultados por comprobación, respuestas 5xx y vínculo con la versión y los fixtures usados. La distinción visual entre ruta esquemática y navegación vial sigue siendo parte del criterio. [Playwright de W6-R5](../../output/playwright/spec06-w6-r5/settled/results.json) · [Captura de referencia](../../output/playwright/spec06-w6-r5/settled/01-candidatos-y-visita-adicional.png).
