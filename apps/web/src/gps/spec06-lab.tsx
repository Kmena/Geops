import { createRoot } from 'react-dom/client';
import { useMemo, useState } from 'react';
import { GpsMap } from './GpsMap.js';
import { GpsMap as BeforeGpsMap } from './spec06-before-map.js';
import type { RemotePosition } from './remote.js';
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

function Lab() {
  const [selected, setSelected] = useState<string | null>(null);
  const [data, setData] = useState(positions);
  const [context, setContext] = useState('lab-device-a');
  const final = useMemo(() => data.at(-1), [data]);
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
