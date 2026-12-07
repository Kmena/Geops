import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import {
  DiagnosticValidationError,
  diagnosticDigest,
  parseDiagnostic,
} from '../src/device-diagnostics-contract.js';
import { evaluateDiagnostic } from '../src/device-diagnostics-rules.js';

const now = new Date('2026-11-27T12:00:00.000Z');
const fixture = () => ({
  schema_version: 1,
  installation_id: randomUUID(),
  boot_id: randomUUID(),
  sequence: 1,
  observed_at: now.toISOString(),
  app_version: '1.0.2-spec05-wave2',
  manufacturer: 'Motorola',
  model: 'moto g06',
  android_release: '15',
  android_api: 35,
  permissions: {
    fine: 'GRANTED',
    coarse: 'GRANTED',
    background: 'GRANTED',
    notifications: 'GRANTED',
  },
  execution: {
    location_enabled: true,
    gps_provider_enabled: true,
    battery_exempt: true,
    power_save: false,
    background_restricted: false,
    data_saver: 'DISABLED',
    internet: 'VALIDATED',
  },
  gps: {
    service: 'RUNNING_OBSERVED',
    last_callback_at: now.toISOString(),
    last_capture_at: now.toISOString(),
    last_ack_at: now.toISOString(),
    pending_positions: 0,
    upload_auth_blocked: false,
    capture_interval_s: 60,
    sync_interval_s: 60,
    policy_revision: 2,
    tracking_mode: 'CONTINUOUS',
  },
  errors: [],
});
const parse = (value: unknown) => parseDiagnostic(value, Buffer.byteLength(JSON.stringify(value)));

test('strict contract preserves typed Android evidence and stable digest', () => {
  const sample = parse(fixture());
  assert.equal(sample.permissions.background, 'GRANTED');
  assert.equal(diagnosticDigest(sample), diagnosticDigest(parse(sample)));
  assert.deepEqual(evaluateDiagnostic(sample, now, now), []);
});

test('Alive is a typed diagnostic snapshot and never a position', () => {
  const legacy = parse(fixture());
  assert.equal(legacy.signal_kind, undefined);
  const original = fixture();
  const alive = parse({
    ...original,
    signal_kind: 'ALIVE',
    gps: {
      ...original.gps,
      last_valid_observation_at: now.toISOString(),
      last_trajectory_at: now.toISOString(),
      last_trajectory_accuracy_m: 5.5,
      movement_state: 'STATIONARY',
      oldest_pending_at: null,
      valid_observations_recent: 8,
    },
  });
  assert.equal(alive.signal_kind, 'ALIVE');
  assert.equal(alive.gps.last_capture_at, legacy.gps.last_capture_at);
  assert.equal(alive.gps.movement_state, 'STATIONARY');
  assert.equal(alive.gps.valid_observations_recent, 8);
  const withEvidence = parse({
    ...original,
    signal_kind: 'ALIVE',
    gps: {
      ...original.gps,
      pending_commercial_evidence: 25,
      last_ack_at: new Date(now.getTime() - 40 * 60_000).toISOString(),
    },
  });
  assert.equal(withEvidence.gps.pending_commercial_evidence, 25);
  const evidenceCodes = evaluateDiagnostic(withEvidence, now, now).map((finding) => finding.code);
  assert.ok(evidenceCodes.includes('SYNC_QUEUE_BACKLOG'));
  assert.ok(evidenceCodes.includes('GPS_TRANSMISSION_STALE'));
  assert.throws(() => parse({ ...fixture(), signal_kind: 'POSITION' }), DiagnosticValidationError);
  assert.throws(
    () => parse({ ...fixture(), gps: { ...original.gps, last_trajectory_accuracy_m: -1 } }),
    DiagnosticValidationError,
  );
});

test('Alive distinguishes provider recovery without claiming a valid GPS fix', () => {
  const original = fixture();
  const recovering = parse({
    ...original,
    signal_kind: 'ALIVE',
    gps: {
      ...original.gps,
      last_callback_at: null,
      last_capture_at: null,
      provider_recovery_state: 'RECOVERING',
      movement_state: 'UNKNOWN',
    },
  });
  assert.equal(recovering.gps.provider_recovery_state, 'RECOVERING');
  assert.equal(recovering.gps.last_capture_at, null);
  assert.throws(
    () =>
      parse({
        ...original,
        gps: {
          ...original.gps,
          provider_recovery_state: 'RECOVERED_WITHOUT_FIX',
        },
      }),
    DiagnosticValidationError,
  );
});

test('corporate lifecycle events preserve original event time and a bounded, sanitized reason', () => {
  const event = {
    event_id: randomUUID(),
    type: 'PROCESS_EXIT_DETECTED',
    occurred_at: new Date(now.getTime() - 3_600_000).toISOString(),
    source: 'PROCESS_EXIT_HISTORY',
    severity: 'WARNING',
    reason_code: 'LOW_MEMORY',
  };
  const sample = fixture();
  const lifecycle = {
    heartbeat_at: now.toISOString(),
    last_service_activity_at: now.toISOString(),
    last_interruption_at: event.occurred_at,
    last_recovery_at: now.toISOString(),
    last_exit_reason: 'LOW_MEMORY',
    last_sync_attempt_at: null,
    pending_events: 1,
  };
  const parsed = parse({ ...sample, lifecycle_events: [event], lifecycle });
  assert.equal(parsed.lifecycle_events?.[0]?.event_id, event.event_id);
  assert.equal(parsed.lifecycle_events?.[0]?.occurred_at, event.occurred_at);
  assert.throws(
    () => parse({ ...sample, lifecycle_events: [event, event] }),
    DiagnosticValidationError,
  );
  assert.throws(
    () => parse({ ...sample, lifecycle_events: [{ ...event, reason_code: 'TOKEN=secret' }] }),
    DiagnosticValidationError,
  );
  assert.throws(
    () => parse({ ...sample, lifecycle_events: [{ ...event, coordinates: [1, 2] }] }),
    DiagnosticValidationError,
  );
});

test('accepts v7.2 boot evidence without weakening the legacy lifecycle contract', () => {
  const lifecycle = {
    reboot_detected_at: now.toISOString(),
    last_boot_completed_at: null,
    last_process_started_at: now.toISOString(),
    last_auto_process_started_at: now.toISOString(),
    recovery_mechanism: 'PERSISTED_JOB_OBSERVED',
    last_gps_started_at: now.toISOString(),
    first_capture_after_boot_at: now.toISOString(),
    first_ack_after_boot_at: null,
    heartbeat_at: now.toISOString(),
    last_service_activity_at: now.toISOString(),
    last_interruption_at: null,
    last_recovery_at: null,
    last_exit_reason: null,
    last_sync_attempt_at: now.toISOString(),
    pending_events: 2,
  };
  const parsed = parse({ ...fixture(), lifecycle });
  assert.deepEqual(parsed.lifecycle, lifecycle);
  assert.deepEqual(parse(parsed).lifecycle, lifecycle);
  assert.throws(
    () =>
      parse({ ...fixture(), lifecycle: { ...lifecycle, recovery_mechanism: 'UNKNOWN_METHOD' } }),
    DiagnosticValidationError,
  );
  assert.throws(
    () => parse({ ...fixture(), lifecycle: { ...lifecycle, coordinates: [1, 2] } }),
    DiagnosticValidationError,
  );
});

test('rejects unknown keys, identity injection, oversized and free-form errors', () => {
  const sample = fixture();
  assert.throws(() => parse({ ...sample, device_id: randomUUID() }), DiagnosticValidationError);
  assert.throws(() => parse({ ...sample, coordinates: [1, 2] }), DiagnosticValidationError);
  assert.throws(
    () => parse({ ...sample, errors: [{ code: 'TOKEN=secret', observed_at: now.toISOString() }] }),
    DiagnosticValidationError,
  );
  assert.throws(() => parseDiagnostic(sample, 16_385), DiagnosticValidationError);
  assert.throws(() => parse({ ...sample, schema_version: 2 }), DiagnosticValidationError);
});

test('separates confirmed permissions, capture and transmission problems', () => {
  const sample = fixture();
  sample.permissions.background = 'DENIED';
  sample.gps.last_capture_at = new Date(now.getTime() - 10 * 60_000).toISOString();
  sample.gps.last_ack_at = new Date(now.getTime() - 20 * 60_000).toISOString();
  sample.gps.pending_positions = 30;
  const codes = evaluateDiagnostic(parse(sample), now, now).map((f) => f.code);
  assert.ok(codes.includes('GPS_BACKGROUND_PERMISSION_MISSING'));
  assert.ok(codes.includes('GPS_CAPTURE_STALE'));
  assert.ok(codes.includes('GPS_TRANSMISSION_STALE'));
  assert.ok(codes.includes('SYNC_QUEUE_BACKLOG'));
});

test('W3 valid stationary GPS observations prevent false capture stale findings', () => {
  const sample = fixture();
  sample.gps.last_capture_at = new Date(now.getTime() - 8 * 3_600_000).toISOString();
  const withObservation = {
    ...sample,
    gps: { ...sample.gps, last_valid_observation_at: now.toISOString() },
  };
  assert.ok(
    !evaluateDiagnostic(parse(withObservation), now, now).some(
      (finding) => finding.code === 'GPS_CAPTURE_STALE',
    ),
  );
  assert.ok(
    evaluateDiagnostic(parse(sample), now, now).some(
      (finding) => finding.code === 'GPS_CAPTURE_STALE',
    ),
  );
  assert.throws(
    () => parse({ ...sample, gps: { ...sample.gps, last_valid_observation_at: 'invalid' } }),
    DiagnosticValidationError,
  );
});

test('offline and stale reports do not imply stopped GPS', () => {
  assert.deepEqual(
    evaluateDiagnostic(null, null, now).map((f) => f.code),
    ['GPS_SERVICE_STATE_UNKNOWN'],
  );
  const sample = parse(fixture());
  const received = new Date(now.getTime() - 20 * 60_000);
  const activeGps = evaluateDiagnostic(sample, received, now, now);
  assert.deepEqual(
    activeGps.map((f) => f.code),
    ['DIAGNOSTIC_STALE'],
  );
  const old = evaluateDiagnostic(sample, received, now, received);
  assert.deepEqual(
    old.map((f) => f.code),
    ['DEVICE_OFFLINE', 'DIAGNOSTIC_STALE'],
  );
  assert.ok(!old.some((f) => f.code === 'GPS_SERVICE_NOT_RUNNING'));
});

test('ownership and explicit minimum version expose configuration drift', () => {
  const sample = fixture();
  sample.gps.tracking_mode = 'WORK_WINDOW';
  const findings = evaluateDiagnostic(parse(sample), now, now, now, {
    ownership: 'CORPORATE_MANAGED',
    minimumAppVersion: '1.0.3',
  });
  assert.ok(findings.some((item) => item.code === 'CONFIGURATION_INCOMPATIBLE'));
  assert.ok(findings.some((item) => item.code === 'APP_VERSION_OUTDATED'));
  assert.ok(
    !evaluateDiagnostic(parse(sample), now, now, now).some(
      (item) => item.code === 'APP_VERSION_OUTDATED',
    ),
  );
});

test('storage incident is bounded, retained by ID and visible as a distinct finding', () => {
  const incident = {
    incident_id: randomUUID(),
    state: 'OPEN',
    opened_at: new Date(now.getTime() - 48 * 3_600_000).toISOString(),
    updated_at: now.toISOString(),
    reason: 'QUEUE_BYTES_FULL',
    pending_at_open: 54_000,
  };
  const parsed = parse({ ...fixture(), storage_incident: incident });
  assert.deepEqual(parsed.storage_incident, incident);
  assert.ok(
    evaluateDiagnostic(parsed, now, now).some(
      (finding) =>
        finding.code === 'GPS_EXTENDED_DEAD_TIME_STORAGE_FULL' &&
        finding.classification === 'CONFIRMED',
    ),
  );
  assert.ok(
    evaluateDiagnostic(parsed, new Date(now.getTime() - 20 * 60_000), now).some(
      (finding) => finding.code === 'GPS_EXTENDED_DEAD_TIME_STORAGE_FULL',
    ),
  );
  assert.ok(
    !evaluateDiagnostic(
      parse({
        ...fixture(),
        storage_incident: {
          ...incident,
          state: 'RESOLVED',
        },
      }),
      now,
      now,
    ).some((finding) => finding.code === 'GPS_EXTENDED_DEAD_TIME_STORAGE_FULL'),
  );
  assert.throws(
    () =>
      parse({
        ...fixture(),
        storage_incident: {
          ...incident,
          coordinates: [1, 2],
        },
      }),
    DiagnosticValidationError,
  );
  assert.throws(
    () =>
      parse({
        ...fixture(),
        storage_incident: {
          ...incident,
          pending_at_open: 100_001,
        },
      }),
    DiagnosticValidationError,
  );
});
