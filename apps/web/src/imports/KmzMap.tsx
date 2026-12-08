import { useEffect, useRef, useState } from 'react';
import type * as Leaflet from 'leaflet';
import { tileAttribution, tileTemplate } from '../gps/map-model.js';
import type { Candidate, MapPoint } from './api.js';
import { closestMapHit } from './map-hit.js';
import { mapPointKind, mapPointState } from './review-guidance.js';
import 'leaflet/dist/leaflet.css';

const tiles = tileTemplate(import.meta.env.VITE_GPS_TILE_URL as string | undefined);
const color = (state: string, kind: string) =>
  state === 'CONFLICT' || state === 'INVALID'
    ? '#b84839'
    : kind === 'WEEKLY_STOP'
      ? '#936320'
      : kind === 'TERRITORY_GROUP'
        ? '#5149a2'
        : '#136f73';
const bucketColor = (bucket: MapPoint[]) => {
  const first = bucket[0];
  if (!first) return '#136f73';
  if (bucket.some((item) => item.review_state === 'CONFLICT' || item.review_state === 'INVALID'))
    return '#b84839';
  if (bucket.some((item) => item.source_kind !== first.source_kind)) return '#5149a2';
  return color(first.review_state, first.source_kind);
};

export function KmzMap({
  points,
  selectedId,
  selectedIds,
  candidates,
  geometry,
  onSelect,
}: {
  points: MapPoint[];
  selectedId: string | null;
  selectedIds: string[];
  candidates: Candidate[];
  geometry: Record<string, unknown> | null;
  onSelect: (id: string) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<Leaflet.Map | null>(null);
  const layer = useRef<Leaflet.LayerGroup | null>(null);
  const detailLayer = useRef<Leaflet.LayerGroup | null>(null);
  const renderer = useRef<Leaflet.Renderer | null>(null);
  const markers = useRef<Array<{ marker: Leaflet.CircleMarker; bucket: MapPoint[] }>>([]);
  const engine = useRef<typeof Leaflet | null>(null);
  const selection = useRef(onSelect);
  selection.current = onSelect;
  const selected = useRef(new Set(selectedIds));
  selected.current = new Set(selectedIds);
  const focused = useRef(selectedId);
  focused.current = selectedId;
  const [generation, setGeneration] = useState(0);
  const [zoom, setZoom] = useState(8);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  useEffect(() => {
    let disposed = false;
    let instance: Leaflet.Map | null = null;
    void import('leaflet')
      .then((L) => {
        if (disposed || !host.current) return;
        engine.current = L;
        instance = L.map(host.current, {
          zoomControl: true,
          doubleClickZoom: false,
          preferCanvas: true,
        }).setView([9.93, -84.08], 8);
        map.current = instance;
        layer.current = L.layerGroup().addTo(instance);
        detailLayer.current = L.layerGroup().addTo(instance);
        renderer.current = L.canvas();
        if (tiles)
          L.tileLayer(tiles, {
            maxZoom: 18,
            attribution: tileAttribution(),
            updateWhenIdle: true,
            keepBuffer: 0,
          }).addTo(instance);
        instance.on('zoomend moveend', () => setZoom(instance?.getZoom() ?? 8));
        setGeneration((n) => n + 1);
        setStatus('ready');
        requestAnimationFrame(() => instance?.invalidateSize());
      })
      .catch(() => {
        if (!disposed) setStatus('error');
      });
    return () => {
      disposed = true;
      instance?.remove();
      map.current = null;
      layer.current = null;
      detailLayer.current = null;
      renderer.current = null;
      engine.current = null;
    };
  }, []);
  useEffect(() => {
    if (generation === 0) return;
    const L = engine.current;
    const instance = map.current;
    const group = layer.current;
    if (!L || !instance || !group) return;
    group.clearLayers();
    markers.current = [];
    const targets: Array<{
      latitude: number;
      longitude: number;
      radius: number;
      select: () => void;
    }> = [];
    const buckets = new Map<string, MapPoint[]>();
    for (const item of points) {
      if (!Number.isFinite(item.latitude) || !Number.isFinite(item.longitude)) continue;
      const pixel = instance.project([item.latitude, item.longitude], zoom);
      const key = `${Math.floor(pixel.x / 44)}:${Math.floor(pixel.y / 44)}`;
      const bucket = buckets.get(key) ?? [];
      bucket.push(item);
      buckets.set(key, bucket);
    }
    for (const bucket of buckets.values()) {
      const first = bucket[0];
      if (!first) continue;
      const latitude = bucket.reduce((n, p) => n + p.latitude, 0) / bucket.length;
      const longitude = bucket.reduce((n, p) => n + p.longitude, 0) / bucket.length;
      const marker = L.circleMarker([latitude, longitude], {
        radius: bucket.length === 1 ? 6 : Math.min(19, 8 + Math.log2(bucket.length) * 2),
        color: bucketColor(bucket),
        weight: 2,
        fillOpacity: 0.78,
        interactive: false,
        renderer: renderer.current ?? undefined,
      }).addTo(group);
      markers.current.push({ marker, bucket });
      const hit = L.circleMarker([latitude, longitude], {
        radius: Math.max(22, marker.getRadius()),
        stroke: false,
        fillOpacity: 0.001,
        bubblingMouseEvents: true,
        renderer: renderer.current ?? undefined,
      }).addTo(group);
      hit.bindTooltip(
        bucket.length === 1
          ? `${first.name ?? 'Punto KMZ'} · ${mapPointKind(first)} · ${mapPointState(first)}`
          : `${bucket.length} puntos KMZ · pulsa para ver tipos y elegir`,
      );
      targets.push({
        latitude,
        longitude,
        radius: Math.max(22, marker.getRadius()),
        select: () => {
          if (bucket.length === 1) {
            selection.current(first.record_id);
          } else {
            const choices = document.createElement('div');
            choices.className = 'kmz-point-choices';
            const title = document.createElement('strong');
            title.textContent = `${bucket.length} puntos en esta zona`;
            choices.append(title);
            const list = document.createElement('div');
            list.className = 'kmz-point-choice-list';
            if (bucket.length > 8) {
              const search = document.createElement('input');
              search.type = 'search';
              search.placeholder = 'Buscar por nombre o ID';
              search.setAttribute('aria-label', 'Buscar punto KMZ por nombre o ID');
              choices.append(search);
              search.addEventListener('input', () => {
                const query = search.value.trim().toLocaleLowerCase();
                for (const button of list.querySelectorAll<HTMLButtonElement>('button')) {
                  button.hidden = !button.textContent?.toLocaleLowerCase().includes(query);
                }
              });
            }
            for (const item of bucket) {
              const button = document.createElement('button');
              button.type = 'button';
              button.dataset.recordId = item.record_id;
              const isSelected = selected.current.has(item.record_id);
              button.textContent = `${item.name ?? 'Punto KMZ sin nombre'} · ${mapPointKind(item)} · ${mapPointState(item)} · ${item.record_id.slice(0, 8)} · ${isSelected ? 'Quitar selección' : 'Seleccionar'}`;
              button.setAttribute('aria-pressed', String(isSelected));
              button.addEventListener('click', (event) => {
                event.stopPropagation();
                instance.closePopup();
                selection.current(item.record_id);
              });
              list.append(button);
            }
            choices.append(list);
            if (zoom < 18) {
              const closer = document.createElement('button');
              closer.type = 'button';
              closer.className = 'kmz-point-zoom';
              closer.textContent = 'Acercar mapa';
              closer.addEventListener('click', (event) => {
                event.stopPropagation();
                instance.closePopup();
                instance.setView([latitude, longitude], Math.min(18, zoom + 2));
              });
              choices.append(closer);
            }
            L.popup().setLatLng([latitude, longitude]).setContent(choices).openOn(instance);
          }
        },
      });
    }
    const onMapClick = (event: Leaflet.LeafletMouseEvent) => {
      const hits = targets.map(({ latitude, longitude, radius }) => {
        const pixel = instance.latLngToContainerPoint([latitude, longitude]);
        return { x: pixel.x, y: pixel.y, radius };
      });
      const index = closestMapHit(event.containerPoint, hits);
      if (index !== null) targets[index]?.select();
    };
    instance.on('click', onMapClick);
    return () => {
      instance.off('click', onMapClick);
    };
  }, [points, zoom, generation]);
  useEffect(() => {
    if (generation === 0) return;
    const L = engine.current;
    const instance = map.current;
    const group = detailLayer.current;
    if (!L || !instance || !group) return;
    group.clearLayers();
    for (const item of candidates)
      if (
        (item.target_type === 'ESTABLISHMENT' || item.target_type === 'PIN') &&
        item.latitude !== null &&
        item.longitude !== null
      ) {
        L.circleMarker([item.latitude, item.longitude], {
          radius: 8,
          color: '#173b72',
          weight: 2,
          fillColor: '#fff',
          fillOpacity: 0.7,
          interactive: false,
        }).addTo(group);
      }
    if (
      geometry &&
      ['Polygon', 'LineString', 'MultiLineString', 'MultiPolygon'].includes(String(geometry.type))
    ) {
      try {
        const shape = L.geoJSON(geometry as unknown as GeoJSON.GeoJsonObject, {
          style: { color: '#7753a1', weight: 3, fillOpacity: 0.1, interactive: false },
        }).addTo(group);
        if (!focused.current || !points.some((item) => item.record_id === focused.current))
          instance.fitBounds(shape.getBounds(), { padding: [35, 35], maxZoom: 14, animate: false });
      } catch {
        /* Invalid staging geometry stays visible in the detail diagnostics. */
      }
    }
  }, [candidates, geometry, points, generation]);
  useEffect(() => {
    const selected = new Set(selectedIds);
    for (const { marker, bucket } of markers.current) {
      const count = bucket.filter((item) => selected.has(item.record_id)).length;
      const base = bucketColor(bucket);
      marker.setStyle({
        color: count ? '#102f4b' : base,
        fillColor: count ? '#fff' : base,
        weight: count ? 4 : 2,
      });
      if (bucket.length === 1) marker.setRadius(count ? 10 : 6);
    }
  }, [selectedIds, points, zoom, generation]);
  useEffect(() => {
    const selected = points.find((item) => item.record_id === selectedId);
    if (selected) map.current?.panTo([selected.latitude, selected.longitude], { animate: false });
  }, [points, selectedId, generation]);
  return (
    <div className="kmz-map-shell">
      <div
        ref={host}
        className="kmz-map"
        role="img"
        aria-label="Mapa de puntos KMZ y candidatos del catálogo"
      />
      {status === 'loading' && <p role="status">Cargando mapa…</p>}
      {status === 'error' && (
        <p role="alert">No se pudo abrir el mapa. La tabla continúa disponible.</p>
      )}
      <div className="kmz-map-key">
        <span>● Cliente candidato</span>
        <span>● Parada semanal</span>
        <span>● Conflicto o inválido</span>
        <span>● Tipos mezclados</span>
        <span>○ Catálogo</span>
      </div>
    </div>
  );
}
