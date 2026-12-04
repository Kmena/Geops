import type { TrackLayerVisibility } from './GpsTrackLayers.js';

const layers: Array<{ key: keyof TrackLayerVisibility; label: string }> = [
  { key: 'track', label: 'Recorrido GPS' },
  { key: 'points', label: 'Puntos GPS' },
  { key: 'direction', label: 'Dirección' },
  { key: 'endpoints', label: 'Inicio y final' },
  { key: 'latest', label: 'Última posición' },
  { key: 'clients', label: 'Clientes y sedes' },
  { key: 'geozones', label: 'Geozonas autorizadas' },
  { key: 'names', label: 'Nombres de clientes' },
  { key: 'planned', label: 'Ruta planificada' },
];

export function GpsMapControls({
  visibility,
  onToggle,
  onReset,
  onCenterTrack,
  onCenterLatest,
  onFullscreen,
  follow,
  onFollow,
  hasPositions,
  fullscreen,
  commercialStatus,
}: {
  visibility: TrackLayerVisibility;
  onToggle: (key: keyof TrackLayerVisibility) => void;
  onReset: () => void;
  onCenterTrack: () => void;
  onCenterLatest: () => void;
  onFullscreen: () => void;
  follow: boolean;
  onFollow: () => void;
  hasPositions: boolean;
  fullscreen: boolean;
  commercialStatus?: 'loading' | 'ready' | 'empty' | 'forbidden' | 'error';
}) {
  return (
    <div className="gps-map-toolbar">
      <fieldset className="gps-map-actions">
        <legend className="gps-map-visually-hidden">Navegación del mapa</legend>
        <button type="button" onClick={onCenterTrack} disabled={!hasPositions}>
          Centrar recorrido
        </button>
        <button type="button" onClick={onCenterLatest} disabled={!hasPositions}>
          Última posición
        </button>
        <button type="button" onClick={onFollow} disabled={!hasPositions} aria-pressed={follow}>
          {follow ? 'Siguiendo última' : 'Seguir última'}
        </button>
        <button type="button" onClick={onFullscreen}>
          {fullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
        </button>
      </fieldset>
      <details className="gps-map-layers">
        <summary>Capas del mapa</summary>
        <div className="gps-map-layers-panel">
          {layers.map(({ key, label }) => (
            <label key={key}>
              <input
                type="checkbox"
                checked={visibility[key]}
                onChange={() => onToggle(key)}
                disabled={
                  ['clients', 'geozones', 'names', 'planned'].includes(key) &&
                  (!commercialStatus ||
                    commercialStatus === 'forbidden' ||
                    commercialStatus === 'error')
                }
              />
              <span>{label}</span>
            </label>
          ))}
          <button type="button" onClick={onReset}>
            Restaurar capas
          </button>
        </div>
      </details>
    </div>
  );
}

export function GpsMapLegend({
  historical,
  hasGaps,
  visibility,
  commercialAvailable,
  hasPlannedRoute,
}: {
  historical: boolean;
  hasGaps: boolean;
  visibility: TrackLayerVisibility;
  commercialAvailable?: boolean;
  hasPlannedRoute?: boolean;
}) {
  return (
    <fieldset className="gps-map-legend">
      <legend className="gps-map-visually-hidden">Leyenda del mapa</legend>
      {visibility.track && (
        <span>
          <i className="gps-legend-line" /> Recorrido observado
        </span>
      )}
      {visibility.track && hasGaps && (
        <span>
          <i className="gps-legend-gap" /> Intervalo sin captura continua
        </span>
      )}
      {visibility.endpoints && (
        <span>
          <i className="gps-legend-start" /> Inicio
        </span>
      )}
      {commercialAvailable && visibility.clients && (
        <span>
          <i className="gps-legend-client" /> Cliente / sede
        </span>
      )}
      {hasPlannedRoute && visibility.planned && (
        <span>
          <i className="gps-legend-plan" /> Conexión esquemática entre paradas
        </span>
      )}
      {(historical ? visibility.endpoints : visibility.latest) && (
        <span>
          <i className={historical ? 'gps-legend-end' : 'gps-legend-latest'} />
          {historical ? 'Final' : 'Última conocida'}
        </span>
      )}
    </fieldset>
  );
}
