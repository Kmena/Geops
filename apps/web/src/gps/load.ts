import { ApiClientError } from '../api/client.js';
import type { GpsRemote, RemoteGpsDevice, RemotePolicy, RemotePosition } from './remote.js';
import type { Period } from './tracking-model.js';

export interface GpsOverview {
  capabilities: string[];
  policies: RemotePolicy[];
  devices: RemoteGpsDevice[];
}

export function gpsReadErrorMessage(error: unknown): string {
  if (!(error instanceof ApiClientError))
    return 'No se pudo completar la consulta. Inténtalo de nuevo.';
  if (error.status === 0) return 'No hay conexión con el servidor. Comprueba la red y reintenta.';
  if (error.status === 401) return 'La sesión expiró. Vuelve a iniciar sesión.';
  if (error.status === 403) return 'No tienes la capacidad necesaria para esta consulta.';
  if (error.status === 409) return 'Los datos cambiaron. Actualiza la vista antes de continuar.';
  if (error.status === 429) return 'Se alcanzó la cuota. Espera antes de reintentar.';
  if (error.status === 422 && error.code === 'invalid_period')
    return 'El período debe ser menor o igual a 24 horas. Revisa «Desde» y «Hasta».';
  if (error.code === 'invalid_response')
    return 'El servidor devolvió una respuesta GPS inválida. Reintenta o informa al administrador.';
  if (error.code === 'position_history_limit')
    return 'Hay más de 5000 posiciones en este período. Acorta el rango para consultar el historial completo.';
  if (error.status === 404) return 'El dispositivo no está disponible en tu tenant.';
  if (error.status >= 500) return 'El servicio GPS no está disponible. Reintenta más tarde.';
  return 'Consulta inválida o servicio no disponible.';
}

export async function loadGpsOverview(
  remote: GpsRemote,
  signal: AbortSignal,
  onCapabilities: (capabilities: string[], tenantIds: string[]) => void,
): Promise<GpsOverview> {
  const { capabilities, tenant_ids } = await remote.capabilities(signal);
  onCapabilities(capabilities, tenant_ids);
  const [policyPage, devicePage] = await Promise.all([
    capabilities.includes('gps.policy.read')
      ? remote.policies(undefined, signal)
      : Promise.resolve({ items: [], next_cursor: null }),
    capabilities.includes('gps.session.read')
      ? remote.devices(signal)
      : Promise.resolve({ items: [] }),
  ]);
  return { capabilities, policies: policyPage.items, devices: devicePage.items };
}

/** Load a complete, at-most-one-day view through the existing audited page API. */
export async function loadGpsPositions(
  remote: GpsRemote,
  deviceId: string,
  reason: string,
  period: Period,
  signal: AbortSignal,
  sessionId?: string,
  onProgress?: (count: number) => void,
): Promise<RemotePosition[]> {
  const items: RemotePosition[] = [];
  const cursors = new Set<string>();
  let cursor: string | undefined;
  for (let pageNumber = 0; pageNumber < 50; pageNumber++) {
    const page = await remote.positions(
      deviceId,
      reason,
      period.from,
      period.to,
      cursor,
      signal,
      sessionId,
      100,
    );
    if (signal.aborted) return items;
    if (
      !Array.isArray(page.items) ||
      page.items.length > 100 ||
      (page.next_cursor !== null &&
        (typeof page.next_cursor !== 'string' || page.next_cursor.length === 0))
    )
      throw new ApiClientError(502, 'invalid_response');
    items.push(...page.items);
    onProgress?.(items.length);
    if (page.next_cursor === null) return items;
    if (page.items.length === 0 || cursors.has(page.next_cursor))
      throw new ApiClientError(502, 'invalid_response');
    cursors.add(page.next_cursor);
    cursor = page.next_cursor;
  }
  throw new ApiClientError(502, 'position_history_limit');
}

export async function loadGpsMapData(
  remote: GpsRemote,
  deviceId: string,
  reason: string,
  period: Period,
  signal: AbortSignal,
  sessionId?: string,
  onProgress?: (count: number) => void,
): Promise<{
  items: RemotePosition[];
  totalCount: number | null;
  atLeastCount: number;
  complete: boolean;
  simplified: boolean;
}> {
  const preview = await remote.trackPreview(
    deviceId,
    reason,
    period.from,
    period.to,
    signal,
    sessionId,
  );
  if (
    !Array.isArray(preview.items) ||
    !Number.isInteger(preview.at_least_count) ||
    preview.at_least_count < 0 ||
    preview.items.length > 5000 ||
    preview.display_count !== preview.items.length ||
    (preview.total_count !== null &&
      (!Number.isInteger(preview.total_count) || preview.total_count < 0)) ||
    (preview.complete && preview.total_count === null) ||
    typeof preview.complete !== 'boolean' ||
    typeof preview.simplified !== 'boolean'
  )
    throw new ApiClientError(502, 'invalid_response');
  if (signal.aborted)
    return { items: [], totalCount: null, atLeastCount: 0, complete: false, simplified: false };
  onProgress?.(preview.at_least_count);
  if (preview.complete && preview.total_count !== null && preview.total_count <= 5000) {
    const items = await loadGpsPositions(
      remote,
      deviceId,
      reason,
      period,
      signal,
      sessionId,
      onProgress,
    );
    return {
      items,
      totalCount: items.length,
      atLeastCount: items.length,
      complete: true,
      simplified: false,
    };
  }
  return {
    items: preview.items,
    totalCount: preview.total_count,
    atLeastCount: preview.at_least_count,
    complete: preview.complete,
    simplified: preview.simplified,
  };
}
