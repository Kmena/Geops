import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadCommercialCatalog } from './commercial-catalog.js';

const row = (siteId: string, latitude: number) => ({
  site_id: siteId,
  client_id: 'client-a',
  client_code: 'CA',
  client_name: 'Cliente A',
  site_code: siteId,
  site_name: `Sede ${siteId}`,
  latitude,
  longitude: -90.52,
  zone: null,
});

test('authorized map catalog reads pages by site with no client or per-site requests', async () => {
  const previous = globalThis.fetch;
  const urls: string[] = [];
  globalThis.fetch = async (input) => {
    const url = String(input);
    urls.push(url);
    if (url === '/v1/admin/client-capabilities')
      return Response.json({ capabilities: ['visit.catalog.read'], limits: {} });
    if (url === '/v1/admin/catalog-map/sites?limit=500')
      return Response.json({ items: [row('a', 14.6), row('b', 14.61)], next_cursor: 'more' });
    if (url === '/v1/admin/catalog-map/sites?limit=500&cursor=more')
      return Response.json({ items: [row('c', 14.62), row('bad', 200)], next_cursor: null });
    throw new Error(`Unexpected request: ${url}`);
  };
  try {
    const catalog = await loadCommercialCatalog();
    assert.equal(catalog.access, true);
    assert.deepEqual(
      catalog.sites.map((site) => site.siteId),
      ['a', 'b', 'c'],
    );
    assert.equal(urls.length, 3);
  } finally {
    globalThis.fetch = previous;
  }
});

test('catalog permission denial stops before reading site pages', async () => {
  const previous = globalThis.fetch;
  const urls: string[] = [];
  globalThis.fetch = async (input) => {
    urls.push(String(input));
    return Response.json({ capabilities: [], limits: {} });
  };
  try {
    const catalog = await loadCommercialCatalog();
    assert.deepEqual(catalog, { access: false, sites: [] });
    assert.deepEqual(urls, ['/v1/admin/client-capabilities']);
  } finally {
    globalThis.fetch = previous;
  }
});
