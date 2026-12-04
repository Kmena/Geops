// Synthetic-only API/PostGIS benchmark. Run after the SPEC-03 commercial integration fixtures.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { mkdir, writeFile } from 'node:fs/promises';
import pg from 'pg';
import { createApp } from '../src/app.ts';
import { AdminAuthService } from '../src/admin-auth/service.ts';
import { ClientCatalogService } from '../src/client-catalog.ts';
import { DeviceSessionService } from '../src/device-identity/session.ts';
import { GpsEventService } from '../src/gps-event-service.ts';
import { GpsPolicyService } from '../src/gps-policy-service.ts';

const url = process.env.DATABASE_URL;
if (
  !url ||
  !/^geops_verify_[0-9]+$/.test(new URL(url).pathname.slice(1)) ||
  process.env.GEOPS_DATA_MODE !== 'synthetic'
)
  throw new Error('Disposable synthetic PostGIS database required');
const pool = new pg.Pool({ connectionString: url, max: 5 });
const owner = (
  await pool.query("SELECT id FROM admin_user WHERE email_normalized='owner@example.invalid'")
).rows[0]?.id;
assert.ok(owner, 'synthetic owner fixture');
const source = (
  await pool.query("SELECT device_id FROM position_event WHERE tenant_id='synthetic' LIMIT 1")
).rows[0]?.device_id;
assert.ok(source, 'persisted GPS fixture');
await pool.query(
  "UPDATE client SET state='INACTIVE' WHERE tenant_id='synthetic' AND state='ACTIVE'",
);
const clientId = randomUUID();
await pool.query(
  `INSERT INTO client(id,tenant_id,code,name,address,created_by,updated_by)
   VALUES($1,'synthetic','R1PERF','R1 performance synthetic','Synthetic only',$2,$2)`,
  [clientId, owner],
);
const origin = 'https://geops.example.invalid';
const auth = new AdminAuthService(pool, {
  sessionKey: Buffer.alloc(32, 11),
  csrfKey: Buffer.alloc(32, 12),
  allowedOrigins: [origin],
});
const policies = new GpsPolicyService(pool);
const app = createApp({
  readinessProbe: async () => true,
  logLevel: 'silent',
  adminAuth: auth,
  clientCatalog: new ClientCatalogService(pool),
  gpsPolicies: policies,
  gpsEvents: new GpsEventService(pool, policies, Buffer.alloc(32, 13)),
  deviceSessions: new DeviceSessionService(pool),
  secureCookie: false,
});
let marker = null;
let counting = false;
let sqlCount = 0;
const originalQuery = pg.Client.prototype.query;
pg.Client.prototype.query = function (...args) {
  if (counting) sqlCount++;
  return originalQuery.apply(this, args);
};
const baseTime = '2028-01-01T00:00:00.000Z';
const w5Benchmark = process.env.GEOPS_W5_BENCH === '1';
const scenarios = [
  [50, 1000],
  [650, 10000],
  [650, 100000],
  [2000, 50000],
  [5000, 100000],
];
const stats = (samples) => {
  const sorted = [...samples].sort((a, b) => a - b);
  const percentile = (p) => {
    const index = (sorted.length - 1) * p;
    const lower = Math.floor(index);
    return sorted[lower] + (sorted[Math.ceil(index)] - sorted[lower]) * (index - lower);
  };
  return { median: Number(percentile(0.5).toFixed(1)), p95: Number(percentile(0.95).toFixed(1)) };
};
try {
  const address = await app.listen({ host: '127.0.0.1', port: 0 });
  const login = await fetch(`${address}/v1/admin/auth/sessions`, {
    method: 'POST',
    headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify({
      email: 'owner@example.invalid',
      password: 'synthetic-password-12345678',
    }),
  });
  assert.equal(login.status, 200, 'synthetic API login');
  const cookie = login.headers.get('set-cookie')?.split(';')[0];
  assert.ok(cookie, 'synthetic session cookie');
  const results = [];
  for (const [siteCount, positionCount] of scenarios) {
    if (marker) await pool.query('DELETE FROM position_event WHERE boot_id=$1', [marker]);
    await pool.query('DELETE FROM client_site WHERE client_id=$1', [clientId]);
    marker = randomUUID();
    await pool.query(
      `INSERT INTO client_site(id,tenant_id,client_id,code,name,address,center,created_by,updated_by)
       SELECT gen_random_uuid(),'synthetic',$1,'P'||g,'Sede sintética '||g,'Synthetic only',
         ST_SetSRID(ST_MakePoint(-90.6+(g%100)*0.0001,14.6+floor(g/100.0)*0.0001),4326)::geography,$2,$2
       FROM generate_series(1,$3::integer) g`,
      [clientId, owner, siteCount],
    );
    await pool.query(
      `INSERT INTO position_event(device_id,event_id,session_id,assignment_version,captured_at,received_at,
         capture_anchor_id,boot_id,anchor_elapsed_realtime_ms,elapsed_realtime_ms,geom,accuracy_m,
         payload_digest,quality_state,tenant_id,mdm_binding_id,installation_id)
       SELECT b.device_id,gen_random_uuid(),b.session_id,b.assignment_version,
         $2::timestamptz + g*interval '0.5 seconds',
         $2::timestamptz + g*interval '0.5 seconds' + interval '1 minute',
         b.capture_anchor_id,$3,b.anchor_elapsed_realtime_ms,b.anchor_elapsed_realtime_ms+g*500,
         b.geom,b.accuracy_m,decode(md5(g::text),'hex'),b.quality_state,b.tenant_id,b.mdm_binding_id,b.installation_id
       FROM (SELECT * FROM position_event WHERE device_id=$1 ORDER BY captured_at LIMIT 1) b
       CROSS JOIN generate_series(1,$4::integer) g`,
      [source, baseTime, marker, positionCount],
    );
    assert.equal(
      Number(
        (await pool.query('SELECT count(*) AS n FROM client_site WHERE client_id=$1', [clientId]))
          .rows[0].n,
      ),
      siteCount,
    );
    assert.equal(
      Number(
        (await pool.query('SELECT count(*) AS n FROM position_event WHERE boot_id=$1', [marker]))
          .rows[0].n,
      ),
      positionCount,
    );
    const catalogSamples = [];
    const positionSamples = [];
    const previewSamples = [];
    const previewSql = [];
    const sqlSamples = [];
    let catalogBytes = 0;
    let catalogRequests = 0;
    let positionBytes = 0;
    let previewBytes = 0,
      previewDisplayed = 0;
    for (let repetition = 0; repetition < 3; repetition++) {
      let cursor = null;
      let rows = 0;
      let requests = 0;
      let bytes = 0;
      sqlCount = 0;
      counting = true;
      const start = performance.now();
      do {
        const endpoint = `${address}/v1/admin/catalog-map/sites?limit=500${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
        const response = await fetch(endpoint, { headers: { origin, cookie } });
        assert.equal(response.status, 200, `catalog HTTP ${response.status}`);
        const body = await response.text();
        bytes += Buffer.byteLength(body);
        requests++;
        const page = JSON.parse(body);
        rows += page.items.length;
        cursor = page.next_cursor;
      } while (cursor);
      const elapsed = performance.now() - start;
      counting = false;
      assert.equal(rows, siteCount, 'catalog HTTP exact site count');
      catalogSamples.push(elapsed);
      sqlSamples.push(sqlCount);
      catalogRequests = requests;
      catalogBytes = bytes;
      sqlCount = 0;
      counting = true;
      const gpsStart = performance.now();
      const gps = await fetch(
        `${address}/v1/admin/devices/${source}/locations?from=${encodeURIComponent(baseTime)}&to=2028-01-02T00%3A00%3A00.000Z&limit=100`,
        {
          headers: {
            origin,
            cookie,
            'x-geops-access-reason': 'Synthetic R1 performance verification',
          },
        },
      );
      const gpsBody = await gps.text();
      positionSamples.push(performance.now() - gpsStart);
      counting = false;
      assert.equal(gps.status, 200, `GPS HTTP ${gps.status}: ${gpsBody.slice(0, 200)}`);
      assert.equal(JSON.parse(gpsBody).items.length, 100, 'GPS first page');
      positionBytes = Buffer.byteLength(gpsBody);
      if (w5Benchmark) {
        sqlCount = 0;
        counting = true;
        const previewStart = performance.now();
        const previewResponse = await fetch(
          `${address}/v1/admin/devices/${source}/locations/preview?from=${encodeURIComponent(baseTime)}&to=2028-01-02T00%3A00%3A00.000Z`,
          {
            headers: {
              origin,
              cookie,
              'x-geops-access-reason': 'Synthetic W5 map performance verification',
            },
          },
        );
        const previewBody = await previewResponse.text();
        previewSamples.push(performance.now() - previewStart);
        counting = false;
        previewSql.push(sqlCount);
        assert.equal(
          previewResponse.status,
          200,
          `preview HTTP ${previewResponse.status}: ${previewBody.slice(0, 200)}`,
        );
        const preview = JSON.parse(previewBody);
        assert.equal(preview.complete, true, 'complete W5 preview');
        assert.equal(preview.total_count, positionCount, 'exact W5 preview count');
        assert.ok(preview.items.length <= 5000, 'bounded W5 visual geometry');
        previewBytes = Buffer.byteLength(previewBody);
        previewDisplayed = preview.items.length;
      }
    }
    results.push({
      sites: siteCount,
      positions_persisted_in_window: positionCount,
      catalog_requests: catalogRequests,
      catalog_response_bytes: catalogBytes,
      catalog_http_ms: stats(catalogSamples),
      catalog_sql_statements: stats(sqlSamples),
      gps_first_page_bytes: positionBytes,
      gps_first_page_http_ms: stats(positionSamples),
      ...(w5Benchmark
        ? {
            gps_preview_complete_http_ms: {
              cold_ms: Number(previewSamples[0].toFixed(1)),
              warm_median_ms: stats(previewSamples.slice(1)).median,
              exploratory_p95_ms: stats(previewSamples).p95,
              samples: previewSamples.length,
            },
            gps_preview_sql_statements: previewSql,
            gps_preview_bytes: previewBytes,
            gps_preview_displayed: previewDisplayed,
          }
        : {}),
      api_rss_mib: Number((process.memoryUsage().rss / 1048576).toFixed(1)),
    });
    console.log(
      `R1 performance ${siteCount} sites / ${positionCount} GPS: ${JSON.stringify(results.at(-1))}`,
    );
  }
  if (w5Benchmark) {
    await mkdir('output/performance', { recursive: true });
    await writeFile(
      'output/performance/spec06-w5-scale.json',
      JSON.stringify(
        {
          source: 'SYNTHETIC_POSTGIS',
          method: '5 scenarios, 3 repetitions each, first cold and 2 warm; p95 exploratory only',
          scenarios: results,
        },
        null,
        2,
      ),
    );
  }
} finally {
  counting = false;
  pg.Client.prototype.query = originalQuery;
  await app.close();
  if (marker) await pool.query('DELETE FROM position_event WHERE boot_id=$1', [marker]);
  await pool.end();
}
