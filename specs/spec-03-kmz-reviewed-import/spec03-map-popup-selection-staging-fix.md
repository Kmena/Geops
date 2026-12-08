# SPEC-03 — Selección tras cerrar el popup del mapa

**Fecha:** 2026-12-08 21:43 UTC  
**Entorno:** `https://geops-staging.duckdns.org/imports`  
**Estado:** `STAGING_DEPLOY_PASS`

## Hallazgo y cambio

Después de elegir un cliente en la lista de un punto KMZ y cerrar el popup, pulsar otra bolita podía producir solo zoom. Las áreas transparentes de clic de puntos cercanos se superponen; Leaflet entrega el evento a la última capa alcanzada. La versión anterior también permitía zoom por doble clic del mapa.

El commit de aplicación `988d659bde788ea56720e8b04fa580f12903e98c` calcula qué punto visible está más cerca del clic, conserva el área pulsable y las etiquetas al pasar el cursor, desactiva el zoom por doble clic y evita que los botones del popup propaguen el clic al mapa. El zoom sigue disponible mediante el control del mapa y «Acercar mapa».

## Verificación

- Compilación Web y 92 pruebas Web: PASS. La regresión nueva cubre bolitas vecinas con áreas pulsables superpuestas. Detector Impeccable: sin hallazgos automáticos.
- [Publicación manual de imágenes](https://github.com/Kmena/Geops/actions/runs/48167786499): PASS. Docker Desktop local no estaba disponible.
- API inmutable: `ghcr.io/kmena/geops-api@sha256:e59ed34cd3eeec82b3f7b82d9ce7e0440dc4b23ef5c728580a7f3669ad6a39bc`.
- Web inmutable: `ghcr.io/kmena/geops-web@sha256:1d77a5747440f9e15491dadfdc7a26044c5a6ce369ab40bdebc4c71d038b52f4`.
- Manifiesto candidato SHA-256: `d0299caacfa3c70b014d566045c8790e88440957d16a770dfb67d7c83d07bb80`. Las 47 migraciones y el hash del ledger `567a45e7526d9671b2d7c23502ca699951142f6e51b8d1f07e6accf742fe443c` permanecieron iguales.
- `geops-staging-simple deploy` emitió `deployment.success`; estado posterior: gate abierto y API/Web/DB saludables. El nuevo bundle se sirve en `/assets/index-BbxOXtLl.js`.
- La persona usuaria recargó la pantalla y confirmó que puede seleccionar varios puntos después de cerrar el popup (18 seleccionados en la sesión de prueba).

No se modificó producción ni se ejecutó ninguna migración nueva.
