import { useEffect, useMemo, useRef, useState } from 'react';
import type * as Leaflet from 'leaflet';
import type { RemotePosition } from './remote.js';
import { tileAttribution, tileTemplate } from './map-model.js';
import {
  createGpsTrackLayers,
  syncGpsTrackLayers,
  type GpsTrackLayers,
  type TrackLayerVisibility,
  type GpsLayerVisibility,
} from './GpsTrackLayers.js';
import { projectTrack, visualFreshness } from './track-projection.js';
import { GpsMapControls, GpsMapLegend } from './GpsMapControls.js';
import {
  createCommercialMapLayers,
  syncCommercialMapLayers,
  type CommercialMapLayers,
} from './CommercialMapLayers.js';
import type { CommercialSite } from './commercial-model.js';
import { CommercialDetailCard, CommercialMapPanel } from './CommercialMapPanel.js';
import { KmzCandidateLayer } from './KmzCandidateLayer.js';
import {
  filterCommercialMapSites,
  type CommercialFilter,
  type CommercialMapSite,
} from './commercial-visit.js';
import type { CommercialContextStatus, CommercialRouteChoice } from './useCommercialContext.js';
import type { ComplianceVisit, CommercialExtraVisit } from '../api/client.js';
import type { CommercialCatalogStatus } from './useCommercialCatalog.js';
import {
  clearMapPreferences,
  DEFAULT_MAP_LAYERS,
  readMapPreferences,
  saveMapPreferences,
} from './map-preferences.js';
import 'leaflet/dist/leaflet.css';

const configuredTiles = tileTemplate(import.meta.env.VITE_GPS_TILE_URL as string | undefined);
type MapStatus = 'loading' | 'ready' | 'tiles-error' | 'engine-error';
export function GpsMap({
  positions,
  selectedId,
  onSelect,
  zone,
  historical = false,
  contextKey = 'default',
  userKey,
  commercial,
}: {
  positions: RemotePosition[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  zone: string;
  historical?: boolean;
  contextKey?: string;
  userKey?: string;
  commercial?: {
    status: CommercialCatalogStatus;
    sites: CommercialMapSite[];
    selectedId: string | null;
    onSelect: (siteId: string) => void;
    onClose: () => void;
    detailError?: boolean;
    onRefreshCatalog?: () => void;
    contextStatus?: CommercialContextStatus;
    routes?: CommercialRouteChoice[];
    selectedAssignmentId?: string | null;
    onRouteSelect?: (assignmentId: string) => void;
    routeVisits?: ComplianceVisit[];
    extraVisits?: CommercialExtraVisit[];
    workdayState?: 'AUTHORIZED' | 'MISSING' | 'UNKNOWN';
  };
}) {
  const frame = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<Leaflet.Map | null>(null);
  const layers = useRef<GpsTrackLayers | null>(null);
  const commercialLayers = useRef<CommercialMapLayers | null>(null);
  const tiles = useRef<Leaflet.TileLayer | null>(null);
  const engine = useRef<typeof Leaflet | null>(null);
  const fittedContext = useRef('');
  const previousEnd = useRef<string | null>(null);
  const [status, setStatus] = useState<MapStatus>('loading');
  const [online, setOnline] = useState(() => navigator.onLine);
  const [generation, setGeneration] = useState(0);
  const [zoomRevision, setZoomRevision] = useState(0);
  const [viewRevision, setViewRevision] = useState(0);
  const [cluster, setCluster] = useState<{
    sites: CommercialSite[];
    latitude: number;
    longitude: number;
  } | null>(null);
  const [commercialFilter, setCommercialFilter] = useState<CommercialFilter>('all');
  const [commercialSearch, setCommercialSearch] = useState('');
  const [clock, setClock] = useState(() => Date.now());
  const [visible, setVisible] = useState(() => typeof IntersectionObserver === 'undefined');
  const [activated, setActivated] = useState(visible);
  const [visibility, setVisibility] = useState<TrackLayerVisibility>(() =>
    readMapPreferences(userKey),
  );
  const gpsVisibility = useMemo<GpsLayerVisibility>(
    () => ({
      track: visibility.track,
      points: visibility.points,
      direction: visibility.direction,
      endpoints: visibility.endpoints,
      latest: visibility.latest,
    }),
    [
      visibility.track,
      visibility.points,
      visibility.direction,
      visibility.endpoints,
      visibility.latest,
    ],
  );
  const [follow, setFollow] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [controlError, setControlError] = useState<string | null>(null);
  const data = useMemo(() => projectTrack(positions), [positions]);
  const commercialFilterResult = useMemo(() => {
    const filtered = filterCommercialMapSites(
      commercial?.sites ?? [],
      commercialFilter,
      commercialSearch,
    );
    const selected = commercial?.sites.find((site) => site.siteId === commercial.selectedId);
    const pinned = Boolean(selected && !filtered.some((site) => site.siteId === selected.siteId));
    return { sites: pinned && selected ? [...filtered, selected] : filtered, pinned };
  }, [commercial?.sites, commercial?.selectedId, commercialFilter, commercialSearch]);
  const filteredCommercialSites = commercialFilterResult.sites;
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const onCommercialSelectRef = useRef(commercial?.onSelect);
  onCommercialSelectRef.current = commercial?.onSelect;

  useEffect(() => setVisibility(readMapPreferences(userKey)), [userKey]);
  useEffect(() => {
    void contextKey;
    setFollow(false);
    previousEnd.current = null;
    setCluster(null);
  }, [contextKey]);
  useEffect(() => {
    const update = () => setFullscreen(document.fullscreenElement === frame.current);
    document.addEventListener('fullscreenchange', update);
    return () => document.removeEventListener('fullscreenchange', update);
  }, []);

  useEffect(() => {
    if (!host.current || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) =>
      setVisible(Boolean(entry?.isIntersecting)),
    );
    observer.observe(host.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (visible) setActivated(true);
  }, [visible]);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  useEffect(() => {
    if (historical) return;
    const timer = window.setInterval(() => setClock(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, [historical]);

  useEffect(() => {
    if (!activated || !host.current) return;
    let disposed = false;
    let instance: Leaflet.Map | null = null;
    let resize: ResizeObserver | null = null;
    void import('leaflet')
      .then((L) => {
        if (disposed || !host.current) return;
        engine.current = L;
        instance = L.map(host.current, { zoomControl: false });
        map.current = instance;
        L.control
          .zoom({ position: 'topleft', zoomInTitle: 'Acercar mapa', zoomOutTitle: 'Alejar mapa' })
          .addTo(instance);
        layers.current = createGpsTrackLayers(L, instance);
        commercialLayers.current = createCommercialMapLayers(L, instance);
        if (configuredTiles) {
          tiles.current = L.tileLayer(configuredTiles, {
            maxZoom: 18,
            keepBuffer: 0,
            updateWhenIdle: true,
            updateWhenZooming: false,
            attribution: tileAttribution(),
          })
            .on('tileerror', () => {
              if (!disposed) setStatus('tiles-error');
            })
            .on('tileload', () => {
              if (!disposed)
                setStatus((current) => (current === 'tiles-error' ? current : 'ready'));
            });
        }
        instance.on('zoomend', () => setZoomRevision((value) => value + 1));
        instance.on('moveend', () => setViewRevision((value) => value + 1));
        instance.on('dragstart', () => setFollow(false));
        if (typeof ResizeObserver !== 'undefined') {
          resize = new ResizeObserver(() => instance?.invalidateSize());
          resize.observe(host.current);
        }
        setStatus('ready');
        setGeneration((value) => value + 1);
      })
      .catch(() => {
        if (!disposed) setStatus('engine-error');
      });
    return () => {
      disposed = true;
      resize?.disconnect();
      instance?.remove();
      map.current = null;
      layers.current = null;
      commercialLayers.current = null;
      tiles.current = null;
      engine.current = null;
      fittedContext.current = '';
    };
  }, [activated]);

  useEffect(() => {
    if (!generation || !engine.current || !map.current || !layers.current) return;
    const L = engine.current;
    const instance = map.current;
    if (
      data.ordered.length &&
      configuredTiles &&
      tiles.current &&
      !instance.hasLayer(tiles.current)
    )
      tiles.current.addTo(instance);
    if (!data.ordered.length && tiles.current && instance.hasLayer(tiles.current))
      instance.removeLayer(tiles.current);
    if (data.ordered.length && fittedContext.current !== contextKey) {
      fittedContext.current = contextKey;
      const only = data.ordered[0];
      if (data.ordered.length === 1 && only)
        instance.setView([only.latitude, only.longitude], 15, { animate: false });
      else
        instance.fitBounds(
          L.latLngBounds(data.ordered.map((point) => [point.latitude, point.longitude])),
          { padding: [48, 48], maxZoom: 16, animate: false },
        );
    }
    syncGpsTrackLayers(
      L,
      instance,
      layers.current,
      data,
      gpsVisibility,
      historical,
      zone,
      selectedId,
      (id) => onSelectRef.current(id),
    );
    if (follow && data.end && previousEnd.current && previousEnd.current !== data.end.event_id)
      instance.panTo([data.end.latitude, data.end.longitude], { animate: false });
    previousEnd.current = data.end?.event_id ?? null;
    void zoomRevision;
  }, [
    data,
    generation,
    zoomRevision,
    selectedId,
    gpsVisibility,
    historical,
    zone,
    contextKey,
    follow,
  ]);

  useEffect(() => {
    if (!generation || !engine.current || !map.current || !commercialLayers.current) return;
    if (!Number.isFinite(map.current.getZoom())) {
      if (!filteredCommercialSites.length) return;
      const bounds = engine.current.latLngBounds(
        filteredCommercialSites.map((site) => [site.latitude, site.longitude]),
      );
      if (filteredCommercialSites.length === 1) {
        const site = filteredCommercialSites[0];
        if (site) map.current.setView([site.latitude, site.longitude], 15, { animate: false });
      } else {
        map.current.fitBounds(bounds, { padding: [48, 48], maxZoom: 15, animate: false });
      }
    }
    syncCommercialMapLayers(
      engine.current,
      map.current,
      commercialLayers.current,
      filteredCommercialSites,
      commercial?.selectedId ?? null,
      visibility,
      commercial?.routeVisits ?? [],
      (id) => onCommercialSelectRef.current?.(id),
      (sites, latitude, longitude) => setCluster({ sites, latitude, longitude }),
    );
    void viewRevision;
  }, [
    generation,
    viewRevision,
    filteredCommercialSites,
    commercial?.selectedId,
    visibility,
    commercial?.routeVisits,
  ]);

  function toggleLayer(key: keyof TrackLayerVisibility) {
    setVisibility((current) => {
      const next = { ...current, [key]: !current[key] };
      saveMapPreferences(userKey, next);
      return next;
    });
  }
  function resetLayers() {
    clearMapPreferences(userKey);
    setVisibility({ ...DEFAULT_MAP_LAYERS });
  }
  function centerTrack() {
    if (!map.current || !engine.current || !data.ordered.length) return;
    const bounds = engine.current.latLngBounds(
      data.ordered.map((point) => [point.latitude, point.longitude]),
    );
    map.current.fitBounds(bounds, { padding: [48, 48], maxZoom: 16, animate: false });
  }
  function centerLatest() {
    if (!map.current || !data.end) return;
    map.current.panTo([data.end.latitude, data.end.longitude], { animate: false });
  }
  function toggleFollow() {
    if (!follow) centerLatest();
    setFollow(!follow);
  }
  async function toggleFullscreen() {
    setControlError(null);
    try {
      if (document.fullscreenElement === frame.current) await document.exitFullscreen();
      else if (frame.current?.requestFullscreen) await frame.current.requestFullscreen();
      else setControlError('La pantalla completa no está disponible en este navegador.');
    } catch {
      setControlError('No se pudo cambiar a pantalla completa. Inténtalo de nuevo.');
    }
  }

  const latest = data.end;
  const freshness = latest && !historical ? visualFreshness(latest.captured_at, clock) : null;
  const age = latest ? Math.max(0, Math.floor((clock - Date.parse(latest.captured_at)) / 1000)) : 0;
  const ageLabel =
    age < 60
      ? `${age} s`
      : age < 3600
        ? `${Math.floor(age / 60)} min`
        : `${Math.floor(age / 3600)} h`;
  const selectedCommercial = commercial?.sites.find(
    (site) => site.siteId === commercial.selectedId,
  );
  return (
    <div className="gps-map-frame" ref={frame}>
      <GpsMapControls
        visibility={visibility}
        onToggle={toggleLayer}
        onReset={resetLayers}
        onCenterTrack={centerTrack}
        onCenterLatest={centerLatest}
        onFullscreen={() => void toggleFullscreen()}
        follow={follow}
        onFollow={toggleFollow}
        hasPositions={data.ordered.length > 0}
        fullscreen={fullscreen}
        {...(commercial ? { commercialStatus: commercial.status } : {})}
      />
      {commercial && (
        <CommercialMapPanel
          status={commercial.status}
          contextStatus={commercial.contextStatus ?? 'idle'}
          routes={commercial.routes ?? []}
          selectedAssignmentId={commercial.selectedAssignmentId ?? null}
          onRouteSelect={commercial.onRouteSelect ?? (() => {})}
          visits={commercial.routeVisits ?? []}
          extraVisits={commercial.extraVisits ?? []}
          workdayState={commercial.workdayState ?? 'UNKNOWN'}
          filter={commercialFilter}
          onFilter={setCommercialFilter}
          search={commercialSearch}
          onSearch={setCommercialSearch}
          visibleCount={filteredCommercialSites.length}
          selectionOutsideFilter={commercialFilterResult.pinned}
          {...(commercial.onRefreshCatalog
            ? { onRefreshCatalog: commercial.onRefreshCatalog }
            : {})}
        />
      )}
      {commercial && userKey && (
        <KmzCandidateLayer
          key={userKey}
          map={map.current}
          engine={engine.current}
          view={viewRevision}
        />
      )}
      <div className="gps-map-shell">
        <section
          ref={host}
          className="gps-map-canvas"
          aria-label="Mapa de recorrido GPS. La tabla siguiente permite consultar cada posición con teclado."
        />
      </div>
      {cluster && (
        <aside className="gps-commercial-card" aria-label="Establecimientos agrupados">
          <div className="gps-commercial-card-head">
            <strong>{cluster.sites.length} establecimientos</strong>
            <button type="button" onClick={() => setCluster(null)} aria-label="Cerrar agrupación">
              ×
            </button>
          </div>
          <p>Selecciona una sede o amplía el mapa para separarlas.</p>
          <button
            type="button"
            onClick={() =>
              map.current?.setView(
                [cluster.latitude, cluster.longitude],
                Math.min(18, (map.current?.getZoom() ?? 12) + 2),
              )
            }
          >
            Acercar agrupación
          </button>
          <ul>
            {cluster.sites.slice(0, 30).map((site) => (
              <li key={site.siteId}>
                <button
                  type="button"
                  onClick={() => {
                    onCommercialSelectRef.current?.(site.siteId);
                    setCluster(null);
                  }}
                >
                  {site.clientName}
                  {site.siteName ? ` · ${site.siteName}` : ''}
                </button>
              </li>
            ))}
          </ul>
          {cluster.sites.length > 30 && <p>Amplía para consultar las demás sedes.</p>}
        </aside>
      )}
      {selectedCommercial && !cluster && (
        <CommercialDetailCard
          site={selectedCommercial}
          onClose={commercial?.onClose ?? (() => {})}
          {...(commercial?.detailError ? { detailError: true } : {})}
        />
      )}
      {commercial && commercial.status !== 'ready' && (
        <p className="gps-commercial-notice" role="status">
          {commercial.status === 'loading'
            ? 'Cargando catálogo comercial…'
            : commercial.status === 'forbidden'
              ? 'Sin permiso para consultar clientes y sedes.'
              : commercial.status === 'empty'
                ? 'No hay clientes con sede disponible en el catálogo.'
                : 'No se pudo cargar el catálogo comercial.'}
        </p>
      )}
      <GpsMapLegend
        historical={historical}
        hasGaps={data.temporalGaps.length > 0}
        visibility={visibility}
        commercialAvailable={commercial?.status === 'ready'}
        hasPlannedRoute={Boolean(commercial?.routeVisits && commercial.routeVisits.length > 1)}
      />
      {controlError && (
        <p className="gps-map-overlay" role="alert">
          {controlError}
        </p>
      )}
      {status === 'ready' && !data.ordered.length && (
        <p className="gps-map-overlay" role="status">
          No hay posiciones observadas para este período. Ajusta el intervalo o la sesión.
        </p>
      )}
      {latest && (
        <div className="gps-map-freshness" role="status">
          <span
            className={`gps-map-freshness-dot${freshness ? ` is-${freshness}` : ''}`}
            aria-hidden="true"
          />
          {historical
            ? 'Final del recorrido histórico'
            : freshness === 'recent'
              ? 'Ubicación reciente'
              : freshness === 'stale'
                ? 'Ubicación desactualizada'
                : 'Última ubicación conocida'}
          <span>· captura hace {ageLabel}</span>
        </div>
      )}
      {data.rejectedCount > 0 && (
        <p className="gps-map-overlay" role="alert">
          {data.rejectedCount} posiciones inválidas excluidas del trazo; consulta la tabla de
          evidencia.
        </p>
      )}
      {status === 'loading' && (
        <p className="gps-map-overlay" role="status">
          Cargando mapa…
        </p>
      )}
      {!configuredTiles && status !== 'engine-error' && (
        <p className="gps-map-overlay" role="status">
          Mapa sin calles: falta configurar una fuente de teselas aprobada. El recorrido sigue
          visible.
        </p>
      )}
      {configuredTiles && !online && (
        <p className="gps-map-overlay" role="status">
          Sin conexión. Las teselas pueden no estar disponibles; las posiciones siguen en la tabla.
        </p>
      )}
      {configuredTiles && online && status === 'tiles-error' && (
        <p className="gps-map-overlay" role="alert">
          No se pudieron cargar las calles; el recorrido y la tabla siguen disponibles.
        </p>
      )}
      {status === 'engine-error' && (
        <p className="gps-map-overlay" role="alert">
          No se pudo iniciar el mapa. Consulta las posiciones en la tabla.
        </p>
      )}
    </div>
  );
}
