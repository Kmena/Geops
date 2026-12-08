import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canBulkSelect,
  canBulkSelectMapPoint,
  candidateDistance,
  candidateKind,
  confidenceName,
  decisionOptions,
  finding,
  firstFinding,
  groupCandidates,
  mapPointKind,
  mapPointState,
  mapPointVisibleForType,
  signalName,
  suggestedDistinctCodes,
} from './review-guidance.js';
import type { Candidate, MapPoint, ReviewRow } from './api.js';

test('invalid weekly stop explains the parser finding before matcher warnings', () => {
  const row = {
    review_state: 'INVALID',
    parse_errors: ['INVALID_COORDINATE'],
    conflicts: ['MULTIPLE_CUSTOMER_CANDIDATES'],
    warnings: ['UNLINKED_STOP'],
  } as ReviewRow;
  assert.equal(firstFinding(row), 'Las coordenadas no son válidas');
  assert.match(finding('INVALID_COORDINATE').next, /nueva revisión/);
});

test('duplicate evidence identifies the actual matched record type and reason', () => {
  const candidate = { target_type: 'STAGING_RECORD' } as Candidate;
  assert.equal(candidateKind(candidate), 'Otro registro del KMZ');
  assert.equal(confidenceName('POSSIBLE'), 'Posible coincidencia');
  assert.equal(signalName('IN_FILE_CODE'), 'Mismo código en este KMZ');
  assert.equal(signalName('CUSTOMER_CODE'), 'Mismo código de un cliente');
  assert.equal(
    finding('possible_duplicate_customer').title,
    'Ya existe un cliente con el mismo nombre o código',
  );
});

test('comparison separates GEOPS clients from code-only KMZ collisions and offers distinct codes', () => {
  const candidate = (target_type: string, target_code: string | null, signals: string[]) =>
    ({ target_type, target_code, signals }) as Candidate;
  const items = [
    candidate('CUSTOMER', 'C-15', ['CUSTOMER_NAME']),
    candidate('STAGING_RECORD', '16', ['IN_FILE_CODE']),
    candidate('STAGING_RECORD', '16-A', ['IN_FILE_PROXIMITY']),
    candidate('STAGING_RECORD', '17', ['IN_FILE_PROXIMITY']),
  ];
  const grouped = groupCandidates(items);
  assert.equal(grouped.geops.length, 1);
  assert.equal(grouped.codeOnly.length, 1);
  assert.equal(grouped.otherKmz.length, 2);
  assert.deepEqual(suggestedDistinctCodes('16', items), ['16-B', '16-C']);
  assert.deepEqual(
    suggestedDistinctCodes(
      '16',
      items.filter((item) => item.target_code !== '16'),
    ),
    [],
  );
  assert.deepEqual(suggestedDistinctCodes('código inválido', items), []);
  assert.equal(candidateDistance(190_432), '190,4 km');
  assert.equal(candidateDistance(48), '48 m');
});

test('weekly stop can link or reject, while an invalid point cannot be accepted', () => {
  const stop = { record_type: 'WEEKLY_STOP', source_kind: 'WEEKLY_STOP', review_state: 'NEW' };
  assert.deepEqual(
    decisionOptions(stop).map(([action]) => action),
    ['LINK', 'UPDATE', 'EXCLUDE', 'PENDING'],
  );
  assert.deepEqual(
    decisionOptions({ ...stop, review_state: 'INVALID' }).map(([action]) => action),
    ['EXCLUDE', 'PENDING'],
  );
});

test('map labels distinguish a weekly stop from a client candidate and show duplicate state', () => {
  const candidate = {
    record_id: 'candidate',
    source_kind: 'CLIENT_POINT',
    record_type: 'CLIENT_CANDIDATE',
    review_state: 'NEW',
  };
  assert.equal(mapPointKind(candidate), 'Cliente candidato');
  assert.equal(mapPointState(candidate), 'Nuevo');
  assert.equal(mapPointKind({ ...candidate, source_kind: 'WEEKLY_STOP' }), 'Parada semanal');
  assert.equal(
    mapPointState({ ...candidate, review_state: 'POSSIBLE_DUPLICATE' }),
    'Posible duplicado',
  );
});

test('type filter shows matching map points without changing selection eligibility', () => {
  const candidate = {
    record_id: 'candidate',
    source_kind: 'CLIENT_POINT',
    record_type: 'CLIENT_CANDIDATE',
    review_state: 'NEW',
    action: null,
    name: 'Cliente nuevo',
    latitude: 9.9,
    longitude: -84.1,
  } as MapPoint;
  const stop = { ...candidate, source_kind: 'WEEKLY_STOP', record_type: 'WEEKLY_STOP' };
  assert.equal(mapPointVisibleForType(candidate, ''), true);
  assert.equal(mapPointVisibleForType(candidate, 'CLIENT_CANDIDATE'), true);
  assert.equal(mapPointVisibleForType(stop, 'WEEKLY_STOP'), true);
  assert.equal(mapPointVisibleForType(stop, 'CLIENT_CANDIDATE'), false);
  assert.equal(mapPointVisibleForType(candidate, 'READY_POINT', new Set(['candidate'])), true);
  assert.equal(mapPointVisibleForType(candidate, 'READY_POINT', new Set()), false);
  assert.equal(mapPointVisibleForType(candidate, 'ROUTE_CANDIDATE'), false);
});

test('bulk selection offers creation only for undecided new customer points', () => {
  const point = {
    record_type: 'CLIENT_CANDIDATE',
    review_state: 'NEW',
    action: null,
    normalized: { name: 'Cliente nuevo', point: { latitude: 9.9, longitude: -84.1 } },
  } as ReviewRow;
  assert.equal(canBulkSelect(point, 'CREATE'), true);
  assert.equal(canBulkSelect({ ...point, review_state: 'POSSIBLE_DUPLICATE' }, 'CREATE'), false);
  assert.equal(canBulkSelect({ ...point, record_type: 'GEOGRAPHIC_GROUP' }, 'CREATE'), false);
  assert.equal(canBulkSelect({ ...point, action: 'CREATE' }, 'CREATE'), false);
  assert.equal(canBulkSelect({ ...point, review_state: 'CONFLICT' }, 'EXCLUDE'), false);
  const mapPoint = {
    record_id: 'one',
    record_type: 'CLIENT_CANDIDATE',
    source_kind: 'CLIENT_POINT',
    review_state: 'NEW',
    action: null,
    name: 'Cliente nuevo',
    latitude: 9.9,
    longitude: -84.1,
  } as MapPoint;
  assert.equal(canBulkSelectMapPoint(mapPoint, 'CREATE'), true);
  assert.equal(canBulkSelectMapPoint({ ...mapPoint, action: 'CREATE' }, 'CREATE'), false);
  assert.equal(
    canBulkSelectMapPoint({ ...mapPoint, review_state: 'POSSIBLE_DUPLICATE' }, 'CREATE'),
    false,
  );
  assert.equal(canBulkSelectMapPoint({ ...mapPoint, latitude: Number.NaN }, 'CREATE'), false);
  assert.equal(canBulkSelectMapPoint({ ...mapPoint, review_state: 'CONFLICT' }, 'EXCLUDE'), false);
});
