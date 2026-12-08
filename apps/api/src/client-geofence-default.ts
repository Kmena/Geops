import type { PoolClient } from 'pg';

export const DEFAULT_GEOFENCE_RADIUS_M = 60;
export const DEFAULT_GEOFENCE_DWELL_S = 600;

export async function createDefaultGeofence(
  db: PoolClient,
  tenantId: string,
  clientId: string,
  siteId: string,
  actorId: string,
): Promise<void> {
  await db.query(
    `INSERT INTO client_geofence_revision
      (tenant_id,client_id,site_id,revision,center,radius_m,min_dwell_s,state,created_by,reason)
     SELECT s.tenant_id,s.client_id,s.id,1,s.center,$4,$5,'ACTIVE',$6,
       'Geocerca mínima automática de 60 m'
     FROM client_site s JOIN client c ON c.tenant_id=s.tenant_id AND c.id=s.client_id
     WHERE s.tenant_id=$1 AND s.client_id=$2 AND s.id=$3
       AND s.state='ACTIVE' AND c.state='ACTIVE'
       AND NOT EXISTS (SELECT 1 FROM client_geofence_revision g WHERE g.site_id=s.id)`,
    [tenantId, clientId, siteId, DEFAULT_GEOFENCE_RADIUS_M, DEFAULT_GEOFENCE_DWELL_S, actorId],
  );
}
