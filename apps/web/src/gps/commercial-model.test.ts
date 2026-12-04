import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CatalogClient, CatalogGeofence, CatalogSite } from '../api/client.js';
import {
  activeCatalogZone,
  mergeSelectedClientSites,
  sitesFromClients,
} from './commercial-model.js';
import { clusterCommercialSites } from './commercial-clusters.js';

const client = (id: string, latitude = 14.6): CatalogClient => ({
  id,
  tenant_id: 't',
  code: id,
  name: `Cliente ${id}`,
  address: '',
  state: 'ACTIVE',
  version: 1,
  site_id: `${id}-main`,
  latitude,
  longitude: -90.52,
});
const site = (id: string, latitude = 14.6): CatalogSite => ({
  id,
  client_id: 'a',
  tenant_id: 't',
  code: id,
  name: id,
  address: '',
  state: 'ACTIVE',
  version: 1,
  latitude,
  longitude: -90.52,
});

test('catalog pins include only active clients with valid initial coordinates', () => {
  const inactive = { ...client('b'), state: 'INACTIVE' as const };
  const missing = { ...client('c'), site_id: null };
  assert.deepEqual(
    sitesFromClients([client('a'), inactive, missing, client('d', 200)]).map((item) => item.siteId),
    ['a-main'],
  );
});

test('selected client can add its additional active establishments without duplicates', () => {
  const original = sitesFromClients([client('a')]);
  const result = mergeSelectedClientSites(original, client('a'), [
    site('a-main'),
    site('a-other'),
    { ...site('inactive'), state: 'INACTIVE' },
  ]);
  assert.deepEqual(
    result.map((item) => item.siteId),
    ['a-main', 'a-other'],
  );
  assert.equal(result[0]?.siteName, 'a-main');
});

test('only latest active real geofence is presented', () => {
  const zone = (revision: number, state: 'ACTIVE' | 'INACTIVE'): CatalogGeofence => ({
    tenant_id: 't',
    client_id: 'a',
    site_id: 'a-main',
    revision,
    latitude: 14.6,
    longitude: -90.52,
    radius_m: 120,
    min_dwell_s: 600,
    state,
    reason: '',
    created_at: '',
  });
  assert.equal(activeCatalogZone([zone(1, 'ACTIVE'), zone(2, 'ACTIVE')])?.revision, 2);
  assert.equal(activeCatalogZone([zone(1, 'ACTIVE'), zone(2, 'INACTIVE')]), null);
});

test('clusters change with zoom, preserve selection and expose coincident sites', () => {
  const base = sitesFromClients([client('a'), client('b'), client('c')]);
  const sites = base.map((item, index) => ({ ...item, latitude: index === 2 ? 14.601 : 14.6 }));
  const low = clusterCommercialSites(
    sites,
    (latitude) => ({ x: (latitude - 14.6) * 10000 + 100, y: 100 }),
    12,
    10000,
    10000,
    null,
  );
  assert.equal(low.length, 1);
  assert.equal(low[0]?.sites.length, 3);
  const high = clusterCommercialSites(
    sites,
    (latitude) => ({ x: (latitude - 14.6) * 100000 + 100, y: 100 }),
    17,
    10000,
    10000,
    null,
  );
  assert.deepEqual(
    high.map((item) => item.sites.length),
    [2, 1],
  );
  const selected = clusterCommercialSites(
    sites,
    (latitude) => ({ x: (latitude - 14.6) * 10000 + 100, y: 100 }),
    12,
    10000,
    10000,
    'a-main',
  );
  assert.deepEqual(
    selected.map((item) => item.sites.length),
    [1, 2],
  );
});
