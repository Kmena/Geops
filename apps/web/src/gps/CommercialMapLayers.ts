import type * as Leaflet from 'leaflet';
import { clusterCommercialSites } from './commercial-clusters.js';
import type { CommercialSite } from './commercial-model.js';

type MarkerEntry = { marker: Leaflet.Marker; signature: string };
export interface CommercialMapLayers {
  pins: Leaflet.LayerGroup;
  zones: Leaflet.LayerGroup;
  markers: Map<string, MarkerEntry>;
}

export function createCommercialMapLayers(
  L: typeof Leaflet,
  map: Leaflet.Map,
): CommercialMapLayers {
  return {
    pins: L.layerGroup().addTo(map),
    zones: L.layerGroup().addTo(map),
    markers: new Map(),
  };
}

function pinIcon(
  L: typeof Leaflet,
  count: number,
  selected: boolean,
  showName: string,
): Leaflet.DivIcon {
  const cluster = count > 1;
  const safeName = showName
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
  return L.divIcon({
    className: `gps-commercial-pin${cluster ? ' is-cluster' : ''}${selected ? ' is-selected' : ''}`,
    html: `<span class="gps-commercial-pin-core" aria-hidden="true">${cluster ? count : '◆'}</span>${safeName ? `<span class="gps-commercial-pin-name">${safeName}</span>` : ''}`,
    iconSize: [cluster ? 36 : 28, cluster ? 36 : 28],
    iconAnchor: [cluster ? 18 : 14, cluster ? 18 : 14],
  });
}

export function syncCommercialMapLayers(
  L: typeof Leaflet,
  map: Leaflet.Map,
  layers: CommercialMapLayers,
  sites: CommercialSite[],
  selectedId: string | null,
  visible: { clients: boolean; geozones: boolean; names: boolean },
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
    const signature = `${cluster.sites.map((site) => site.siteId).join('|')}|${selected}|${name}`;
    seen.add(key);
    const existing = layers.markers.get(key);
    if (existing) {
      existing.marker.setLatLng([cluster.latitude, cluster.longitude]);
      if (existing.signature !== signature) {
        existing.marker.setIcon(pinIcon(L, cluster.sites.length, selected, name));
        existing.signature = signature;
      }
    } else {
      const marker = L.marker([cluster.latitude, cluster.longitude], {
        icon: pinIcon(L, cluster.sites.length, selected, name),
        keyboard: true,
        title: only
          ? `${only.clientName}${only.siteName ? ` · ${only.siteName}` : ''}`
          : `${cluster.sites.length} establecimientos. Seleccionar para ampliar o elegir sede`,
        zIndexOffset: selected ? 1000 : 0,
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
}
