// Synthetic GPS v4 replay across integrated and fallback API images on one disposable DB.
import assert from 'node:assert/strict';
import { createPrivateKey, randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute } from 'node:path';
import pg from 'pg';
import { assertAck, positions, post } from './spec06-w6-r2-capacity.mjs';

const phase = process.env.GEOPS_W7_RELEASE_V4_PHASE;
assert.ok(['candidate', 'recovery', 'reinstalled'].includes(phase));
const origin = process.env.GEOPS_W7_A_R1_API;
const statePath = process.env.GEOPS_W7_A_R1_GPS_STATE;
const url = process.env.DATABASE_URL;
assert.match(origin, /^http:\/\/127\.0\.0\.1:[0-9]+$/);
assert.ok(isAbsolute(statePath) && dirname(dirname(statePath)).toLowerCase() === tmpdir().toLowerCase());
assert.match(new URL(url).pathname, /^\/geops_verify_[0-9]+_restore$/);
assert.equal(process.env.GEOPS_DATA_MODE, 'synthetic');
const state = JSON.parse(await readFile(statePath, 'utf8'));
const row = { ...state.row, privateKey: createPrivateKey(state.row.privateKey) };
const pool = new pg.Pool({ connectionString: url, max: 1 });

function packetFor(events) {
  const batchId = randomUUID();
  const body = JSON.stringify({
    schema_version: 4,
    batch_id: batchId,
    device_id: row.device,
    installation_id: row.installation,
    client_session_id: row.client_session,
    assignment_version: 1,
    entries: events.map((event) => [0, [
      event.event_id, event.captured_at, event.latitude, event.longitude,
      event.accuracy_m, event.boot_id, event.anchor_elapsed_realtime_ms,
      event.elapsed_realtime_ms, event.capture_anchor_id,
    ]]),
  });
  return { body, batchId, ids: events.map((event) => event.event_id) };
}

async function verify() {
  const records = state.v4?.records ?? [];
  const ids = records.flatMap(({ events }) => events.map((event) => event.event_id));
  const positionsInDb = await pool.query(
    `SELECT event_id,captured_at,ST_Y(geom::geometry) AS lat,ST_X(geom::geometry) AS lon
     FROM position_event WHERE device_id=$1 AND event_id=ANY($2::uuid[])`,
    [row.device, ids],
  );
  assert.equal(positionsInDb.rows.length, ids.length);
  const observed = new Map(positionsInDb.rows.map((record) => [record.event_id, record]));
  for (const { events, packet, ack } of records) {
    for (const event of events) {
      const saved = observed.get(event.event_id);
      assert.ok(saved);
      assert.equal(saved.captured_at.toISOString(), event.captured_at);
      assert.equal(Number(saved.lat), event.latitude);
      assert.equal(Number(saved.lon), event.longitude);
    }
    const receipt = await pool.query(
      'SELECT accepted_event_ids,persisted_at FROM gps_mixed_batch_receipt WHERE device_id=$1 AND batch_id=$2',
      [row.device, packet.batchId],
    );
    assert.equal(receipt.rows.length, 1);
    assert.deepEqual([...receipt.rows[0].accepted_event_ids].sort(), [...packet.ids].sort());
    assert.equal(receipt.rows[0].persisted_at.toISOString(), ack.persisted_at);
  }
  const oid = (await pool.query('SELECT oid::text FROM pg_database WHERE datname=current_database()')).rows[0].oid;
  if (state.v4?.oid) assert.equal(oid, state.v4.oid);
  return { positions: ids.length, receipts: records.length, oid };
}

try {
  const before = await verify();
  if (phase !== 'candidate') {
    if (phase === 'recovery') {
      const legacy = state.batches[1];
      assert.ok(legacy?.packet && legacy?.ack);
      assertAck(await post(origin, row, legacy.packet, 3), legacy.packet, legacy.ack);
    }
    const previous = state.v4.records.at(-1);
    const replay = await post(origin, row, previous.packet, 4);
    assertAck(replay, previous.packet, previous.ack);
    assert.deepEqual(await verify(), before);
  }
  if (phase !== 'reinstalled') {
    const first = phase === 'candidate' ? 6000 : 7500;
    const events = positions(row, new Date(state.start), first, 2);
    const packet = packetFor(events);
    const response = await post(origin, row, packet, 4);
    const ack = assertAck(response, packet);
    state.v4 ??= { oid: before.oid, records: [] };
    state.v4.records.push({ events, packet, ack });
    const after = await verify();
    await writeFile(statePath, JSON.stringify(state), { mode: 0o600 });
    console.log(JSON.stringify({ phase, before, after, replay: phase !== 'candidate' }));
  } else {
    console.log(JSON.stringify({ phase, before, after: before, replay: true }));
  }
} finally {
  await pool.end();
}
