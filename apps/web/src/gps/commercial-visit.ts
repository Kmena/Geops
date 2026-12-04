import type { CompliancePage, ComplianceVisit, CommercialExtraVisit } from '../api/client.js';
import type { Period } from './tracking-model.js';
import { validCommercialCoordinate, type CommercialSite } from './commercial-model.js';

export type CommercialVisualState =
  | 'VERIFIED'
  | 'PENDING'
  | 'MISSED'
  | 'NOT_ASSIGNED'
  | 'OFF_ROUTE_VERIFIED'
  | 'UNVERIFIABLE'
  | 'UNKNOWN';
export type CommercialAssignmentState = 'ASSIGNED' | 'NOT_ASSIGNED' | 'UNKNOWN';

export interface CommercialMapSite extends CommercialSite {
  visualState: CommercialVisualState;
  stateLabel: string;
  assigned: boolean;
  assignmentState: CommercialAssignmentState;
  provisional: boolean;
  visit: ComplianceVisit | null;
  extraVisit?: CommercialExtraVisit | null;
}

export function visitVisualState(
  visit: ComplianceVisit,
): Pick<CommercialMapSite, 'visualState' | 'stateLabel' | 'provisional'> {
  if (visit.status === 'OFF_ROUTE_VERIFIED')
    return {
      visualState: 'OFF_ROUTE_VERIFIED',
      stateLabel: 'Visita completada fuera de ruta',
      provisional: visit.provisional,
    };
  if (visit.status === 'COMPLETED')
    return {
      visualState: 'VERIFIED',
      stateLabel: 'Visita completada',
      provisional: visit.provisional,
    };
  if (visit.status === 'PENDING')
    return {
      visualState: 'PENDING',
      stateLabel: 'Pendiente de evaluación',
      provisional: visit.provisional,
    };
  if (visit.status === 'IN_PROGRESS')
    return {
      visualState: 'PENDING',
      stateLabel: 'Visita en curso',
      provisional: visit.provisional,
    };
  if (visit.status === 'NOT_VISITED' && !visit.provisional && visit.non_compliance_enabled)
    return { visualState: 'MISSED', stateLabel: 'Sin visita acreditada', provisional: false };
  if (visit.status === 'INSUFFICIENT_EVIDENCE')
    return {
      visualState: 'UNVERIFIABLE',
      stateLabel: 'Evidencia insuficiente',
      provisional: visit.provisional,
    };
  if (visit.status === 'UNATTRIBUTABLE')
    return {
      visualState: 'UNVERIFIABLE',
      stateLabel: 'Sin atribución',
      provisional: visit.provisional,
    };
  if (visit.status === 'INCOMPLETE')
    return {
      visualState: 'UNVERIFIABLE',
      stateLabel: 'Permanencia insuficiente',
      provisional: visit.provisional,
    };
  if (visit.status === 'NOT_VISITED')
    return {
      visualState: 'UNVERIFIABLE',
      stateLabel: 'Sin visita acreditada, resultado no definitivo',
      provisional: true,
    };
  return {
    visualState: 'UNKNOWN',
    stateLabel: visit.status === 'CANCELLED' ? 'Visita cancelada' : 'Estado no disponible',
    provisional: visit.provisional,
  };
}

export function matchingDeviceAgent(page: CompliancePage, deviceId: string): string | null {
  const agents = page.agents.filter((agent) => agent.device_ids.includes(deviceId));
  return agents.length === 1 ? (agents[0]?.id ?? null) : null;
}

export function visitsForDeviceAndPeriod(
  visits: ComplianceVisit[],
  deviceId: string,
  period: Period,
): ComplianceVisit[] {
  const from = Date.parse(period.from);
  const to = Date.parse(period.to);
  return visits.filter(
    (visit) =>
      visit.device_id === deviceId &&
      Date.parse(visit.starts_at) < to &&
      Date.parse(visit.ends_at) > from,
  );
}

export function projectCommercialMapSites(
  catalog: CommercialSite[],
  visits: ComplianceVisit[],
  routeSelected: boolean,
  extraVisits: CommercialExtraVisit[] = [],
): CommercialMapSite[] {
  const sites = new Map<string, CommercialMapSite>();
  for (const site of catalog)
    sites.set(site.siteId, {
      ...site,
      visualState: routeSelected ? 'NOT_ASSIGNED' : 'UNKNOWN',
      stateLabel: routeSelected ? 'Fuera de la ruta seleccionada' : 'Estado de ruta no disponible',
      assigned: false,
      assignmentState: routeSelected ? 'NOT_ASSIGNED' : 'UNKNOWN',
      provisional: false,
      visit: null,
      extraVisit: null,
    });
  for (const visit of visits) {
    if (!validCommercialCoordinate(visit.latitude, visit.longitude)) continue;
    const previous = sites.get(visit.site_id);
    const assigned = visit.status !== 'OFF_ROUTE_VERIFIED';
    sites.set(visit.site_id, {
      siteId: visit.site_id,
      clientId: visit.client_id,
      clientCode: visit.client_code,
      clientName: visit.client_name,
      siteCode: previous?.siteCode ?? '',
      siteName: visit.site_name,
      latitude: visit.latitude,
      longitude: visit.longitude,
      zone:
        visit.radius_m > 0
          ? {
              latitude: visit.latitude,
              longitude: visit.longitude,
              radiusM: visit.radius_m,
              revision: visit.geofence_revision,
              source: 'visit',
            }
          : null,
      ...visitVisualState(visit),
      assigned,
      assignmentState: assigned ? 'ASSIGNED' : 'NOT_ASSIGNED',
      visit,
      extraVisit: null,
    });
  }
  for (const extra of extraVisits) {
    if (!validCommercialCoordinate(extra.latitude, extra.longitude)) continue;
    const previous = sites.get(extra.site_id);
    if (previous?.assigned) continue;
    sites.set(extra.site_id, {
      siteId: extra.site_id,
      clientId: extra.client_id,
      clientCode: extra.client_code,
      clientName: extra.client_name,
      siteCode: extra.site_code,
      siteName: extra.site_name,
      latitude: extra.latitude,
      longitude: extra.longitude,
      zone: {
        latitude: extra.latitude,
        longitude: extra.longitude,
        radiusM: extra.radius_m,
        revision: extra.geofence_revision,
        source: 'visit',
      },
      visualState: 'OFF_ROUTE_VERIFIED',
      stateLabel: 'Visita adicional verificada',
      assigned: false,
      assignmentState: 'NOT_ASSIGNED',
      provisional: extra.provisional,
      visit: null,
      extraVisit: extra,
    });
  }
  return [...sites.values()];
}

export type CommercialFilter =
  | 'all'
  | 'assigned'
  | 'visited'
  | 'pending'
  | 'missed'
  | 'unverifiable'
  | 'off-route'
  | 'unassigned'
  | 'unknown';

export function filterCommercialMapSites(
  sites: CommercialMapSite[],
  filter: CommercialFilter,
  search: string,
): CommercialMapSite[] {
  const term = search.trim().toLocaleLowerCase('es');
  return sites.filter((site) => {
    if (
      term &&
      !`${site.clientName} ${site.clientCode} ${site.siteName} ${site.siteCode}`
        .toLocaleLowerCase('es')
        .includes(term)
    )
      return false;
    switch (filter) {
      case 'assigned':
        return site.assigned;
      case 'visited':
        return site.visualState === 'VERIFIED';
      case 'pending':
        return site.visualState === 'PENDING';
      case 'missed':
        return site.visualState === 'MISSED';
      case 'unverifiable':
        return site.visualState === 'UNVERIFIABLE';
      case 'off-route':
        return site.visualState === 'OFF_ROUTE_VERIFIED';
      case 'unassigned':
        return site.visualState === 'NOT_ASSIGNED';
      case 'unknown':
        return site.visualState === 'UNKNOWN';
      default:
        return true;
    }
  });
}

export function commercialIndicators(visits: ComplianceVisit[]) {
  const assigned = visits.filter((visit) => visit.status !== 'OFF_ROUTE_VERIFIED');
  const count = (state: CommercialVisualState) =>
    visits.filter((visit) => visitVisualState(visit).visualState === state).length;
  return {
    assignedClients: new Set(assigned.map((visit) => visit.client_id)).size,
    assignedSites: new Set(assigned.map((visit) => visit.site_id)).size,
    assignedStops: assigned.length,
    verified: count('VERIFIED'),
    pending: count('PENDING'),
    missed: count('MISSED'),
    unverifiable: count('UNVERIFIABLE'),
    offRoute: count('OFF_ROUTE_VERIFIED'),
  };
}
