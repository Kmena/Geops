import type { CommercialSite } from './commercial-model.js';

export interface CommercialCluster {
  key: string;
  latitude: number;
  longitude: number;
  sites: CommercialSite[];
}

export function clusterCommercialSites(
  sites: CommercialSite[],
  project: (latitude: number, longitude: number) => { x: number; y: number },
  zoom: number,
  width: number,
  height: number,
  selectedId: string | null,
): CommercialCluster[] {
  const buckets = new Map<string, CommercialSite[]>();
  for (const site of sites) {
    const pixel = project(site.latitude, site.longitude);
    if (
      site.siteId !== selectedId &&
      (pixel.x < -80 || pixel.y < -80 || pixel.x > width + 80 || pixel.y > height + 80)
    )
      continue;
    const cell = zoom >= 18 ? 32 : zoom >= 16 ? 52 : 72;
    const key =
      site.siteId === selectedId
        ? `selected:${site.siteId}`
        : `grid:${Math.floor(pixel.x / cell)}:${Math.floor(pixel.y / cell)}`;
    const bucket = buckets.get(key) ?? [];
    bucket.push(site);
    buckets.set(key, bucket);
  }
  return [...buckets].map(([key, members]) => ({
    key,
    latitude: members.reduce((sum, site) => sum + site.latitude, 0) / members.length,
    longitude: members.reduce((sum, site) => sum + site.longitude, 0) / members.length,
    sites: members,
  }));
}
