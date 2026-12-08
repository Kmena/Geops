-- Backfill active sites without any geofence. Application site creation now
-- writes the same first revision in the transaction that creates the site.
-- Existing revisions remain immutable, including intentionally inactive ones.

WITH seeded AS (
  INSERT INTO client_geofence_revision
    (tenant_id,client_id,site_id,revision,center,radius_m,min_dwell_s,state,created_by,reason)
  SELECT s.tenant_id,s.client_id,s.id,1,s.center,60,600,'ACTIVE',s.created_by,
    'Geocerca mínima automática de 60 m'
  FROM client_site s JOIN client c ON c.tenant_id=s.tenant_id AND c.id=s.client_id
  WHERE s.state='ACTIVE' AND c.state='ACTIVE'
    AND NOT EXISTS (SELECT 1 FROM client_geofence_revision g WHERE g.site_id=s.id)
  RETURNING site_id
)
UPDATE catalog_revision SET version=version+1
WHERE singleton=true AND EXISTS (SELECT 1 FROM seeded);
