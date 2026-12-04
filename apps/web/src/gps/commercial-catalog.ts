import { api, type CatalogClient } from '../api/client.js';
import { sitesFromClients, type CommercialSite } from './commercial-model.js';

export interface CommercialCatalog {
  access: boolean;
  clients: CatalogClient[];
  sites: CommercialSite[];
}

export async function loadCommercialCatalog(
  isCurrent: () => boolean = () => true,
): Promise<CommercialCatalog> {
  const access = await api.catalogCapabilities();
  if (!access.capabilities.includes('visit.catalog.read'))
    return { access: false, clients: [], sites: [] };
  const clients: CatalogClient[] = [];
  let cursor: string | null = null;
  const seen = new Set<string>();
  do {
    if (!isCurrent()) return { access: true, clients: [], sites: [] };
    const page = await api.clients({ limit: 100, ...(cursor ? { cursor } : {}) });
    clients.push(...page.items);
    cursor = page.next_cursor;
    if (cursor) {
      if (seen.has(cursor)) throw new Error('invalid_catalog_pagination');
      seen.add(cursor);
    }
  } while (cursor);
  return { access: true, clients, sites: sitesFromClients(clients) };
}
