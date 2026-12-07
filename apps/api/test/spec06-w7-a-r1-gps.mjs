import assert from 'node:assert/strict';
import { createHash, createPrivateKey } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute } from 'node:path';
import {
  assertAck,
  checkDurableReceipts,
  encode,
  positions,
  post,
  reconcile,
} from './spec06-w6-r2-capacity.mjs';

const stageOrder = ['active', 'candidate', 'bridge', 'reinstalled'];

export async function runRecoveryPhase({ database, phase, start, seed }) {
  const origin = process.env.GEOPS_W7_A_R1_API;
  const file = process.env.GEOPS_W7_A_R1_GPS_STATE;
  assert.match(origin, /^http:\/\/127\.0\.0\.1:[0-9]+$/);
  assert.ok(isAbsolute(file) && dirname(dirname(file)).toLowerCase() === tmpdir().toLowerCase());
  const phaseNumber = stageOrder.indexOf(phase);
  assert.ok(phaseNumber >= 0);
  let state;
  if (phaseNumber === 0) {
    const row = await seed();
    state = {
      start: start.toISOString(),
      row: { ...row, privateKey: row.privateKey.export({ type: 'pkcs8', format: 'pem' }) },
      batches: [],
    };
  } else {
    state = JSON.parse(await readFile(file, 'utf8'));
  }
  assert.equal(state.batches.length, phaseNumber);
  const row = { ...state.row, privateKey: createPrivateKey(state.row.privateKey) };
  const hasCommercialScan = phaseNumber > 0;
  const verifyBatches = async () => {
    const events = state.batches.flatMap((batch) => batch.events);
    const integrity = await reconcile(database, events, events, [row], { hasCommercialScan, onlyOffered: true });
    assert.equal(integrity.persisted, events.length);
    assert.equal(integrity.durableWithoutAck, 0);
    assert.equal(integrity.unpersistedOffered, 0);
    const receipts = await checkDurableReceipts(
      database,
      new Map(state.batches.map(({ packet, ack }) => [packet.batchId, { device: row.device, ack }])),
    );
    return { positions: integrity.persisted, receipts };
  };
  const preserved = await verifyBatches();
  if (phase === 'bridge' || phase === 'reinstalled') {
    // Use a fresh PoP nonce to replay the exact candidate batch after replacing its image.
    const { packet, ack } = state.batches[1];
    assertAck(await post(origin, row, packet, 3), packet, ack);
    assert.deepEqual(await verifyBatches(), preserved);
  }
  const events = positions(row, new Date(state.start), 300 + 1500 * phaseNumber, 5)
    .map((event) => ({ ...event, device: row.device, version: 3 }));
  const packet = encode(row, events.map(({ device, version, ...position }) => position), 3);
  const response = await post(origin, row, packet, 3);
  const ack = assertAck(response, packet);
  state.batches.push({ events, packet, ack });
  const persisted = await verifyBatches();
  await writeFile(file, JSON.stringify(state), { mode: 0o600 });
  const { rows: [db] } = await database.query(`SELECT (SELECT oid::text FROM pg_database WHERE datname=current_database()) AS oid,
    current_setting('fsync') AS fsync,current_setting('synchronous_commit') AS synchronous_commit,
    current_setting('full_page_writes') AS full_page_writes`);
  assert.deepEqual([db.fsync, db.synchronous_commit, db.full_page_writes], ['on', 'on', 'on']);
  const fingerprint = createHash('sha256')
    .update(JSON.stringify(state.batches.map(({ events, ack }) => ({ events, ack }))))
    .digest('hex');
  console.log(JSON.stringify({
    phase,
    preserved,
    persisted,
    db,
    fingerprint,
    ack_ms: response.ack_ms,
    exact_replay: phase === 'bridge' || phase === 'reinstalled',
  }));
}
