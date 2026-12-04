import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client.js';
import { loadCommercialCatalog, type CommercialCatalog } from './commercial-catalog.js';
import { activeCatalogZone, mergeSelectedClientSites } from './commercial-model.js';

export type CommercialCatalogStatus = 'loading' | 'ready' | 'empty' | 'forbidden' | 'error';

export function useCommercialCatalog(userId?: string) {
  const [catalog, setCatalog] = useState<CommercialCatalog>({
    access: false,
    clients: [],
    sites: [],
  });
  const [status, setStatus] = useState<CommercialCatalogStatus>('loading');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detailError, setDetailError] = useState(false);
  useEffect(() => {
    if (!userId) {
      setCatalog({ access: false, clients: [], sites: [] });
      setStatus('forbidden');
      return;
    }
    let current = true;
    setStatus('loading');
    void loadCommercialCatalog(() => current)
      .then((result) => {
        if (!current) return;
        setCatalog(result);
        setStatus(!result.access ? 'forbidden' : result.sites.length ? 'ready' : 'empty');
      })
      .catch((error) => {
        if (!current) return;
        setCatalog({ access: false, clients: [], sites: [] });
        setStatus(
          error && typeof error === 'object' && 'status' in error && error.status === 403
            ? 'forbidden'
            : 'error',
        );
      });
    return () => {
      current = false;
    };
  }, [userId]);

  const selectSite = useCallback(
    async (siteId: string) => {
      setSelectedId(siteId);
      setDetailError(false);
      const site = catalog.sites.find((item) => item.siteId === siteId);
      const client = catalog.clients.find((item) => item.id === site?.clientId);
      if (!site || !client) return;
      try {
        const response = await api.sites(client.id);
        setCatalog((current) => ({
          ...current,
          sites: mergeSelectedClientSites(current.sites, client, response.items),
        }));
        const zones = await api.geofences(client.id, siteId);
        const zone = activeCatalogZone(zones.items);
        setCatalog((current) => ({
          ...current,
          sites: current.sites.map((item) => (item.siteId === siteId ? { ...item, zone } : item)),
        }));
      } catch {
        setDetailError(true);
      }
    },
    [catalog.clients, catalog.sites],
  );

  return { catalog, status, selectedId, setSelectedId, selectSite, detailError };
}
