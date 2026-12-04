# R1-A — contrato cartográfico de establecimientos

`GET /v1/admin/catalog-map/sites?limit=250&cursor=...`

Requiere sesión administrativa, acceso al tenant operativo y `visit.catalog.read`. Devuelve establecimientos confirmados activos de clientes activos del tenant autorizado. No consulta ni promociona puntos KMZ candidatos. El contrato `/v1/admin/clients` mantiene una fila por cliente y su primera sede por compatibilidad con `ClientCatalog` y `RouteCatalog`.

Respuesta:

```json
{
  "items": [
    {
      "site_id": "uuid",
      "client_id": "uuid",
      "client_code": "C001",
      "client_name": "Cliente",
      "site_code": "S001",
      "site_name": "Establecimiento",
      "latitude": 14.6,
      "longitude": -90.5,
      "zone": {
        "revision": 2,
        "latitude": 14.6,
        "longitude": -90.5,
        "radius_m": 100
      }
    }
  ],
  "next_cursor": null
}
```

`zone` es `null` si no existe geozona o la última revisión está inactiva. La revisión activa corresponde a cada sede, nunca se copia desde otra sede del cliente. `limit` acepta 1–500, por defecto 250. El cursor opaco ordena por `(client_id,site_id)` y se valida antes de consultar. Parámetros desconocidos o cursores malformados producen 422; falta de permiso produce 403. Cada página consulta sedes y geozonas mediante una sola sentencia SQL, sin N+1. El orden se apoya en `client_site_client`; la revisión reciente usa `client_geofence_current`.

La tabla `client_site` exige `center` no nulo y coordenadas dentro de rango. Un DTO inválido recibido por Web se omite en el adaptador y se registra como dato no representable; no se inventa coordenada. La paginación no establece una instantánea transaccional entre páginas: una mutación concurrente podría mover una sede entre lecturas. La Web deduplica por `site_id` y recarga el catálogo al cambiar de perfil; un token de revisión global para invalidación se evaluará con mediciones reales si se necesita.

Este endpoint entrega identidad y geometría. Los estados de visita permanecen en `/v1/admin/compliance`, que exige permisos separados. No afirma visita fuera de ruta ni cambia el motor de evaluación.
