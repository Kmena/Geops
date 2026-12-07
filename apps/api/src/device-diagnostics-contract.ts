import { createHash } from 'node:crypto';

export type PermissionState =
  | 'GRANTED'
  | 'DENIED'
  | 'NOT_DECLARED'
  | 'RESTRICTED'
  | 'NOT_APPLICABLE'
  | 'UNKNOWN';
export type ServiceState = 'RUNNING_OBSERVED' | 'STOPPED_OBSERVED' | 'UNKNOWN';
export const lifecycleTypes = [
  'APPLICATION_FOREGROUND',
  'APPLICATION_BACKGROUND',
  'TASK_REMOVED',
  'PROCESS_STARTED',
  'PROCESS_EXIT_DETECTED',
  'GPS_SERVICE_STARTED',
  'GPS_SERVICE_STOPPED',
  'GPS_PROVIDER_INTERRUPTED',
  'GPS_PROVIDER_RECOVERED',
  'DOZE_ENTERED',
  'DOZE_EXITED',
  'NETWORK_LOST',
  'NETWORK_RECOVERED',
  'DEVICE_SHUTDOWN',
  'DEVICE_BOOT_COMPLETED',
  'PERMISSION_REVOKED',
  'BATTERY_OPTIMIZATION_CHANGED',
  'BATTERY_LOW',
  'APPLICATION_CRASH',
  'APPLICATION_UPDATED',
] as const;
export type LifecycleType = (typeof lifecycleTypes)[number];
export interface LifecycleEvent {
  event_id: string;
  type: LifecycleType;
  occurred_at: string;
  source: 'ANDROID_CALLBACK' | 'PROCESS_EXIT_HISTORY' | 'LOCAL_OBSERVATION';
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  reason_code: string | null;
}
export interface LifecycleStatus {
  reboot_detected_at?: string;
  last_boot_completed_at?: string | null;
  last_process_started_at?: string | null;
  last_auto_process_started_at?: string | null;
  recovery_mechanism?: 'PERSISTED_JOB_OBSERVED' | null;
  last_gps_started_at?: string | null;
  first_capture_after_boot_at?: string | null;
  first_ack_after_boot_at?: string | null;
  heartbeat_at: string | null;
  last_service_activity_at: string | null;
  last_interruption_at: string | null;
  last_recovery_at: string | null;
  last_exit_reason: string | null;
  last_sync_attempt_at: string | null;
  pending_events: number;
}
export interface DiagnosticSnapshot {
  schema_version: 1;
  signal_kind?: 'ALIVE';
  installation_id: string;
  boot_id: string;
  sequence: number;
  observed_at: string;
  app_version: string;
  manufacturer: string;
  model: string;
  android_release: string;
  android_api: number;
  permissions: Record<'fine' | 'coarse' | 'background' | 'notifications', PermissionState>;
  execution: {
    location_enabled: boolean | null;
    gps_provider_enabled: boolean | null;
    battery_exempt: boolean | null;
    power_save: boolean | null;
    background_restricted: boolean | null;
    data_saver: 'RESTRICTED' | 'EXEMPT' | 'DISABLED' | 'UNKNOWN';
    internet: 'VALIDATED' | 'UNVALIDATED' | 'OFFLINE' | 'UNKNOWN';
  };
  gps: {
    service: ServiceState;
    last_callback_at: string | null;
    last_capture_at: string | null;
    last_valid_observation_at?: string | null;
    last_trajectory_at?: string | null;
    last_trajectory_accuracy_m?: number | null;
    movement_state?: 'MOVING' | 'STATIONARY' | 'MOVEMENT_UNKNOWN' | 'UNKNOWN';
    oldest_pending_at?: string | null;
    valid_observations_recent?: number | null;
    last_ack_at: string | null;
    pending_positions: number | null;
    pending_commercial_evidence?: number | null;
    provider_recovery_state?:
      | 'NORMAL'
      | 'WARNING'
      | 'RECOVERING'
      | 'FALLBACK'
      | 'CRITICAL'
      | 'COOLDOWN'
      | 'BLOCKED_POLICY'
      | 'BLOCKED_PERMISSION'
      | 'BLOCKED_STORAGE'
      | 'UNKNOWN';
    upload_auth_blocked: boolean | null;
    capture_interval_s: number | null;
    sync_interval_s: number | null;
    policy_revision: number | null;
    tracking_mode: 'CONTINUOUS' | 'WORK_WINDOW' | 'UNKNOWN';
  };
  errors: { code: string; observed_at: string }[];
  lifecycle_events?: LifecycleEvent[];
  lifecycle?: LifecycleStatus;
  storage_incident?: {
    incident_id: string;
    state: 'OPEN' | 'RECOVERING' | 'RESOLVED';
    opened_at: string;
    updated_at: string;
    reason: 'QUEUE_FULL' | 'QUEUE_BYTES_FULL' | 'QUEUE_DEVICE_SPACE_FULL';
    pending_at_open: number;
  };
}

export class DiagnosticValidationError extends Error {}
const fail = (): never => {
  throw new DiagnosticValidationError('invalid_diagnostic');
};
const record = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : fail();
const fields = (value: Record<string, unknown>, expected: string[]) => {
  if (Object.keys(value).length !== expected.length || expected.some((key) => !(key in value)))
    fail();
};
const string = (value: unknown, max: number, pattern?: RegExp): string =>
  typeof value === 'string' &&
  value.length > 0 &&
  value.length <= max &&
  (!pattern || pattern.test(value))
    ? value
    : fail();
const oneOf = <T extends string>(value: unknown, options: readonly T[]): T =>
  typeof value === 'string' && options.includes(value as T) ? (value as T) : fail();
const integer = (value: unknown, min: number, max: number): number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max
    ? value
    : fail();
const nullable = <T>(value: unknown, parse: (value: unknown) => T): T | null =>
  value === null ? null : parse(value);
const bool = (value: unknown): boolean => (typeof value === 'boolean' ? value : fail());
const time = (value: unknown): string => {
  const text = string(value, 35, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?Z$/);
  if (!Number.isFinite(Date.parse(text))) fail();
  return text;
};
const uuid = (value: unknown) =>
  string(value, 36, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
const permissionStates = [
  'GRANTED',
  'DENIED',
  'NOT_DECLARED',
  'RESTRICTED',
  'NOT_APPLICABLE',
  'UNKNOWN',
] as const;

/** Exact, bounded allowlist; no free-form diagnostic text, coordinates or secrets. */
export function parseDiagnostic(value: unknown, bytes: number): DiagnosticSnapshot {
  if (bytes > 16_384) fail();
  const root = record(value);
  const baseFields = [
    'schema_version',
    'installation_id',
    'boot_id',
    'sequence',
    'observed_at',
    'app_version',
    'manufacturer',
    'model',
    'android_release',
    'android_api',
    'permissions',
    'execution',
    'gps',
    'errors',
  ];
  fields(root, [
    ...baseFields,
    ...('signal_kind' in root ? ['signal_kind'] : []),
    ...('lifecycle_events' in root ? ['lifecycle_events'] : []),
    ...('lifecycle' in root ? ['lifecycle'] : []),
    ...('storage_incident' in root ? ['storage_incident'] : []),
  ]);
  if (root.schema_version !== 1) fail();
  const permissions = record(root.permissions);
  fields(permissions, ['fine', 'coarse', 'background', 'notifications']);
  const execution = record(root.execution);
  fields(execution, [
    'location_enabled',
    'gps_provider_enabled',
    'battery_exempt',
    'power_save',
    'background_restricted',
    'data_saver',
    'internet',
  ]);
  const gps = record(root.gps);
  fields(gps, [
    'service',
    'last_callback_at',
    'last_capture_at',
    ...('last_valid_observation_at' in gps ? ['last_valid_observation_at'] : []),
    ...('last_trajectory_at' in gps ? ['last_trajectory_at'] : []),
    ...('last_trajectory_accuracy_m' in gps ? ['last_trajectory_accuracy_m'] : []),
    ...('movement_state' in gps ? ['movement_state'] : []),
    ...('oldest_pending_at' in gps ? ['oldest_pending_at'] : []),
    ...('valid_observations_recent' in gps ? ['valid_observations_recent'] : []),
    'last_ack_at',
    'pending_positions',
    ...('pending_commercial_evidence' in gps ? ['pending_commercial_evidence'] : []),
    ...('provider_recovery_state' in gps ? ['provider_recovery_state'] : []),
    'upload_auth_blocked',
    'capture_interval_s',
    'sync_interval_s',
    'policy_revision',
    'tracking_mode',
  ]);
  const rawErrors = root.errors;
  if (!Array.isArray(rawErrors) || rawErrors.length > 5) fail();
  const errors = (rawErrors as unknown[]).map((item: unknown) => {
    const row = record(item);
    fields(row, ['code', 'observed_at']);
    return {
      code: string(row.code, 80, /^[A-Z][A-Z0-9_]{2,79}$/),
      observed_at: time(row.observed_at),
    };
  });
  const rawLifecycle = root.lifecycle_events;
  if (rawLifecycle !== undefined && (!Array.isArray(rawLifecycle) || rawLifecycle.length > 16))
    fail();
  const eventIds = new Set<string>();
  const lifecycleEvents = (rawLifecycle as unknown[] | undefined)?.map((item) => {
    const row = record(item);
    fields(row, ['event_id', 'type', 'occurred_at', 'source', 'severity', 'reason_code']);
    const eventId = uuid(row.event_id);
    if (eventIds.has(eventId)) fail();
    eventIds.add(eventId);
    return {
      event_id: eventId,
      type: oneOf(row.type, lifecycleTypes),
      occurred_at: time(row.occurred_at),
      source: oneOf(row.source, [
        'ANDROID_CALLBACK',
        'PROCESS_EXIT_HISTORY',
        'LOCAL_OBSERVATION',
      ] as const),
      severity: oneOf(row.severity, ['INFO', 'WARNING', 'CRITICAL'] as const),
      reason_code: nullable(row.reason_code, (v) => string(v, 64, /^[A-Z][A-Z0-9_]{2,63}$/)),
    };
  });
  let lifecycle: LifecycleStatus | undefined;
  if (root.lifecycle !== undefined) {
    const row = record(root.lifecycle);
    fields(row, [
      ...('reboot_detected_at' in row ? ['reboot_detected_at'] : []),
      ...('last_boot_completed_at' in row ? ['last_boot_completed_at'] : []),
      ...('last_process_started_at' in row ? ['last_process_started_at'] : []),
      ...('last_auto_process_started_at' in row ? ['last_auto_process_started_at'] : []),
      ...('recovery_mechanism' in row ? ['recovery_mechanism'] : []),
      ...('last_gps_started_at' in row ? ['last_gps_started_at'] : []),
      ...('first_capture_after_boot_at' in row ? ['first_capture_after_boot_at'] : []),
      ...('first_ack_after_boot_at' in row ? ['first_ack_after_boot_at'] : []),
      'heartbeat_at',
      'last_service_activity_at',
      'last_interruption_at',
      'last_recovery_at',
      'last_exit_reason',
      'last_sync_attempt_at',
      'pending_events',
    ]);
    lifecycle = {
      ...('reboot_detected_at' in row ? { reboot_detected_at: time(row.reboot_detected_at) } : {}),
      ...('last_boot_completed_at' in row
        ? { last_boot_completed_at: nullable(row.last_boot_completed_at, time) }
        : {}),
      ...('last_process_started_at' in row
        ? { last_process_started_at: nullable(row.last_process_started_at, time) }
        : {}),
      ...('last_auto_process_started_at' in row
        ? { last_auto_process_started_at: nullable(row.last_auto_process_started_at, time) }
        : {}),
      ...('recovery_mechanism' in row
        ? {
            recovery_mechanism: nullable(row.recovery_mechanism, (v) =>
              oneOf(v, ['PERSISTED_JOB_OBSERVED'] as const),
            ),
          }
        : {}),
      ...('last_gps_started_at' in row
        ? { last_gps_started_at: nullable(row.last_gps_started_at, time) }
        : {}),
      ...('first_capture_after_boot_at' in row
        ? { first_capture_after_boot_at: nullable(row.first_capture_after_boot_at, time) }
        : {}),
      ...('first_ack_after_boot_at' in row
        ? { first_ack_after_boot_at: nullable(row.first_ack_after_boot_at, time) }
        : {}),
      heartbeat_at: nullable(row.heartbeat_at, time),
      last_service_activity_at: nullable(row.last_service_activity_at, time),
      last_interruption_at: nullable(row.last_interruption_at, time),
      last_recovery_at: nullable(row.last_recovery_at, time),
      last_exit_reason: nullable(row.last_exit_reason, (v) =>
        string(v, 64, /^[A-Z][A-Z0-9_]{2,63}$/),
      ),
      last_sync_attempt_at: nullable(row.last_sync_attempt_at, time),
      pending_events: integer(row.pending_events, 0, 10_000),
    };
  }
  let storageIncident: DiagnosticSnapshot['storage_incident'];
  if (root.storage_incident !== undefined) {
    const row = record(root.storage_incident);
    fields(row, ['incident_id', 'state', 'opened_at', 'updated_at', 'reason', 'pending_at_open']);
    storageIncident = {
      incident_id: uuid(row.incident_id),
      state: oneOf(row.state, ['OPEN', 'RECOVERING', 'RESOLVED'] as const),
      opened_at: time(row.opened_at),
      updated_at: time(row.updated_at),
      reason: oneOf(row.reason, [
        'QUEUE_FULL',
        'QUEUE_BYTES_FULL',
        'QUEUE_DEVICE_SPACE_FULL',
      ] as const),
      pending_at_open: integer(row.pending_at_open, 0, 100_000),
    };
    if (Date.parse(storageIncident.updated_at) < Date.parse(storageIncident.opened_at)) fail();
  }
  return {
    schema_version: 1,
    ...('signal_kind' in root ? { signal_kind: oneOf(root.signal_kind, ['ALIVE'] as const) } : {}),
    installation_id: uuid(root.installation_id),
    boot_id: string(root.boot_id, 100, /^[A-Za-z0-9_-]{8,100}$/),
    sequence: integer(root.sequence, 1, Number.MAX_SAFE_INTEGER),
    observed_at: time(root.observed_at),
    app_version: string(root.app_version, 80, /^[A-Za-z0-9._-]+$/),
    manufacturer: string(root.manufacturer, 80, /^[\p{L}\p{N} ._-]+$/u),
    model: string(root.model, 80, /^[\p{L}\p{N} ._-]+$/u),
    android_release: string(root.android_release, 40, /^[A-Za-z0-9._-]+$/),
    android_api: integer(root.android_api, 26, 100),
    permissions: {
      fine: oneOf(permissions.fine, permissionStates),
      coarse: oneOf(permissions.coarse, permissionStates),
      background: oneOf(permissions.background, permissionStates),
      notifications: oneOf(permissions.notifications, permissionStates),
    },
    execution: {
      location_enabled: nullable(execution.location_enabled, bool),
      gps_provider_enabled: nullable(execution.gps_provider_enabled, bool),
      battery_exempt: nullable(execution.battery_exempt, bool),
      power_save: nullable(execution.power_save, bool),
      background_restricted: nullable(execution.background_restricted, bool),
      data_saver: oneOf(execution.data_saver, ['RESTRICTED', 'EXEMPT', 'DISABLED', 'UNKNOWN']),
      internet: oneOf(execution.internet, ['VALIDATED', 'UNVALIDATED', 'OFFLINE', 'UNKNOWN']),
    },
    gps: {
      service: oneOf(gps.service, ['RUNNING_OBSERVED', 'STOPPED_OBSERVED', 'UNKNOWN']),
      last_callback_at: nullable(gps.last_callback_at, time),
      last_capture_at: nullable(gps.last_capture_at, time),
      ...('last_valid_observation_at' in gps
        ? { last_valid_observation_at: nullable(gps.last_valid_observation_at, time) }
        : {}),
      ...('last_trajectory_at' in gps
        ? { last_trajectory_at: nullable(gps.last_trajectory_at, time) }
        : {}),
      ...('last_trajectory_accuracy_m' in gps
        ? {
            last_trajectory_accuracy_m: nullable(gps.last_trajectory_accuracy_m, (v) =>
              typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= 10_000 ? v : fail(),
            ),
          }
        : {}),
      ...('movement_state' in gps
        ? {
            movement_state: oneOf(gps.movement_state, [
              'MOVING',
              'STATIONARY',
              'MOVEMENT_UNKNOWN',
              'UNKNOWN',
            ] as const),
          }
        : {}),
      ...('oldest_pending_at' in gps
        ? { oldest_pending_at: nullable(gps.oldest_pending_at, time) }
        : {}),
      ...('valid_observations_recent' in gps
        ? {
            valid_observations_recent: nullable(gps.valid_observations_recent, (v) =>
              integer(v, 0, 10_000),
            ),
          }
        : {}),
      last_ack_at: nullable(gps.last_ack_at, time),
      pending_positions: nullable(gps.pending_positions, (v) => integer(v, 0, 100_000)),
      ...('pending_commercial_evidence' in gps
        ? {
            pending_commercial_evidence: nullable(gps.pending_commercial_evidence, (v) =>
              integer(v, 0, 100_000),
            ),
          }
        : {}),
      ...('provider_recovery_state' in gps
        ? {
            provider_recovery_state: oneOf(gps.provider_recovery_state, [
              'NORMAL',
              'WARNING',
              'RECOVERING',
              'FALLBACK',
              'CRITICAL',
              'COOLDOWN',
              'BLOCKED_POLICY',
              'BLOCKED_PERMISSION',
              'BLOCKED_STORAGE',
              'UNKNOWN',
            ] as const),
          }
        : {}),
      upload_auth_blocked: nullable(gps.upload_auth_blocked, bool),
      capture_interval_s: nullable(gps.capture_interval_s, (v) => integer(v, 15, 86_400)),
      sync_interval_s: nullable(gps.sync_interval_s, (v) => integer(v, 15, 86_400)),
      policy_revision: nullable(gps.policy_revision, (v) => integer(v, 0, 1_000_000)),
      tracking_mode: oneOf(gps.tracking_mode, ['CONTINUOUS', 'WORK_WINDOW', 'UNKNOWN']),
    },
    errors,
    ...(lifecycleEvents !== undefined ? { lifecycle_events: lifecycleEvents } : {}),
    ...(lifecycle !== undefined ? { lifecycle } : {}),
    ...(storageIncident !== undefined ? { storage_incident: storageIncident } : {}),
  };
}

export const diagnosticDigest = (snapshot: DiagnosticSnapshot): string =>
  createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
