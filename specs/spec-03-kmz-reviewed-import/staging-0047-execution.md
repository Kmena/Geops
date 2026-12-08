# Staging 0047: KMZ y geocerca de 60 m

Ejecución: 8 de diciembre de 2026, solo staging. Commit funcional: `67ea30e46207feb084d3c86e8bc5fdca5101cd92`, integrado en `codex/spec06-spec07-staging-release` y publicado en GitHub.

- Estado previo: 46 migraciones; ledger `a82c1f0e9652a9de6bebf1fb7c81f36fb3b3d95a640d207897f98c19b2a89112`; gate abierto; API, Web y DB healthy.
- Cambio SQL único: `0047_default_client_geofence.sql`, SHA-256 `6e11ffc9b1d6c1c8f4b03928fd136ac2d357dec5c7f61fe00875504d98e9f7f6`. El prefijo 0001–0046 de la imagen candidata coincide con staging.
- [Manifiesto exacto](staging-0047-manifest.json): API, Web y fallback v4 publicados y descargados de GHCR por digest. Copia entregada a `/home/abi/geops-kmz-0047-67ea30e/operator-manifest.json`, SHA-256 `c143c63afa710cf1a151859623fe893191cf7a84fd9ead89a4c4ab7ac6400346`. Se conservó el manifiesto anterior.
- `geops-staging-simple deploy` terminó con `deployment.success` el `2026-12-08T19:10:08Z`. El controlador informó `backup.verified`, migración y comprobación de ledger correctas. Respaldo: `geops-stage-20261208T190920Z.dump`, SHA-256 `30987dd148a4c04b4e2bd18c0659c672f37b33429a3fbb5188b0c12b312c1c97`.
- Estado final: 47 migraciones; ledger `567a45e7526d9671b2d7c23502ca699951142f6e51b8d1f07e6accf742fe443c`; commit `67ea30e`; gate abierto; API, Web y DB healthy. `check` protegido terminó con código 0. `/health/ready` y `/imports` respondieron HTTP 200.

La ruta `/imports` exige sesión. La prueba interactiva autenticada del mapa y el conteo de geocercas rellenadas en staging no se realizaron en esta sesión.
