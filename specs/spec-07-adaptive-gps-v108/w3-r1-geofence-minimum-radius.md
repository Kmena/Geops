# W3-R1 — Radio mínimo comercial

`client_geofence_revision` representa geozonas circulares de clientes/sedes. El único escritor del API, `ClientCatalogService.createGeofence`, rechaza nuevas revisiones inferiores a 60 m; `catalogCapabilities` publica `min_radius_m=60` y Web lo valida. El formulario conserva 100 m por defecto. El límite máximo configurado y la regla de 600 s acumulados no cambian. Importaciones KMZ no escriben esta tabla; una publicación posterior pasa por el mismo endpoint. La lectura histórica admite radios previos <60 m.

Prueba sintética PostGIS: 81 comprobaciones, incluyendo 59,99 m rechazado, 60 m aceptado, revisión previa de 50 m preservada y nueva revisión 2 de 60 m.
