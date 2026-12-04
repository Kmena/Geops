import { useCallback, useEffect, useState } from 'react';
import { loadCommercialCatalog, type CommercialCatalog } from './commercial-catalog.js';

export type CommercialCatalogStatus = 'loading' | 'ready' | 'empty' | 'forbidden' | 'error';

export function useCommercialCatalog(userId?: string) {
  const [catalog, setCatalog] = useState<CommercialCatalog>({
    access: false,
    sites: [],
  });
  const [status, setStatus] = useState<CommercialCatalogStatus>('loading');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);
  useEffect(() => {
    void refreshToken;
    setSelectedId(null);
    setCatalog({ access: false, sites: [] });
    if (!userId) {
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
        setCatalog({ access: false, sites: [] });
        setStatus(
          error && typeof error === 'object' && 'status' in error && error.status === 403
            ? 'forbidden'
            : 'error',
        );
      });
    return () => {
      current = false;
    };
  }, [userId, refreshToken]);

  const selectSite = useCallback((siteId: string) => setSelectedId(siteId), []);
  const refresh = useCallback(() => setRefreshToken((current) => current + 1), []);

  return { catalog, status, selectedId, setSelectedId, selectSite, refresh, detailError: false };
}
