import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiClientError } from '../api/client.js';
import { useAuth } from '../auth.js';
import { GpsDeviceWorkspace } from './GpsDeviceWorkspace.js';
import { GpsPolicyEditor } from './GpsPolicyEditor.js';
import { gpsReadErrorMessage, loadGpsOverview } from './load.js';
import {
  GpsRemote,
  type RemoteGpsDevice,
  type RemoteGpsSession,
  type RemotePolicy,
} from './remote.js';
import { deviceNames } from './tracking-model.js';

type Section = 'policies' | 'devices' | 'sessions' | 'executive';
const remote = new GpsRemote();
const format = (value: string | undefined | null): string =>
  value
    ? new Intl.DateTimeFormat('es-CR', {
        timeZone: 'America/Costa_Rica',
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(new Date(value))
    : 'No disponible';

export function GpsLiveWorkspace({ section }: { section: Section }) {
  if (section === 'devices') return <GpsDeviceWorkspace />;
  return <GpsOtherWorkspace section={section} />;
}

function GpsOtherWorkspace({ section }: { section: Exclude<Section, 'devices'> }) {
  const { profile } = useAuth();
  const [revision, setRevision] = useState(0);
  const [capabilities, setCapabilities] = useState<string[] | null>(null);
  const [tenantIds, setTenantIds] = useState<string[]>([]);
  const [policies, setPolicies] = useState<RemotePolicy[]>([]);
  const [devices, setDevices] = useState<RemoteGpsDevice[]>([]);
  const [selected, setSelected] = useState('');
  const [sessions, setSessions] = useState<RemoteGpsSession[]>([]);
  const [sessionCursor, setSessionCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionLoading, setSessionLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [sessionError, setSessionError] = useState<unknown>(null);
  const names = useMemo(() => deviceNames(devices), [devices]);
  const refresh = () => setRevision((old) => old + 1);

  useEffect(() => {
    void revision;
    if (!profile) {
      setError(new ApiClientError(401, 'unauthorized'));
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    void loadGpsOverview(remote, controller.signal, (rights, tenants) => {
      if (!controller.signal.aborted) {
        setCapabilities(rights);
        setTenantIds(tenants);
      }
    })
      .then((overview) => {
        if (controller.signal.aborted) return;
        setPolicies(overview.policies);
        setDevices(overview.devices);
        setSelected((current) =>
          overview.devices.some((item) => item.device_id === current)
            ? current
            : (overview.devices[0]?.device_id ?? ''),
        );
      })
      .catch((failure: unknown) => {
        if (!controller.signal.aborted) setError(failure);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [profile, revision]);

  useEffect(() => {
    setSessions([]);
    setSessionCursor(null);
    setSessionError(null);
    if (section !== 'sessions' || !selected || !capabilities?.includes('gps.session.read')) return;
    const controller = new AbortController();
    setSessionLoading(true);
    void remote
      .sessions(selected, undefined, controller.signal)
      .then((page) => {
        if (!controller.signal.aborted) {
          setSessions(page.items);
          setSessionCursor(page.next_cursor);
        }
      })
      .catch((failure: unknown) => {
        if (!controller.signal.aborted) setSessionError(failure);
      })
      .finally(() => {
        if (!controller.signal.aborted) setSessionLoading(false);
      });
    return () => controller.abort();
  }, [section, selected, capabilities]);

  async function moreSessions() {
    if (!sessionCursor || sessionLoading) return;
    setSessionLoading(true);
    setSessionError(null);
    try {
      const page = await remote.sessions(selected, sessionCursor);
      setSessions((current) => [...current, ...page.items]);
      setSessionCursor(page.next_cursor);
    } catch (failure) {
      setSessionError(failure);
    } finally {
      setSessionLoading(false);
    }
  }

  return (
    <section className="gps-live gps-live-overview" aria-label="Datos GPS del servidor">
      <div className="gps-live-actions">
        <button type="button" onClick={refresh} disabled={loading}>
          Actualizar datos
        </button>
      </div>
      {loading && (
        <p role="status" className="gps-live-state">
          Cargando datos autorizados…
        </p>
      )}
      {error !== null && (
        <p role="alert" className="gps-live-state gps-live-state--error">
          {gpsReadErrorMessage(error)}
        </p>
      )}
      {!loading && error === null && capabilities?.length === 0 && (
        <p className="gps-live-state">Esta cuenta no tiene capacidades GPS concedidas.</p>
      )}
      {!loading && error === null && section === 'policies' && (
        <>
          <section className="gps-live-panel" aria-labelledby="live-policies-title">
            <div className="gps-live-panel-head">
              <h2 id="live-policies-title">Políticas disponibles</h2>
              {capabilities?.includes('gps.policy.read') && <span>{policies.length} visibles</span>}
            </div>
            {!capabilities?.includes('gps.policy.read') ? (
              <p>Sin permiso de lectura de políticas.</p>
            ) : policies.length === 0 ? (
              <p>No hay políticas visibles. Usa «Crear o editar una política» si tienes permiso.</p>
            ) : (
              <ul className="gps-live-policy-list">
                {policies.map((item) => (
                  <li key={item.id}>
                    <strong>{item.policy.name}</strong>
                    <span>{item.state}</span>
                    <small>Revisión {item.revision}</small>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {capabilities?.some((capability) =>
            ['gps.policy.write', 'gps.policy.assign', 'gps.policy.activate'].includes(capability),
          ) && (
            <details className="gps-live-editor">
              <summary>Crear o editar una política</summary>
              <GpsPolicyEditor
                policies={policies}
                devices={devices}
                capabilities={capabilities ?? []}
                refresh={refresh}
              />
            </details>
          )}
        </>
      )}
      {!loading && error === null && section === 'executive' && (
        <section className="gps-live-panel" aria-labelledby="live-executive-title">
          <h2 id="live-executive-title">Preparación técnica</h2>
          <dl className="gps-live-summary">
            <div>
              <dt>Políticas visibles</dt>
              <dd>{policies.length}</dd>
            </div>
            <div>
              <dt>Dispositivos autorizados</dt>
              <dd>{devices.length}</dd>
            </div>
          </dl>
          <p>Estas cifras describen configuración técnica; no son métricas de productividad.</p>
          {devices.length > 0 && (
            <details className="gps-live-disclosure">
              <summary>Ver dispositivos autorizados</summary>
              <ul>
                {devices.map((item) => (
                  <li key={item.device_id}>{names.get(item.device_id)}</li>
                ))}
              </ul>
            </details>
          )}
        </section>
      )}
      {!loading && error === null && section === 'sessions' && (
        <section className="gps-live-panel" aria-labelledby="live-sessions-title">
          <h2 id="live-sessions-title">Sesiones del dispositivo</h2>
          {devices.length === 0 ? (
            <p>
              No hay dispositivos GPS activos visibles. Consulta los suspendidos y retirados en{' '}
              <Link to="/inventory">Inventario</Link> según tus permisos.
            </p>
          ) : (
            <>
              <label>
                Dispositivo
                <select value={selected} onChange={(event) => setSelected(event.target.value)}>
                  {devices.map((item) => (
                    <option key={item.device_id} value={item.device_id}>
                      {names.get(item.device_id)}
                    </option>
                  ))}
                </select>
              </label>
              {sessionLoading && <p role="status">Cargando sesiones…</p>}
              {sessionError !== null && <p role="alert">{gpsReadErrorMessage(sessionError)}</p>}
              {!sessionLoading && sessions.length === 0 && sessionError === null && (
                <p>No hay sesiones programadas o efectivas.</p>
              )}
              <ul
                className="gps-live-session-list"
                aria-label={`Sesiones de ${names.get(selected)}`}
              >
                {sessions.map((item) => (
                  <li key={`${item.scheduled_session_id}:${item.session_id ?? ''}`}>
                    <div className="gps-live-session-head">
                      <strong>{item.state}</strong>
                      <span>{item.evidence_state}</span>
                    </div>
                    <dl>
                      <div>
                        <dt>Ventana programada</dt>
                        <dd>
                          {format(item.scheduled_start_at)} – {format(item.scheduled_end_at)}
                        </dd>
                      </div>
                      <div>
                        <dt>Inicio efectivo</dt>
                        <dd>{format(item.started_at)}</dd>
                      </div>
                      <div>
                        <dt>Fin efectivo</dt>
                        <dd>{format(item.stopped_at)}</dd>
                      </div>
                      <div>
                        <dt>Interrupciones</dt>
                        <dd>{item.interruption_count}</dd>
                      </div>
                    </dl>
                  </li>
                ))}
              </ul>
              {sessionCursor && (
                <button type="button" disabled={sessionLoading} onClick={() => void moreSessions()}>
                  Más sesiones
                </button>
              )}
            </>
          )}
        </section>
      )}
      <details className="gps-device-technical gps-live-permissions">
        <summary>Permisos y empresas de esta cuenta</summary>
        <p>{capabilities?.join(' · ') || 'Sin capacidades GPS'}</p>
        <p>{tenantIds.join(', ') || 'Sin empresas concedidas'}</p>
      </details>
    </section>
  );
}
