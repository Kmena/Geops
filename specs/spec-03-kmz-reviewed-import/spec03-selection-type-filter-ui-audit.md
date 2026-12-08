# UIAudit — selección y filtro de tipos KMZ

**Fecha:** 2026-12-08  
**Entorno:** https://geops-staging.duckdns.org/imports  
**Commit funcional:** `f058717720f6deb9e57d5582d8a0614daf545333`  
**Resultado:** `STAGING_DEPLOY_PASS`

## Veredicto de integridad

La vista conserva una selección identificada por `record_id` entre páginas y filtros. La acción para crear clientes estaba debajo de una tabla de hasta 50 filas, mientras el resumen de selección solo ofrecía «Revisar seleccionados» y «Limpiar selección». El mapa mostraba las paradas semanales en otro color, pero su leyenda no explicaba ese color y el popup no indicaba el tipo ni el estado. El filtro «Tipo» afectaba la tabla, pero dejaba todos los puntos visibles en el mapa.

Ahora la barra de selección muestra «Crear clientes seleccionados», cuenta los puntos listos para crear y separa paradas semanales y otros registros por revisar. El botón conserva la selección y enfoca la revisión del lote. Si hay una mezcla, la vista previa incluye únicamente los clientes aptos y los demás permanecen seleccionados. El mapa y la tabla comparten el filtro de tipo; los puntos del popup y la lista de seleccionados muestran tipo y estado. El mapa explica cuando una ruta no tiene punto y cuando la selección queda oculta por el filtro.

## Salud de la interfaz

| Dimensión | Puntuación | Evidencia |
| --- | ---: | --- |
| Accesibilidad | 3/4 | Botones con `aria-pressed`, foco al paso de creación, tabla con selección por teclado y controles de 44 px. |
| Rendimiento | 3/4 | La selección cambia estilos de marcadores sin reconstruirlos; el agrupamiento se actualiza con el zoom. |
| Adaptación | 3/4 | Controles flexibles y lista desplazable; no se realizó una captura autenticada en móvil. |
| Tema | 2/4 | La vista conserva colores CSS y del mapa definidos directamente, sin tokens para todos los estados. |
| Integridad | 3/4 | Tipos, estados, selección y vista previa están vinculados a datos KMZ; el servidor mantiene la validación antes de guardar o confirmar. |
| **Total** | **14/20** | **Bueno** |

## Hallazgos y acciones

- **P0 resuelto — creación oculta tras la tabla.** La selección de puntos parecía ser el final del flujo. El botón nuevo inicia una revisión explícita desde la barra de seleccionados.
- **P1 resuelto — tipos y estados ambiguos.** La leyenda omitía «Parada semanal», el popup mostraba solo nombre e ID y el filtro de tipo no controlaba el mapa. Se añadieron etiquetas, colores explicados y filtro compartido.
- **P1 pendiente de regla de negocio — paradas semanales.** La API no permite convertir `WEEKLY_STOP` en cliente mediante `CREATE`. La interfaz lo indica y conserva esos puntos para revisión; cambiar esa regla requiere decidir si cada parada representa realmente un cliente.
- **P2 existente — tema.** Los colores del mapa y parte del CSS siguen definidos directamente. Un pase posterior de tokens debe comprobar contraste y modo oscuro.

## Verificación

- Compilación Web: PASS. Siete pruebas dirigidas: PASS. Detector Impeccable: `[]`.
- El trabajo `kmz_type_filter_staging` de [GitHub Actions](https://github.com/Kmena/Geops/actions/runs/48174943521) publicó las imágenes. El trabajo genérico `validate` se rechazó porque su gate solo admite `main`; no participó en esta publicación.
- Web: `ghcr.io/kmena/geops-web@sha256:bca440b32dbee018aaaaf23cf3f0de0e87de810fe2ce15a7d4e1d2f0862c2743`. API sin cambios funcionales, reetiquetada por el operador.
- `geops-staging-simple deploy` emitió `deployment.success`. Gate abierto; API, Web y DB saludables; 47 migraciones con ledger `567a45e7526d9671b2d7c23502ca699951142f6e51b8d1f07e6accf742fe443c`; `/health` e `/imports` HTTP 200.
- No se confirmó ninguna importación real ni se modificó producción. La selección interactiva después de la recarga queda por comprobar con una sesión administrativa.
