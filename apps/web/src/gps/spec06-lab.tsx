import { createRoot } from 'react-dom/client';
import { useMemo, useState } from 'react';
import { GpsMap } from './GpsMap.js';
import { GpsMap as BeforeGpsMap } from './spec06-before-map.js';
import type { RemotePosition } from './remote.js';
import type { CommercialSite } from './commercial-model.js';
import { projectCommercialMapSites } from './commercial-visit.js';
import type { ComplianceVisit } from '../api/client.js';
import './gps.css';

const query = new URLSearchParams(location.search);
const scenario = query.get('scenario') ?? 'normal';
const requestedCount = Number(query.get('count'));
const count =
  Number.isInteger(requestedCount) &&
  requestedCount >= 0 &&
  requestedCount <= 100_000 &&
  query.has('count')
    ? requestedCount
    : scenario === 'long'
      ? 1000
      : scenario === 'empty'
        ? 0
        : 24;
const ageSeconds = scenario === 'stale' ? 420 : 45;
const end = Date.now() - ageSeconds * 1000;
const positions: RemotePosition[] = Array.from({ length: count }, (_, index) => {
  const captured =
    end - (count - 1 - index) * 55_000 - (scenario === 'gap' && index < 12 ? 660_000 : 0);
  return {
    event_id: `lab-${index}`,
    session_id: 'lab-session',
    captured_at: new Date(captured).toISOString(),
    received_at: new Date(captured + (index % 4 === 0 ? 180_000 : 12_000)).toISOString(),
    latitude: 14.602 + index * 0.0003 + Math.sin(index * 0.65) * 0.0012,
    longitude: -90.52 + index * 0.00042 + Math.cos(index * 0.6) * 0.0012,
    accuracy_m: index === 6 ? 130 : 12,
  };
});
const commercialCount = Math.max(0, Math.min(5000, Number(query.get('clients')) || 50));
const commercialColumns = Math.ceil(Math.sqrt(commercialCount));
const commercialSites: CommercialSite[] = Array.from({ length: commercialCount }, (_, index) => ({
  siteId: `lab-site-${index}`,
  clientId: `lab-client-${index}`,
  clientCode: `C-${String(index + 1).padStart(4, '0')}`,
  clientName: `Cliente ${String(index + 1).padStart(4, '0')}`,
  siteCode: `S-${String(index + 1).padStart(4, '0')}`,
  siteName: `Establecimiento ${index + 1}`,
  latitude: 14.598 + Math.floor(index / commercialColumns) * 0.00075,
  longitude: -90.525 + (index % commercialColumns) * 0.00075,
  zone:
    index % 12 === 0
      ? {
          latitude: 14.598 + Math.floor(index / commercialColumns) * 0.00075,
          longitude: -90.525 + (index % commercialColumns) * 0.00075,
          radiusM: 100,
          revision: 2,
          source: 'catalog',
        }
      : null,
}));
const labStatuses = [
  'COMPLETED',
  'PENDING',
  'IN_PROGRESS',
  'INSUFFICIENT_EVIDENCE',
  'UNATTRIBUTABLE',
  'INCOMPLETE',
  'NOT_VISITED',
  'OFF_ROUTE_VERIFIED',
];
function labVisit(site: CommercialSite, index: number, assignmentId: string): ComplianceVisit {
  const status = labStatuses[index % labStatuses.length] ?? 'PENDING';
  const provisional = !(status === 'NOT_VISITED' && index === 6);
  return {
    assignment_id: assignmentId,
    stop_id: `lab-stop-${index}`,
    agent_id: 'lab-agent',
    agent_code: 'AG-01',
    agent_name: 'Vendedor de laboratorio',
    route_id: assignmentId,
    route_code: assignmentId === 'lab-route-a' ? 'R-A' : 'R-B',
    route_name: assignmentId === 'lab-route-a' ? 'Ruta centro' : 'Ruta norte',
    route_revision: 2,
    local_date: '2026-12-04',
    starts_at: new Date(end - 6 * 3600_000).toISOString(),
    ends_at: new Date(end + 3 * 3600_000).toISOString(),
    time_zone: 'America/Guatemala',
    client_id: site.clientId,
    client_code: site.clientCode,
    client_name: site.clientName,
    site_id: site.siteId,
    site_name: site.siteName,
    geofence_revision: 2,
    latitude: site.latitude,
    longitude: site.longitude,
    radius_m: 100,
    required: true,
    required_s: 600,
    credited_s: status === 'COMPLETED' ? 720 : 180,
    outside_credited_s: null,
    unknown_s: null,
    coverage_percent: null,
    potential_inside_upper_s: null,
    non_compliance_enabled: !provisional,
    status,
    sync_state: 'ACK_RECENT',
    processing_state: 'DONE',
    last_ack_at: null,
    backlog_reported: null,
    provisional,
    evaluation_id: status === 'PENDING' ? null : `lab-eval-${index}`,
    evaluation_no: 1,
    evaluated_at: new Date(end - 60_000).toISOString(),
    completed_at: status === 'COMPLETED' ? new Date(end - 90_000).toISOString() : null,
    first_qualified_at: status === 'PENDING' ? null : new Date(end - 30 * 60_000).toISOString(),
    last_qualified_at: status === 'PENDING' ? null : new Date(end - 15 * 60_000).toISOString(),
    algorithm_id: 'lab-algorithm',
    algorithm_revision: 3,
    algorithm_scope: 'LAB_ONLY',
    source_watermark: null,
    job_requested_at: null,
    job_finished_at: null,
    job_error_code: null,
    device_id: 'lab-device-a',
    snapshot_hash: `lab-hash-${index}`,
  };
}
const labRouteA = commercialSites
  .slice(0, 12)
  .map((site, index) => labVisit(site, index, 'lab-route-a'));
const labRouteB = commercialSites
  .slice(12, 24)
  .map((site, index) => labVisit(site, index + 12, 'lab-route-b'));

function Lab() {
  const [selected, setSelected] = useState<string | null>(null);
  const [selectedCommercial, setSelectedCommercial] = useState<string | null>(null);
  const [selectedRoute, setSelectedRoute] = useState('lab-route-a');
  const [stateRevision, setStateRevision] = useState(0);
  const [data, setData] = useState(positions);
  const [context, setContext] = useState('lab-device-a');
  const final = useMemo(() => data.at(-1), [data]);
  const hasRoute =
    context === 'lab-device-a' && query.get('route') !== 'none' && query.get('catalog') !== 'empty';
  const routeVisits = useMemo(() => {
    if (!hasRoute) return [];
    const base = selectedRoute === 'lab-route-a' ? labRouteA : labRouteB;
    if (stateRevision % 2 === 0) return base;
    return base.map((visit, index) => ({
      ...visit,
      status: index % 2 === 0 ? 'COMPLETED' : 'PENDING',
      provisional: index % 2 !== 0,
      credited_s: index % 2 === 0 ? 720 : 0,
      evaluation_id: index % 2 === 0 ? `lab-refresh-${index}` : null,
    }));
  }, [hasRoute, selectedRoute, stateRevision]);
  const mapSites = useMemo(
    () => projectCommercialMapSites(commercialSites, routeVisits, hasRoute),
    [routeVisits, hasRoute],
  );
  return (
    <main
      style={{ maxWidth: 1180, margin: '24px auto', padding: '0 20px', fontFamily: 'system-ui' }}
    >
      <div
        style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16 }}
      >
        <div>
          <strong style={{ color: '#176b82', letterSpacing: '.08em' }}>
            GEOPS · LABORATORIO SINTÉTICO
          </strong>
          <h1 style={{ margin: '8px 0' }}>Mapa y recorrido</h1>
          <p>Datos ficticios para validación visual. Sin conexión a GPS operativo.</p>
        </div>
        <button
          type="button"
          onClick={() =>
            setData((current) => {
              const last = current.at(-1);
              if (!last) return current;
              return [
                ...current,
                {
                  ...last,
                  event_id: `lab-new-${current.length}`,
                  captured_at: new Date().toISOString(),
                  received_at: new Date().toISOString(),
                  latitude: (current.at(-1)?.latitude ?? 14.602) + 0.0003,
                  longitude: (current.at(-1)?.longitude ?? -90.52) + 0.0004,
                },
              ];
            })
          }
          disabled={!data.length}
        >
          Añadir posición sintética
        </button>
        <button
          type="button"
          onClick={() =>
            setContext((current) => (current === 'lab-device-a' ? 'lab-device-b' : 'lab-device-a'))
          }
        >
          Cambiar contexto sintético
        </button>
        {query.has('commercial') && (
          <button type="button" onClick={() => setStateRevision((current) => current + 1)}>
            Actualizar estados sintéticos
          </button>
        )}
      </div>
      <div className="gps-workspace">
        {query.has('before') ? (
          <BeforeGpsMap
            positions={data}
            selectedId={selected ?? final?.event_id ?? null}
            onSelect={setSelected}
            zone="America/Guatemala"
          />
        ) : (
          <GpsMap
            positions={data}
            selectedId={selected ?? final?.event_id ?? null}
            onSelect={setSelected}
            zone="America/Guatemala"
            userKey="synthetic-lab"
            historical={scenario === 'historical'}
            contextKey={context}
            {...(query.has('commercial')
              ? {
                  commercial: {
                    status:
                      query.get('catalog') === 'empty'
                        ? ('empty' as const)
                        : query.get('catalog') === 'forbidden'
                          ? ('forbidden' as const)
                          : ('ready' as const),
                    sites: query.get('catalog') === 'empty' ? [] : mapSites,
                    selectedId: selectedCommercial,
                    onSelect: setSelectedCommercial,
                    onClose: () => setSelectedCommercial(null),
                    contextStatus: hasRoute ? ('ready' as const) : ('no-route' as const),
                    routes: hasRoute
                      ? [
                          {
                            assignmentId: 'lab-route-a',
                            routeName: 'Ruta centro',
                            routeRevision: 2,
                            localDate: '2026-12-04',
                            startsAt: new Date(end - 6 * 3600_000).toISOString(),
                            endsAt: new Date(end + 3 * 3600_000).toISOString(),
                          },
                          {
                            assignmentId: 'lab-route-b',
                            routeName: 'Ruta norte',
                            routeRevision: 2,
                            localDate: '2026-12-04',
                            startsAt: new Date(end - 6 * 3600_000).toISOString(),
                            endsAt: new Date(end + 3 * 3600_000).toISOString(),
                          },
                        ]
                      : [],
                    selectedAssignmentId: hasRoute ? selectedRoute : null,
                    onRouteSelect: setSelectedRoute,
                    routeVisits,
                  },
                }
              : {})}
          />
        )}
      </div>
      <p>
        {data.length} posiciones · última captura{' '}
        {final ? new Date(final.captured_at).toLocaleString('es-GT') : 'no disponible'} · escenario{' '}
        {scenario}
      </p>
    </main>
  );
}

const root = document.getElementById('root');
if (root) createRoot(root).render(<Lab />);
