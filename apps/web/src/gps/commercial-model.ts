import type { CatalogClient, CatalogGeofence, CatalogMapSite, CatalogSite } from '../api/client.js';

export interface CommercialZone {
  latitude: number;
  longitude: number;
  radiusM: number;
  revision: number;
  source: 'catalog' | 'visit';
}

export interface CommercialSite {
  siteId: string;
  clientId: string;
  clientCode: string;
  clientName: string;
  siteCode: string;
  siteName: string;
  latitude: number;
  longitude: number;
  zone: CommercialZone | null;
}

export function validCommercialCoordinate(latitude: number, longitude: number): boolean {
  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180
  );
}

export function sitesFromMapRows(rows: CatalogMapSite[]): CommercialSite[] {
  return rows.flatMap((row) => {
    if (!row.site_id || !row.client_id || !validCommercialCoordinate(row.latitude, row.longitude))
      return [];
    const zone = row.zone;
    return [
      {
        siteId: row.site_id,
        clientId: row.client_id,
        clientCode: row.client_code,
        clientName: row.client_name,
        siteCode: row.site_code,
        siteName: row.site_name,
        latitude: row.latitude,
        longitude: row.longitude,
        zone:
          zone &&
          zone.revision > 0 &&
          zone.radius_m > 0 &&
          validCommercialCoordinate(zone.latitude, zone.longitude)
            ? {
                latitude: zone.latitude,
                longitude: zone.longitude,
                radiusM: zone.radius_m,
                revision: zone.revision,
                source: 'catalog' as const,
              }
            : null,
      },
    ];
  });
}

export function sitesFromClients(clients: CatalogClient[]): CommercialSite[] {
  return clients.flatMap((client) =>
    client.state === 'ACTIVE' &&
    client.site_id &&
    client.latitude !== null &&
    client.longitude !== null &&
    validCommercialCoordinate(client.latitude, client.longitude)
      ? [
          {
            siteId: client.site_id,
            clientId: client.id,
            clientCode: client.code,
            clientName: client.name,
            siteCode: '',
            siteName: '',
            latitude: client.latitude,
            longitude: client.longitude,
            zone: null,
          },
        ]
      : [],
  );
}

export function mergeSelectedClientSites(
  current: CommercialSite[],
  client: CatalogClient,
  sites: CatalogSite[],
): CommercialSite[] {
  const byId = new Map(current.map((site) => [site.siteId, site]));
  for (const site of sites) {
    if (site.state !== 'ACTIVE' || !validCommercialCoordinate(site.latitude, site.longitude))
      continue;
    byId.set(site.id, {
      siteId: site.id,
      clientId: client.id,
      clientCode: client.code,
      clientName: client.name,
      siteCode: site.code,
      siteName: site.name,
      latitude: site.latitude,
      longitude: site.longitude,
      zone: byId.get(site.id)?.zone ?? null,
    });
  }
  return [...byId.values()];
}

export function activeCatalogZone(zones: CatalogGeofence[]): CommercialZone | null {
  const latest = zones.reduce<CatalogGeofence | null>(
    (current, zone) => (current === null || zone.revision > current.revision ? zone : current),
    null,
  );
  return latest?.state === 'ACTIVE' &&
    latest.radius_m > 0 &&
    validCommercialCoordinate(latest.latitude, latest.longitude)
    ? {
        latitude: latest.latitude,
        longitude: latest.longitude,
        radiusM: latest.radius_m,
        revision: latest.revision,
        source: 'catalog',
      }
    : null;
}
