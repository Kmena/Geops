import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CompliancePage, ComplianceVisit, CommercialExtraVisit } from '../api/client.js';
import type { CommercialSite } from './commercial-model.js';
import {
  commercialIndicators,
  filterCommercialMapSites,
  matchingDeviceAgent,
  projectCommercialMapSites,
  visitsForDeviceAndPeriod,
  visitVisualState,
} from './commercial-visit.js';

const site: CommercialSite = {
  siteId: 'site-a',
  clientId: 'client-a',
  clientCode: 'CA',
  clientName: 'Almacén Central',
  siteCode: 'S1',
  siteName: 'Principal',
  latitude: 14.6,
  longitude: -90.5,
  zone: null,
};
const baseVisit = {
  site_id: 'site-a',
  client_id: 'client-a',
  client_code: 'CA',
  client_name: 'Almacén Central',
  site_name: 'Principal',
  latitude: 14.6,
  longitude: -90.5,
  radius_m: 120,
  geofence_revision: 3,
  status: 'COMPLETED',
  provisional: false,
  non_compliance_enabled: true,
  device_id: 'device-a',
  assignment_id: 'assignment-today',
  starts_at: '2026-12-04T14:00:00Z',
  ends_at: '2026-12-04T16:00:00Z',
} as ComplianceVisit;
const visit = (changes: Partial<ComplianceVisit> = {}) => ({ ...baseVisit, ...changes });

test('presentation state never turns provisional absence into definitive noncompliance', () => {
  assert.equal(visitVisualState(visit()).visualState, 'VERIFIED');
  assert.equal(visitVisualState(visit({ status: 'PENDING' })).visualState, 'PENDING');
  assert.equal(visitVisualState(visit({ status: 'IN_PROGRESS' })).visualState, 'PENDING');
  assert.equal(visitVisualState(visit({ status: 'NOT_VISITED' })).visualState, 'MISSED');
  assert.equal(
    visitVisualState(visit({ status: 'NOT_VISITED', provisional: true })).visualState,
    'UNVERIFIABLE',
  );
  assert.equal(
    visitVisualState(visit({ status: 'NOT_VISITED', non_compliance_enabled: false })).visualState,
    'UNVERIFIABLE',
  );
  for (const status of ['INSUFFICIENT_EVIDENCE', 'UNATTRIBUTABLE', 'INCOMPLETE'])
    assert.equal(visitVisualState(visit({ status })).visualState, 'UNVERIFIABLE');
  assert.equal(visitVisualState(visit({ status: 'CANCELLED' })).visualState, 'UNKNOWN');
  assert.equal(
    visitVisualState(visit({ status: 'OFF_ROUTE_VERIFIED' })).visualState,
    'OFF_ROUTE_VERIFIED',
  );
});

test('route context distinguishes unassigned from unknown and uses authorized visit geozone', () => {
  const other = { ...site, siteId: 'site-b', clientId: 'client-b', clientName: 'Bodega Norte' };
  const assigned = projectCommercialMapSites([site, other], [visit()], true);
  assert.equal(assigned.find((item) => item.siteId === 'site-a')?.visualState, 'VERIFIED');
  assert.equal(assigned.find((item) => item.siteId === 'site-a')?.assignmentState, 'ASSIGNED');
  assert.equal(assigned.find((item) => item.siteId === 'site-b')?.visualState, 'NOT_ASSIGNED');
  assert.equal(assigned.find((item) => item.siteId === 'site-b')?.assignmentState, 'NOT_ASSIGNED');
  assert.deepEqual(assigned.find((item) => item.siteId === 'site-a')?.zone, {
    latitude: 14.6,
    longitude: -90.5,
    radiusM: 120,
    revision: 3,
    source: 'visit',
  });
  assert.equal(projectCommercialMapSites([other], [], false)[0]?.visualState, 'UNKNOWN');
  assert.equal(projectCommercialMapSites([other], [], false)[0]?.assignmentState, 'UNKNOWN');
  assert.equal(projectCommercialMapSites([], [], false).length, 0);
});

test('synthetic outside-route result does not inflate assigned client or stop counts', () => {
  const outside = visit({
    site_id: 'site-b',
    client_id: 'client-b',
    client_code: 'CB',
    client_name: 'Bodega',
    status: 'OFF_ROUTE_VERIFIED',
  });
  const map = projectCommercialMapSites([site], [visit(), outside], true);
  const projected = map.find((item) => item.siteId === 'site-b');
  assert.equal(projected?.visualState, 'OFF_ROUTE_VERIFIED');
  assert.equal(projected?.assignmentState, 'NOT_ASSIGNED');
  assert.equal(projected?.assigned, false);
  assert.deepEqual(commercialIndicators([visit(), outside]), {
    assignedClients: 1,
    assignedSites: 1,
    assignedStops: 1,
    verified: 1,
    pending: 0,
    missed: 0,
    unverifiable: 0,
    offRoute: 1,
  });
});

test('backend extra visit paints only its site purple and keeps planned stops separate', () => {
  const extra = {
    site_id: 'site-c',
    client_id: 'client-a',
    client_code: 'CA',
    client_name: 'Almacén Central',
    site_code: 'S3',
    site_name: 'Tercera sede',
    latitude: 14.61,
    longitude: -90.51,
    radius_m: 150,
    geofence_revision: 2,
    provisional: true,
    status: 'COMPLETED',
    credited_s: 600,
    required_s: 600,
  } as CommercialExtraVisit;
  const catalog = [
    site,
    { ...site, siteId: 'site-b', siteCode: 'S2' },
    { ...site, siteId: 'site-c', siteCode: 'S3', siteName: 'Tercera sede' },
  ];
  const map = projectCommercialMapSites(
    catalog,
    [visit(), visit({ site_id: 'site-b', status: 'PENDING' })],
    true,
    [extra],
  );
  assert.deepEqual(
    map.map((item) => item.visualState),
    ['VERIFIED', 'PENDING', 'OFF_ROUTE_VERIFIED'],
  );
  assert.equal(map[2]?.provisional, true);
  assert.equal(map[2]?.extraVisit?.credited_s, 600);
  assert.equal(
    commercialIndicators([visit(), visit({ site_id: 'site-b', status: 'PENDING' })]).assignedStops,
    2,
  );
  assert.equal(
    projectCommercialMapSites(catalog, [], false, [extra])[2]?.visualState,
    'OFF_ROUTE_VERIFIED',
  );
});

test('filters, localized search and indicators use selected route visits', () => {
  const sites = projectCommercialMapSites(
    [
      site,
      {
        ...site,
        siteId: 'site-b',
        clientId: 'client-b',
        clientCode: 'BN',
        clientName: 'Bodega Norte',
      },
    ],
    [visit()],
    true,
  );
  assert.deepEqual(
    filterCommercialMapSites(sites, 'visited', '').map((item) => item.siteId),
    ['site-a'],
  );
  assert.deepEqual(
    filterCommercialMapSites(sites, 'unassigned', '').map((item) => item.siteId),
    ['site-b'],
  );
  assert.deepEqual(
    filterCommercialMapSites(sites, 'all', 'almacén').map((item) => item.siteId),
    ['site-a'],
  );
  assert.deepEqual(
    filterCommercialMapSites(sites, 'all', 'CA').map((item) => item.siteId),
    ['site-a'],
  );
  assert.deepEqual(commercialIndicators([visit()]), {
    assignedClients: 1,
    assignedSites: 1,
    assignedStops: 1,
    verified: 1,
    pending: 0,
    missed: 0,
    unverifiable: 0,
    offRoute: 0,
  });
});

test('device and period filter excludes old route, another device and nonoverlap', () => {
  const period = { from: '2026-12-04T15:00:00Z', to: '2026-12-04T17:00:00Z' };
  const result = visitsForDeviceAndPeriod(
    [
      visit(),
      visit({ device_id: 'device-b' }),
      visit({ starts_at: '2026-12-03T14:00:00Z', ends_at: '2026-12-03T16:00:00Z' }),
      visit({ starts_at: '2026-12-04T17:00:00Z', ends_at: '2026-12-04T19:00:00Z' }),
    ],
    'device-a',
    period,
  );
  assert.equal(result.length, 1);
});

test('ambiguous or absent device to agent relation does not guess an assignment', () => {
  const page = (agents: Array<{ id: string; device_ids: string[] }>) =>
    ({ agents }) as CompliancePage;
  assert.equal(matchingDeviceAgent(page([{ id: 'a', device_ids: ['device-a'] }]), 'device-a'), 'a');
  assert.equal(matchingDeviceAgent(page([{ id: 'a', device_ids: [] }]), 'device-a'), null);
  assert.equal(
    matchingDeviceAgent(
      page([
        { id: 'a', device_ids: ['device-a'] },
        { id: 'b', device_ids: ['device-a'] },
      ]),
      'device-a',
    ),
    null,
  );
});
