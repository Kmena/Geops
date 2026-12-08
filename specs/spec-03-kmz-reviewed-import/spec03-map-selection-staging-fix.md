# SPEC-03 — Selección de puntos agrupados en staging

**Fecha:** 2026-12-08 20:47 UTC  
**Estado:** `STAGING_DEPLOY_PASS`  
**Entorno:** `https://geops-staging.duckdns.org/imports`

## Incidente y corrección

Con dos registros ya seleccionados, pulsar otra bolita agrupada aumentaba el zoom; la lista para elegir un registro solo aparecía al llegar al zoom máximo. La persona administradora lo percibía como un límite de dos selecciones. El código de selección admite hasta 100 registros por lote.

El commit de aplicación `a7247643cfe2ebcc9b8cb197ac354a6247ab5d71` abre la lista al primer clic sobre cualquier grupo. La lista permite buscar por nombre o ID, muestra si cada punto está seleccionado y conserva «Acercar mapa» como acción explícita. La ayuda bajo el mapa describe ese comportamiento. La selección de un punto individual continúa alternándose con un clic.

## Validación y publicación

- Compilación Web, typecheck y 91 pruebas Web: PASS. Detector Impeccable: sin hallazgos automáticos. El lint dirigido conserva advertencias preexistentes en `KmzMap.tsx` y `KmzWorkspace.tsx`; el CSS nuevo pasó su comprobación.
- Docker Desktop local no arrancó. El [flujo manual de GitHub Actions](https://github.com/Kmena/Geops/actions/runs/48156896018) construyó la Web y reetiquetó la API instalada sin cambios funcionales. El trabajo temporal se retiró de la rama después de publicar las imágenes.
- API: `ghcr.io/kmena/geops-api@sha256:c8348eafb8300aeb2022001a135231ba5cd816adc6128e112b8ba05972d150f2`.
- Web: `ghcr.io/kmena/geops-web@sha256:444fa31435fe0e4f4274ea2488d97a0f02c1d447f03204c38715122861e771a8`.
- Manifiesto candidato SHA-256: `72847831b904d980b822d0f48bd3ad4456eac0414fc456f8f88eb80f35a42235`. El catálogo permaneció en 47 migraciones y hash `567a45e7526d9671b2d7c23502ca699951142f6e51b8d1f07e6accf742fe443c`.
- El operador `geops-staging-simple deploy` registró `deployment.success`. La comprobación posterior mostró gate abierto, API/Web/DB saludables y `/health` HTTP 200. El bundle servido incluye la lista, búsqueda y opción de acercar.
- La persona usuaria recargó la importación y confirmó que ahora puede seleccionar más de dos clientes.

No se modificó producción ni se ejecutaron migraciones nuevas. El primer intento de deploy rechazó el permiso `664` del manifiesto; se corrigió a `600` y el despliegue posterior terminó correctamente.
