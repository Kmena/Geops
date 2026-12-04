import { api } from '../api/client.js';
import { sitesFromMapRows, type CommercialSite } from './commercial-model.js';

export interface CommercialCatalog {
  access: boolean;
  sites: CommercialSite[];
}

export async function loadCommercialCatalog(
  isCurrent: () => boolean = () => true,
): Promise<CommercialCatalog> {
  const access = await api.catalogCapabilities();
  if (!access.capabilities.includes('visit.catalog.read')) return { access: false, sites: [] };
  const sites = new Map<string, CommercialSite>();
  let cursor: string | null = null;
  const seen = new Set<string>();
  do {
    if (!isCurrent()) return { access: true, sites: [] };
    const page = await api.catalogMapSites({ limit: 500, ...(cursor ? { cursor } : {}) });
    for (const site of sitesFromMapRows(page.items)) sites.set(site.siteId, site);
    cursor = page.next_cursor;
    if (cursor) {
      if (seen.has(cursor)) throw new Error('invalid_catalog_pagination');
      seen.add(cursor);
    }
  } while (cursor);
  return { access: true, sites: [...sites.values()] };
}
