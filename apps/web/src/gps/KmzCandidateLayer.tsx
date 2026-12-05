import { useEffect, useState } from 'react';
import type * as Leaflet from 'leaflet';
import { importsApi, type MapPoint, type Session } from '../imports/api.js';
import { clusterCommercialSites } from './commercial-clusters.js';
import { validCommercialCoordinate } from './commercial-model.js';

type Candidate = MapPoint & { siteId: string };
const EMPTY: Candidate[] = [];

export function KmzCandidateLayer({
  map,
  engine,
  view,
}: {
  map: Leaflet.Map | null;
  engine: typeof Leaflet | null;
  view: number;
}) {
  const [allowed, setAllowed] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [imports, setImports] = useState<Session[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [page, setPage] = useState<{ cursor?: string }>({});
  const [importId, setImportId] = useState('');
  const [fetching, setFetching] = useState(false);
  const [listStatus, setListStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [result, setResult] = useState<{ id: string; items: Candidate[] } | null>(null);
  const [readError, setReadError] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [group, setGroup] = useState<Candidate[]>([]);
  const points = enabled && result?.id === importId ? result.items : EMPTY;
  const selected = points.find((point) => point.siteId === selectedId);

  useEffect(() => {
    const request = new AbortController();
    void importsApi
      .capabilities(request.signal)
      .then(({ capabilities }) => {
        if (!request.signal.aborted) setAllowed(capabilities.includes('catalog.import.read'));
      })
      .catch(() => {});
    return () => request.abort();
  }, []);
  useEffect(() => {
    if (!enabled || !allowed) return;
    const request = new AbortController();
    setListStatus('loading');
    void importsApi
      .sessions(request.signal, page.cursor)
      .then((response) => {
        if (request.signal.aborted) return;
        setImports((previous) => (page.cursor ? [...previous, ...response.items] : response.items));
        setCursor(response.next_cursor ?? null);
        setListStatus('ready');
      })
      .catch(() => {
        if (!request.signal.aborted) setListStatus('error');
      });
    return () => request.abort();
  }, [allowed, enabled, page]);
  useEffect(() => {
    if (!enabled || !allowed || !importId) return;
    const request = new AbortController();
    setReadError('');
    setFetching(true);
    void importsApi
      .candidateMap(importId, request.signal)
      .then(({ items }) => {
        if (request.signal.aborted) return;
        setResult({
          id: importId,
          items: items
            .filter(
              (item) =>
                item.record_type === 'CLIENT_CANDIDATE' &&
                validCommercialCoordinate(item.latitude, item.longitude),
            )
            .map((item) => ({ ...item, siteId: item.record_id })),
        });
      })
      .catch(() => {
        if (!request.signal.aborted)
          setReadError(
            'La importación no está disponible para revisión. Elige otra o vuelve a analizarla.',
          );
      })
      .finally(() => {
        if (!request.signal.aborted) setFetching(false);
      });
    return () => request.abort();
  }, [allowed, enabled, importId]);
  useEffect(() => {
    void view;
    if (!map || !engine || !points.length || !Number.isFinite(map.getZoom())) return;
    const layer = engine.layerGroup().addTo(map);
    const size = map.getSize();
    for (const cluster of clusterCommercialSites(
      points,
      (lat, lon) => map.latLngToContainerPoint([lat, lon]),
      map.getZoom(),
      size.x,
      size.y,
      selectedId || null,
    )) {
      const count = cluster.sites.length;
      const first = cluster.sites[0];
      const title =
        count > 1 ? `${count} candidatos KMZ` : `Candidato KMZ · ${first?.name ?? 'Sin nombre'}`;
      const label = document.createElement('span');
      label.textContent = count > 1 ? String(count) : 'K';
      engine
        .marker([cluster.latitude, cluster.longitude], {
          title,
          alt: title,
          keyboard: true,
          zIndexOffset: 200,
          icon: engine.divIcon({
            className: 'gps-kmz-pin',
            html: label,
            iconSize: [28, 28],
            iconAnchor: [-10, 26],
          }),
        })
        .addTo(layer)
        .on('click', () => {
          if (count === 1 && first) {
            setSelectedId(first.siteId);
            setGroup([]);
          } else {
            setSelectedId('');
            setGroup(cluster.sites);
          }
        });
    }
    return () => {
      map.removeLayer(layer);
    };
  }, [map, engine, view, points, selectedId]);
  if (!allowed) return null;
  const choose = (id: string) => {
    setImportId(id);
    setSelectedId('');
    setGroup([]);
    setResult(null);
    setReadError('');
    setFetching(false);
  };
  return (
    <section className="gps-kmz-control" aria-label="Capa de candidatos KMZ">
      <label>
        <input
          type="checkbox"
          checked={enabled}
          onChange={(event) => {
            setEnabled(event.target.checked);
            setImports([]);
            setCursor(null);
            setPage({});
            choose('');
          }}
        />{' '}
        Candidatos KMZ
      </label>
      {enabled && (
        <>
          <p>Revisión de importación. Estos puntos no acreditan visitas.</p>
          {listStatus === 'loading' && <small role="status">Consultando importaciones…</small>}
          {listStatus === 'error' && (
            <button type="button" onClick={() => setPage({})}>
              Reintentar importaciones
            </button>
          )}
          <label>
            Importación de revisión{' '}
            <select value={importId} onChange={(event) => choose(event.target.value)}>
              <option value="">Seleccionar importación</option>
              {imports
                .filter((session) => session.state === 'READY')
                .map((session) => (
                  <option key={session.import_id} value={session.import_id}>
                    {session.file_name ?? 'Archivo KMZ'} ·{' '}
                    {new Date(session.created_at).toLocaleDateString('es-GT')}
                  </option>
                ))}
            </select>
          </label>
          {cursor && (
            <button
              type="button"
              disabled={listStatus === 'loading'}
              onClick={() => setPage({ cursor })}
            >
              Más importaciones
            </button>
          )}
          {importId && fetching && <small role="status">Consultando candidatos…</small>}
          {importId && readError && <small role="alert">{readError}</small>}
          {importId && !fetching && result?.id === importId && (
            <small role="status">{points.length} candidatos KMZ</small>
          )}
          {group.length > 1 && (
            <fieldset>
              <legend>Candidatos KMZ agrupados</legend>
              {group.map((candidate) => (
                <button
                  type="button"
                  key={candidate.siteId}
                  onClick={() => {
                    setSelectedId(candidate.siteId);
                    setGroup([]);
                  }}
                >
                  {candidate.name ?? 'Candidato sin nombre'}
                </button>
              ))}
            </fieldset>
          )}
          {selected && (
            <p role="status">
              <strong>{selected.name ?? 'Candidato sin nombre'}</strong> · Candidato KMZ
            </p>
          )}
        </>
      )}
    </section>
  );
}
