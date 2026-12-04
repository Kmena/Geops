import type * as Leaflet from 'leaflet';
import type { RemotePosition } from './remote.js';
import type { TrackProjection } from './track-projection.js';

const BLUE = '#176b82';
const GREY = '#647582';

type PolylineEntry = { layer: Leaflet.Polyline; signature: string };

export interface GpsTrackLayers {
  route: Leaflet.LayerGroup;
  gaps: Leaflet.LayerGroup;
  directions: Leaflet.LayerGroup;
  endpoints: Leaflet.LayerGroup;
  selected: Leaflet.LayerGroup;
  points: Leaflet.LayerGroup;
  routeLines: Map<string, PolylineEntry>;
  gapLines: Map<string, PolylineEntry>;
  pointMarkers: Map<string, Leaflet.CircleMarker>;
}

export interface TrackLayerVisibility {
  track: boolean;
  points: boolean;
  direction: boolean;
  endpoints: boolean;
  latest: boolean;
  clients: boolean;
  geozones: boolean;
  names: boolean;
  planned: boolean;
}
export type GpsLayerVisibility = Pick<TrackLayerVisibility, 'track' | 'points' | 'direction' | 'endpoints' | 'latest'>;

export function createGpsTrackLayers(L: typeof Leaflet, map: Leaflet.Map): GpsTrackLayers {
  const route = L.layerGroup().addTo(map);
  const gaps = L.layerGroup().addTo(map);
  const directions = L.layerGroup().addTo(map);
  const endpoints = L.layerGroup().addTo(map);
  const selected = L.layerGroup().addTo(map);
  const points = L.layerGroup().addTo(map);
  return {
    route,
    gaps,
    directions,
    endpoints,
    selected,
    points,
    routeLines: new Map(),
    gapLines: new Map(),
    pointMarkers: new Map(),
  };
}

function coordinates(items: RemotePosition[]): Leaflet.LatLngExpression[] {
  return items.map((point) => [point.latitude, point.longitude]);
}

function reconcileLines(
  L: typeof Leaflet,
  group: Leaflet.LayerGroup,
  existing: Map<string, PolylineEntry>,
  items: Array<{ key: string; points: RemotePosition[] }>,
  options: Leaflet.PolylineOptions,
): void {
  const seen = new Set<string>();
  for (const { key, points } of items) {
    seen.add(key);
    const signature = points
      .map((point) => `${point.event_id}:${point.latitude}:${point.longitude}`)
      .join('|');
    const old = existing.get(key);
    if (old) {
      if (old.signature !== signature) {
        old.layer.setLatLngs(coordinates(points));
        old.signature = signature;
      }
    } else {
      existing.set(key, {
        layer: L.polyline(coordinates(points), options).addTo(group),
        signature,
      });
    }
  }
  for (const [key, entry] of existing) {
    if (seen.has(key)) continue;
    group.removeLayer(entry.layer);
    existing.delete(key);
  }
}

function directionMarkers(
  L: typeof Leaflet,
  map: Leaflet.Map,
  group: Leaflet.LayerGroup,
  segments: RemotePosition[][],
): void {
  group.clearLayers();
  const spacing = 110;
  let remaining = spacing / 2;
  let markers = 0;
  for (const segment of segments) {
    remaining = spacing / 2;
    for (let index = 1; index < segment.length; index += 1) {
      const start = segment[index - 1];
      const end = segment[index];
      if (!start || !end) continue;
      const a = map.latLngToLayerPoint([start.latitude, start.longitude]);
      const b = map.latLngToLayerPoint([end.latitude, end.longitude]);
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const length = Math.hypot(dx, dy);
      if (length < 1) continue;
      while (remaining <= length && markers < 400) {
        const fraction = remaining / length;
        const latLng = map.layerPointToLatLng([a.x + dx * fraction, a.y + dy * fraction]);
        const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
        L.marker(latLng, {
          interactive: false,
          keyboard: false,
          icon: L.divIcon({
            className: 'gps-track-arrow',
            html: `<svg aria-hidden="true" viewBox="0 0 22 22" style="transform:rotate(${angle}deg)"><path d="M3 11h14m-6-6 6 6-6 6"/></svg>`,
            iconSize: [22, 22],
            iconAnchor: [11, 11],
          }),
        }).addTo(group);
        markers += 1;
        remaining += spacing;
      }
      remaining -= length;
      if (markers >= 400) return;
    }
  }
}

function endpoint(
  L: typeof Leaflet,
  group: Leaflet.LayerGroup,
  point: RemotePosition,
  kind: 'start' | 'end' | 'latest',
  label: string,
): void {
  const marker = L.circleMarker([point.latitude, point.longitude], {
    radius: kind === 'latest' ? 9 : 7,
    color: '#fff',
    weight: 3,
    fillColor: kind === 'start' ? '#17745c' : kind === 'latest' ? '#b5412c' : '#694d91',
    fillOpacity: 1,
    className: `gps-endpoint gps-endpoint-${kind}`,
  }).addTo(group);
  marker.bindTooltip(label, { direction: 'top' });
}

export function syncGpsTrackLayers(
  L: typeof Leaflet,
  map: Leaflet.Map,
  layers: GpsTrackLayers,
  projection: TrackProjection,
  visibility: GpsLayerVisibility,
  historical: boolean,
  zone: string,
  selectedId: string | null,
  onSelect: (id: string) => void,
): void {
  const show = (group: Leaflet.LayerGroup, enabled: boolean) => {
    if (enabled && !map.hasLayer(group)) group.addTo(map);
    if (!enabled && map.hasLayer(group)) map.removeLayer(group);
  };
  show(layers.route, visibility.track);
  show(layers.gaps, visibility.track);
  show(layers.directions, visibility.track && visibility.direction);
  show(layers.endpoints, visibility.endpoints || visibility.latest);
  show(layers.points, visibility.points);

  reconcileLines(
    L,
    layers.route,
    layers.routeLines,
    projection.segments.flatMap((part) => {
      const first = part[0];
      return first && part.length > 1 ? [{ key: first.event_id, points: part }] : [];
    }),
    {
      color: BLUE,
      weight: 5,
      opacity: 1,
      lineCap: 'round',
      lineJoin: 'round',
      className: 'gps-confirmed-track',
    },
  );
  reconcileLines(
    L,
    layers.gaps,
    layers.gapLines,
    projection.temporalGaps.map(([a, b]) => ({
      key: `${a.event_id}:${b.event_id}`,
      points: [a, b],
    })),
    {
      color: GREY,
      weight: 4,
      opacity: 0.9,
      dashArray: '5 8',
      lineCap: 'round',
      className: 'gps-uncertain-track',
    },
  );

  if (visibility.track && visibility.direction)
    directionMarkers(L, map, layers.directions, projection.segments);
  else layers.directions.clearLayers();

  layers.endpoints.clearLayers();
  const date = new Intl.DateTimeFormat('es-GT', {
    timeZone: zone,
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  if (visibility.endpoints && projection.start)
    endpoint(
      L,
      layers.endpoints,
      projection.start,
      'start',
      `Inicio · ${date.format(new Date(projection.start.captured_at))}`,
    );
  if (
    historical &&
    visibility.endpoints &&
    projection.end &&
    projection.end.event_id !== projection.start?.event_id
  )
    endpoint(
      L,
      layers.endpoints,
      projection.end,
      'end',
      `Final · ${date.format(new Date(projection.end.captured_at))}`,
    );
  if (!historical && visibility.latest && projection.end)
    endpoint(
      L,
      layers.endpoints,
      projection.end,
      'latest',
      `Última captura · ${date.format(new Date(projection.end.captured_at))}`,
    );

  layers.selected.clearLayers();
  const chosen = projection.ordered.find((point) => point.event_id === selectedId);
  if (chosen && chosen.event_id !== projection.end?.event_id)
    L.circleMarker([chosen.latitude, chosen.longitude], {
      radius: 10,
      color: '#176b82',
      weight: 3,
      fillColor: '#fff',
      fillOpacity: 0.45,
      className: 'gps-selected-location',
    })
      .bindTooltip(`Posición seleccionada · ${date.format(new Date(chosen.captured_at))}`)
      .addTo(layers.selected);

  if (!visibility.points) {
    layers.points.clearLayers();
    layers.pointMarkers.clear();
    return;
  }
  const seen = new Set<string>();
  for (const point of projection.ordered) {
    seen.add(point.event_id);
    if (layers.pointMarkers.has(point.event_id)) continue;
    const marker = L.circleMarker([point.latitude, point.longitude], {
      radius: 5,
      color: '#fff',
      weight: 2,
      fillColor: point.accuracy_m >= 100 ? '#9a6700' : BLUE,
      fillOpacity: 1,
    }).addTo(layers.points);
    const popup = document.createElement('div');
    popup.className = 'gps-map-popup';
    const heading = document.createElement('strong');
    heading.textContent = 'Posición GPS';
    popup.append(heading);
    for (const line of [
      `Coordenadas: ${point.latitude.toFixed(6)}, ${point.longitude.toFixed(6)}`,
      `Captura: ${date.format(new Date(point.captured_at))}`,
      `Recepción: ${date.format(new Date(point.received_at))}`,
      `Precisión: ±${point.accuracy_m} m`,
      'Velocidad: no disponible',
      'Diagnóstico por punto: no disponible',
    ]) {
      const row = document.createElement('span');
      row.textContent = line;
      popup.append(row);
    }
    marker.bindPopup(popup);
    marker.on('click', () => onSelect(point.event_id));
    marker.on('keypress', (event: Leaflet.LeafletKeyboardEvent) => {
      if (event.originalEvent.key === 'Enter' || event.originalEvent.key === ' ')
        onSelect(point.event_id);
    });
    layers.pointMarkers.set(point.event_id, marker);
  }
  for (const [id, marker] of layers.pointMarkers) {
    if (seen.has(id)) continue;
    layers.points.removeLayer(marker);
    layers.pointMarkers.delete(id);
  }
}
