// Measured only on a disposable synthetic R2 fixture; no operational DB access.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import pg from 'pg';
import { CommercialExtraVisitService } from '../src/commercial-extra-visits.ts';

const url = process.env.DATABASE_URL;
if (
  !url ||
  !/^geops_verify_[0-9]+$/.test(new URL(url).pathname.slice(1)) ||
  process.env.GEOPS_DATA_MODE !== 'synthetic'
)
  throw new Error('Disposable synthetic PostGIS database required');
const pool = new pg.Pool({ connectionString: url, max: 2 });
const percentile = (samples, p) => {
  const values = [...samples].sort((a, b) => a - b);
  const at = (values.length - 1) * p,
    low = Math.floor(at);
  return Number((values[low] + (values[Math.ceil(at)] - values[low]) * (at - low)).toFixed(2));
};
try {
  const owner = (
    await pool.query("SELECT id FROM admin_user WHERE email_normalized='owner@example.invalid'")
  ).rows[0].id;
  const agent = (await pool.query("SELECT id FROM agent WHERE code='R2EXTRA'")).rows[0].id;
  const plan = (
    await pool.query(
      `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
    WITH latest AS (
      SELECT DISTINCT ON (g.site_id) g.site_id,g.center,g.radius_m,g.state
      FROM client_geofence_revision g WHERE g.tenant_id='synthetic' ORDER BY g.site_id,g.revision DESC
    )
    SELECT g.site_id FROM latest g WHERE g.state='ACTIVE' AND EXISTS (
      SELECT 1 FROM position_event p JOIN agent_device_link l
        ON l.tenant_id=p.tenant_id AND l.agent_id=$1 AND l.device_id=p.device_id
        AND l.state<>'REVOKED' AND p.captured_at>=l.valid_from
        AND p.captured_at<coalesce(l.valid_to,'infinity'::timestamptz)
      WHERE p.tenant_id='synthetic' AND p.captured_at>='2026-12-02T14:00:00Z'
        AND p.captured_at<'2026-12-02T14:30:00Z' AND ST_DWithin(p.geom,g.center,g.radius_m))`,
      [agent],
    )
  ).rows[0]['QUERY PLAN'][0];
  const service = new CommercialExtraVisitService(pool, () => new Date('2026-12-04T12:00:00Z'));
  const sqlTimes = [];
  const sqlDetails = [];
  let sqlCount = 0;
  const original = pg.Client.prototype.query;
  pg.Client.prototype.query = function (...args) {
    const start = performance.now();
    const result = original.apply(this, args);
    if (result && typeof result.then === 'function')
      return result.then((value) => {
        const ms = performance.now() - start;
        sqlCount++;
        sqlTimes.push(ms);
        sqlDetails.push({
          ms: Number(ms.toFixed(2)),
          statement: String(typeof args[0] === 'string' ? args[0] : (args[0]?.text ?? ''))
            .replace(/\s+/g, ' ')
            .slice(0, 180),
        });
        return value;
      });
    return result;
  };
  const samples = [];
  const cpuBefore = process.cpuUsage();
  try {
    for (let run = 0; run < 7; run++) {
      const start = performance.now();
      const result = await service.recompute(owner, {
        agent_id: agent,
        local_date: '2026-12-02',
        reason: 'Synthetic R2 performance',
      });
      assert.equal(result.created, 0, 'warm replay is idempotent');
      samples.push(performance.now() - start);
    }
  } finally {
    pg.Client.prototype.query = original;
  }
  const cpu = process.cpuUsage(cpuBefore);
  const output = {
    source: 'SYNTHETIC_POSTGIS',
    sample_count: samples.length,
    recompute_warm_ms: { median: percentile(samples, 0.5), p95: percentile(samples, 0.95) },
    sql_statements_total: sqlCount,
    sql_statement_ms: {
      median: percentile(sqlTimes, 0.5),
      p95: percentile(sqlTimes, 0.95),
      aggregate: Number(sqlTimes.reduce((a, b) => a + b, 0).toFixed(2)),
    },
    slowest_sql: sqlDetails.sort((a, b) => b.ms - a.ms).slice(0, 10),
    api_cpu_ms: Number(((cpu.user + cpu.system) / 1000).toFixed(2)),
    api_rss_mib: Number((process.memoryUsage().rss / 1048576).toFixed(1)),
    candidate_plan: plan,
  };
  await mkdir('output/performance', { recursive: true });
  await writeFile('output/performance/spec06-r2-sql.json', JSON.stringify(output, null, 2));
  console.log(
    `R2 SQL performance: ${JSON.stringify({
      sample_count: output.sample_count,
      recompute_warm_ms: output.recompute_warm_ms,
      sql_statements_total: output.sql_statements_total,
      sql_statement_ms: output.sql_statement_ms,
      api_cpu_ms: output.api_cpu_ms,
      api_rss_mib: output.api_rss_mib,
    })}`,
  );
} finally {
  await pool.end();
}
