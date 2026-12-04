import type * as Leaflet from 'leaflet';
import { clusterCommercialSites } from './commercial-clusters.js';
import type { CommercialSite } from './commercial-model.js';
import type { ComplianceVisit } from '../api/client.js';
import type { CommercialMapSite, CommercialVisualState } from './commercial-visit.js';

type MarkerEntry = { marker: Leaflet.Marker; signature: string };
export interface CommercialMapLayers {
  pins: Leaflet.LayerGroup;
  zones: Leaflet.LayerGroup;
  plan: Leaflet.LayerGroup;
  markers: Map<string, MarkerEntry>;
  planLine: Leaflet.Polyline | null;
  planSignature: string;
}

export function createCommercialMapLayers(
  L: typeof Leaflet,
  map: Leaflet.Map,
): CommercialMapLayers {
  return {
    pins: L.layerGroup().addTo(map),
    zones: L.layerGroup().addTo(map),
    plan: L.layerGroup().addTo(map),
    markers: new Map(),
    planLine: null,
    planSignature: '',
  };
}

const glyphs: Record<CommercialVisualState, string> = {
  VERIFIED: '✓',
  PENDING: '◷',
  MISSED: '!',
  NOT_ASSIGNED: '◇',
  OFF_ROUTE_VERIFIED: '✓',
  UNVERIFIABLE: '?',
  UNKNOWN: '◆',
};

function pinIcon(
  L: typeof Leaflet,
  count: number,
  selected: boolean,
  showName: string,
  state: CommercialVisualState,
  assigned: boolean,
  provisional: boolean,
): Leaflet.DivIcon {
  const cluster = count > 1;
  const safeName = showName
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
  return L.divIcon({
    className: `gps-commercial-pin is-${state.toLowerCase().replaceAll('_', '-')}${cluster ? ' is-cluster' : ''}${selected ? ' is-selected' : ''}${assigned ? ' is-assigned' : ' is-unassigned'}${provisional ? ' is-provisional' : ''}`,
    html: `<span class="gps-commercial-pin-core" aria-hidden="true">${cluster ? count : glyphs[state]}</span>${safeName ? `<span class="gps-commercial-pin-name">${safeName}</span>` : ''}`,
    iconSize: [cluster ? 36 : 28, cluster ? 36 : 28],
    iconAnchor: [cluster ? 18 : 14, cluster ? 18 : 14],
  });
}

export function syncCommercialMapLayers(
  L: typeof Leaflet,
  map: Leaflet.Map,
  layers: CommercialMapLayers,
  sites: CommercialMapSite[],
  selectedId: string | null,
  visible: { clients: boolean; geozones: boolean; names: boolean; planned: boolean },
  routeVisits: ComplianceVisit[],
  onSelect: (siteId: string) => void,
  onCluster: (sites: CommercialSite[], latitude: number, longitude: number) => void,
): void {
  if (visible.clients && !map.hasLayer(layers.pins)) layers.pins.addTo(map);
  if (!visible.clients && map.hasLayer(layers.pins)) map.removeLayer(layers.pins);
  const size = map.getSize();
  const clusters = visible.clients
    ? clusterCommercialSites(
        sites,
        (latitude, longitude) => map.latLngToContainerPoint([latitude, longitude]),
        map.getZoom(),
        size.x,
        size.y,
        selectedId,
      )
    : [];
  const seen = new Set<string>();
  for (const cluster of clusters) {
    const only = cluster.sites.length === 1 ? cluster.sites[0] : null;
    const key = only ? `site:${only.siteId}` : `cluster:${cluster.key}`;
    const selected = only?.siteId === selectedId;
    const name = only && visible.names ? only.clientName : '';
    const state = (only as CommercialMapSite | null)?.visualState ?? 'UNKNOWN';
    const assigned = (only as CommercialMapSite | null)?.assigned ?? false;
    const provisional = (only as CommercialMapSite | null)?.provisional ?? false;
    const signature = `${cluster.sites.map((site) => `${site.siteId}:${(site as CommercialMapSite).visualState}:${(site as CommercialMapSite).provisional}`).join('|')}|${selected}|${name}|${assigned}`;
    seen.add(key);
    const existing = layers.markers.get(key);
    if (existing) {
      existing.marker.setLatLng([cluster.latitude, cluster.longitude]);
      if (existing.signature !== signature) {
        existing.marker.setIcon(
          pinIcon(L, cluster.sites.length, selected, name, state, assigned, provisional),
        );
        existing.signature = signature;
      }
    } else {
      const marker = L.marker([cluster.latitude, cluster.longitude], {
        icon: pinIcon(L, cluster.sites.length, selected, name, state, assigned, provisional),
        keyboard: true,
        title: only
          ? `${only.clientName}${only.siteName ? ` · ${only.siteName}` : ''}`
          : `${cluster.sites.length} establecimientos. Seleccionar para ampliar o elegir sede`,
        zIndexOffset: selected ? 1000 : assigned ? 300 : 0,
      }).addTo(layers.pins);
      layers.markers.set(key, { marker, signature });
    }
    const marker = layers.markers.get(key)?.marker;
    if (!marker) continue;
    marker.off('click');
    marker.on('click', () =>
      only ? onSelect(only.siteId) : onCluster(cluster.sites, cluster.latitude, cluster.longitude),
    );
  }
  for (const [key, entry] of layers.markers) {
    if (seen.has(key)) continue;
    layers.pins.removeLayer(entry.marker);
    layers.markers.delete(key);
  }

  layers.zones.clearLayers();
  for (const site of sites) {
    if (!site.zone || (!visible.geozones && site.siteId !== selectedId)) continue;
    L.circle([site.zone.latitude, site.zone.longitude], {
      radius: site.zone.radiusM,
      color: '#7350a9',
      weight: 2,
      fillColor: '#7350a9',
      fillOpacity: 0.09,
      dashArray: site.zone.source === 'visit' ? '6 5' : undefined,
      interactive: false,
    }).addTo(layers.zones);
  }

  if (visible.planned && !map.hasLayer(layers.plan)) layers.plan.addTo(map);
  if (!visible.planned && map.hasLayer(layers.plan)) map.removeLayer(layers.plan);
  const ordered = routeVisits.filter(
    (visit) => Number.isFinite(visit.latitude) && Number.isFinite(visit.longitude),
  );
  const signature = ordered
    .map((visit) => `${visit.stop_id}:${visit.latitude}:${visit.longitude}`)
    .join('|');
  if (signature !== layers.planSignature) {
    layers.planSignature = signature;
    if (layers.planLine) layers.plan.removeLayer(layers.planLine);
    layers.planLine =
      ordered.length > 1
        ? L.polyline(
            ordered.map((visit) => [visit.latitude, visit.longitude]),
            {
              color: '#6845a2',
              weight: 4,
              opacity: 0.9,
              dashArray: '9 8',
              lineCap: 'round',
              className: 'gps-planned-route',
              interactive: false,
            },
          ).addTo(layers.plan)
        : null;
  }
}
