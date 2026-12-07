-- Read-only. Run with a scoped, authorized database role; no legacy revision is edited.
WITH ranked AS (
  SELECT tenant_id, client_id, site_id, revision, state, radius_m, created_at,
         row_number() OVER (PARTITION BY tenant_id, site_id ORDER BY revision DESC) AS newest
  FROM client_geofence_revision
)
SELECT tenant_id, client_id, site_id, revision, state, radius_m, created_at,
       (newest = 1) AS current_revision
FROM ranked
WHERE radius_m < 60
ORDER BY tenant_id, client_id, site_id, revision;
