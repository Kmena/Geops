import type { CommercialCatalogStatus } from './useCommercialCatalog.js';
import type { CommercialContextStatus, CommercialRouteChoice } from './useCommercialContext.js';
import {
  commercialIndicators,
  type CommercialFilter,
  type CommercialMapSite,
} from './commercial-visit.js';
import type { ComplianceVisit } from '../api/client.js';

const filters: Array<[CommercialFilter, string]> = [
  ['all', 'Todos los clientes'],
  ['assigned', 'Asignados a la ruta'],
  ['visited', 'Visitados'],
  ['pending', 'Pendientes'],
  ['missed', 'Incumplimientos confirmados'],
  ['unverifiable', 'No verificables'],
  ['off-route', 'Visitados fuera de ruta'],
  ['unassigned', 'Fuera de la ruta'],
  ['unknown', 'Estado desconocido'],
];

export function CommercialMapPanel({
  status,
  contextStatus,
  routes,
  selectedAssignmentId,
  onRouteSelect,
  visits,
  filter,
  onFilter,
  search,
  onSearch,
  visibleCount,
  selectionOutsideFilter,
  onRefreshCatalog,
}: {
  status: CommercialCatalogStatus;
  contextStatus: CommercialContextStatus;
  routes: CommercialRouteChoice[];
  selectedAssignmentId: string | null;
  onRouteSelect: (id: string) => void;
  visits: ComplianceVisit[];
  filter: CommercialFilter;
  onFilter: (filter: CommercialFilter) => void;
  search: string;
  onSearch: (search: string) => void;
  visibleCount: number;
  selectionOutsideFilter: boolean;
  onRefreshCatalog?: () => void;
}) {
  const indicators = selectedAssignmentId ? commercialIndicators(visits) : null;
  return (
    <section className="gps-commercial-panel" aria-label="Contexto y filtros comerciales">
      <div className="gps-commercial-panel-head">
        <div>
          <strong>Contexto comercial</strong>
          <span>Datos autorizados · visitas evaluadas por el servidor</span>
        </div>
        {contextStatus === 'loading' && <span role="status">Consultando asignaciones…</span>}
        {contextStatus === 'forbidden' && (
          <span role="status">Sin permiso para consultar visitas.</span>
        )}
        {contextStatus === 'error' && (
          <span role="alert">No se pudieron consultar las visitas.</span>
        )}
        {contextStatus === 'no-route' && (
          <span role="status">Sin ruta vinculada verificable para este dispositivo y período.</span>
        )}
      </div>
      <div className="gps-commercial-panel-controls">
        <label>
          Ruta de la jornada
          <select
            value={selectedAssignmentId ?? ''}
            onChange={(event) => onRouteSelect(event.target.value)}
            disabled={!routes.length}
          >
            {!routes.length && <option value="">Sin ruta verificable</option>}
            {routes.map((route) => (
              <option key={route.assignmentId} value={route.assignmentId}>
                {route.routeName} v{route.routeRevision} · {route.localDate}
              </option>
            ))}
          </select>
        </label>
        <label>
          Mostrar
          <select
            value={filter}
            onChange={(event) => onFilter(event.target.value as CommercialFilter)}
          >
            {filters.map(([value, text]) => (
              <option key={value} value={value}>
                {text}
              </option>
            ))}
          </select>
        </label>
        <label>
          Buscar cliente o código
          <input
            type="search"
            value={search}
            onChange={(event) => onSearch(event.target.value)}
            placeholder="Nombre o código"
            disabled={status === 'forbidden' && !visits.length}
          />
        </label>
        <span className="gps-commercial-visible" role="status">
          {visibleCount} sedes visibles
          {selectionOutsideFilter ? ' · incluye la selección fuera del filtro' : ''}
        </span>
        {onRefreshCatalog && (
          <button type="button" onClick={onRefreshCatalog} disabled={status === 'loading'}>
            Actualizar sedes
          </button>
        )}
      </div>
      {indicators && (
        <section
          className="gps-commercial-indicators"
          aria-label="Indicadores de visitas de la ruta"
        >
          <span>
            <b>{indicators.assignedClients}</b> clientes · <b>{indicators.assignedSites}</b> sedes ·{' '}
            <b>{indicators.assignedStops}</b> paradas asignadas
          </span>
          <span>
            <b>{indicators.verified}</b> verificadas
          </span>
          <span>
            <b>{indicators.pending}</b> pendientes
          </span>
          <span>
            <b>{indicators.missed}</b> incumplimientos definitivos
          </span>
          <span>
            <b>{indicators.unverifiable}</b> no verificables
          </span>
          <span>
            <b>{indicators.offRoute}</b> fuera de ruta
          </span>
        </section>
      )}
      {selectedAssignmentId && (
        <small>
          Indicadores de las visitas autorizadas de esta asignación que intersectan el intervalo
          GPS. Los resultados provisionales pueden cambiar.
        </small>
      )}
    </section>
  );
}

function date(value: string | null, zone: string): string {
  return value
    ? new Intl.DateTimeFormat('es-GT', {
        timeZone: zone,
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(new Date(value))
    : 'No disponible';
}

export function CommercialDetailCard({
  site,
  onClose,
  detailError,
}: {
  site: CommercialMapSite;
  onClose: () => void;
  detailError?: boolean;
}) {
  const visit = site.visit;
  return (
    <aside className="gps-commercial-card" aria-label="Detalle de establecimiento">
      <div className="gps-commercial-card-head">
        <div>
          <small>ESTABLECIMIENTO</small>
          <strong>{site.clientName}</strong>
        </div>
        <button type="button" onClick={onClose} aria-label="Cerrar detalle">
          ×
        </button>
      </div>
      <p>
        {site.siteName || 'Sede del catálogo'} · {site.clientCode}
        {site.siteCode ? ` / ${site.siteCode}` : ''}
      </p>
      <div
        className={`gps-commercial-state is-${site.visualState.toLowerCase().replaceAll('_', '-')}`}
      >
        {site.stateLabel}
        {site.provisional ? ' · Provisional' : visit ? ' · Definitivo' : ''}
      </div>
      <dl>
        <div>
          <dt>Ruta asignada</dt>
          <dd>{visit?.route_name ?? 'No disponible'}</dd>
        </div>
        <div>
          <dt>Vendedor / agente</dt>
          <dd>{visit?.agent_name ?? 'No disponible'}</dd>
        </div>
        <div>
          <dt>Ventana autorizada</dt>
          <dd>
            {visit
              ? `${date(visit.starts_at, visit.time_zone)} – ${date(visit.ends_at, visit.time_zone)}`
              : 'No disponible'}
          </dd>
        </div>
        <div>
          <dt>Primera observación acreditada</dt>
          <dd>{visit ? date(visit.first_qualified_at, visit.time_zone) : 'No disponible'}</dd>
        </div>
        <div>
          <dt>Última observación acreditada</dt>
          <dd>{visit ? date(visit.last_qualified_at, visit.time_zone) : 'No disponible'}</dd>
        </div>
        <div>
          <dt>Permanencia acumulada</dt>
          <dd>
            {visit?.evaluation_id ? `${Math.round(visit.credited_s / 60)} min` : 'No disponible'}
          </dd>
        </div>
        <div>
          <dt>Permanencia requerida</dt>
          <dd>{visit ? `${Math.round(visit.required_s / 60)} min` : 'No disponible'}</dd>
        </div>
        <div>
          <dt>Estado de evidencia</dt>
          <dd>{visit?.status ?? 'No disponible'}</dd>
        </div>
        <div>
          <dt>Última evaluación</dt>
          <dd>{visit ? date(visit.evaluated_at, visit.time_zone) : 'No disponible'}</dd>
        </div>
        <div>
          <dt>Geozona</dt>
          <dd>
            {site.zone
              ? `${site.zone.radiusM} m · revisión ${site.zone.revision} (${site.zone.source === 'visit' ? 'snapshot de visita' : 'catálogo'})`
              : 'No disponible'}
          </dd>
        </div>
      </dl>
      {detailError && <p role="alert">No se pudo cargar el detalle adicional de la sede.</p>}
    </aside>
  );
}
