import { createHash, randomUUID } from 'node:crypto';
import argon2 from 'argon2';
import type { Pool, PoolClient } from 'pg';
import { loadMigrations, type Migration } from './migration-manager.js';
import { readGate, recordGateEvent, writeGate } from './restore-gate.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TARGET = /^(geops_dev|geops_verify_[0-9]+)$/;
const email = (value: string) => value.trim().toLowerCase();
const versions = [
  '0001_postgis.sql',
  '0002_admin.sql',
  '0003_device_identity.sql',
  '0004_mdm.sql',
  '0005_attestation_policy.sql',
  '0006_lifecycle.sql',
  '0007_security_epoch.sql',
  '0008_supervised_recovery.sql',
  '0009_gps_policies.sql',
  '0010_gps_health.sql',
  '0011_gps_published_name.sql',
  '0012_gps_events.sql',
  '0013_gps_operations.sql',
  '0014_gps_installation_binding.sql',
  '0015_single_tenant_admin.sql',
  '0016_gps_continuity_alerts.sql',
  '0017_gps_continuity_evaluated_at.sql',
  '0018_mdm_inventory.sql',
  '0019_mdm_security.sql',
  '0020_gps_mixed_batch_receipt.sql',
  '0021_gps_offline_policy_contract.sql',
  '0022_mdm_web_oauth.sql',
  '0023_mdm_oauth_client.sql',
  '0024_client_geofences.sql',
  '0025_route_catalog.sql',
  '0026_agents_assignments.sql',
  '0027_visit_dwell_engine.sql',
  '0028_agent_device_links.sql',
  '0029_geops_gps_identity.sql',
  '0030_gps_continuity_geops_owner.sql',
  '0031_agent_responsibility_geocoding.sql',
  '0032_mdm_continuous_capture.sql',
  '0033_visit_coverage_calibration.sql',
  '0034_gps_device_ownership.sql',
  '0035_legacy_device_decommission.sql',
  '0036_kmz_staging.sql',
  '0037_kmz_analysis.sql',
  '0038_kmz_review.sql',
  '0039_kmz_confirmation.sql',
  '0040_kmz_retention.sql',
  '0041_device_diagnostics.sql',
  '0042_mdm_policy_workflow.sql',
  '0043_spec06_commercial_workdays.sql',
  '0044_spec06_commercial_queue.sql',
] as const;
type SchemaVersion =
  | 14
  | 15
  | 16
  | 17
  | 18
  | 19
  | 20
  | 21
  | 22
  | 23
  | 24
  | 25
  | 26
  | 27
  | 28
  | 29
  | 30
  | 31
  | 32
  | 33
  | 34
  | 35
  | 36
  | 37
  | 38
  | 39
  | 40
  | 41
  | 42
  | 43
  | 44;
export const RECOVERY_TARGET_SCHEMA = 44;

async function recoveryCatalog(): Promise<Migration[]> {
  const catalog = await loadMigrations();
  if (
    catalog.length !== versions.length ||
    catalog.some((migration, index) => migration.version !== versions[index])
  )
    throw new Error('Recovery binary has incompatible migration set');
  return catalog;
}

export interface MaintenanceRecoveryAuthorization {
  target: string;
  epoch: string;
  requestId: string;
  reason: string;
  adminEmail: string;
  adminPassword: string;
  custodians: readonly [{ email: string; password: string }, { email: string; password: string }];
  compatibleReleaseConfirmed: boolean;
}

async function checkIdentity(db: PoolClient, path: string, auth: MaintenanceRecoveryAuthorization) {
  const gate = await readGate(path);
  if (gate.phase !== 'maintenance' || gate.epoch !== auth.epoch)
    throw new Error('Maintenance gate mismatch');
  const result = await db.query<{
    name: string;
    epoch: string;
    quarantine_id: string | null;
    others: number;
    nonce: string;
    marker_epoch: string;
    same_database: boolean;
  }>(`SELECT current_database() AS name,e.epoch::text,e.quarantine_id,
      (SELECT count(*)::int FROM pg_stat_activity
       WHERE datname=current_database() AND pid<>pg_backend_pid()
         AND backend_type <> 'autovacuum worker') AS others,
      m.nonce::text,m.epoch::text AS marker_epoch,
      m.database_oid=(SELECT oid FROM pg_database WHERE datname=current_database()) AS same_database
    FROM security_epoch e JOIN geops_maintenance_marker m ON m.singleton=true
    WHERE e.singleton=true`);
  const row = result.rows[0];
  if (
    row?.name !== auth.target ||
    row.epoch !== auth.epoch ||
    row.others !== 0 ||
    row.quarantine_id !== null ||
    row.marker_epoch !== gate.epoch ||
    row.nonce !== gate.nonce ||
    !row.same_database
  )
    throw new Error('Maintenance identity, isolation or marker mismatch');
  return gate;
}

async function schemaState(db: PoolClient, expected: Migration[]): Promise<SchemaVersion> {
  const result = await db.query<{ version: string; checksum: string }>(
    'SELECT version,checksum FROM geops_schema_migrations',
  );
  const actual = new Map(result.rows.map((row) => [row.version, row.checksum]));
  if (
    actual.size < 14 ||
    actual.size > RECOVERY_TARGET_SCHEMA ||
    expected.slice(0, actual.size).some((item) => actual.get(item.version) !== item.checksum)
  )
    throw new Error('Migration ledger or checksum mismatch');
  if (
    [...actual.keys()].some(
      (version) => !expected.slice(0, actual.size).some((item) => item.version === version),
    )
  )
    throw new Error('Unknown or out-of-order migration');
  const state = actual.size as SchemaVersion;
  const objects: Array<[string, SchemaVersion, 'r' | 'i' | 'v']> = [
    ['geops_operating_tenant', 15, 'r'],
    ['admin_user_invitation', 15, 'r'],
    ['admin_access_change', 15, 'r'],
    ['admin_user_invitation_one_open', 15, 'i'],
    ['admin_user_invitation_expiry', 15, 'i'],
    ['gps_continuity_threshold', 16, 'r'],
    ['gps_continuity_alert', 16, 'r'],
    ['gps_continuity_alert_one_open', 16, 'i'],
    ['gps_continuity_alert_tenant_open', 16, 'i'],
    ['gps_continuity_alert_device_history', 16, 'i'],
    ['gps_continuity_alert_page', 17, 'i'],
    ['gps_continuity_read_quota', 17, 'r'],
    ['mdm_inventory_device', 18, 'r'],
    ['mdm_sync_run', 18, 'r'],
    ['mdm_inventory_one_geops_device', 18, 'i'],
    ['mdm_inventory_customer', 18, 'i'],
    ['mdm_connection_control', 19, 'r'],
    ['admin_login_limit', 19, 'r'],
    ['admin_login_limit_expiry', 19, 'i'],
    ['gps_mixed_batch_receipt', 20, 'r'],
    ['gps_mixed_batch_receipt_retention', 20, 'i'],
    ['gps_offline_boot_clock', 21, 'r'],
    ['gps_delivery_offline_lookup', 21, 'i'],
    ['mdm_oauth_pending', 22, 'r'],
    ['mdm_oauth_one_pending_tenant', 22, 'i'],
    ['mdm_oauth_pending_expiry', 22, 'i'],
    ['mdm_oauth_client_config', 23, 'r'],
    ['mdm_oauth_config_rate', 23, 'r'],
    ['client', 24, 'r'],
    ['client_site', 24, 'r'],
    ['client_geofence_revision', 24, 'r'],
    ['client_catalog_idempotency', 24, 'r'],
    ['route_template', 25, 'r'],
    ['route_draft_stop', 25, 'r'],
    ['route_revision', 25, 'r'],
    ['route_stop_revision', 25, 'r'],
    ['route_catalog_idempotency', 25, 'r'],
    ['agent', 26, 'r'],
    ['route_schedule_rule', 26, 'r'],
    ['route_schedule_exception', 26, 'r'],
    ['route_assignment', 26, 'r'],
    ['assignment_visit', 26, 'r'],
    ['route_schedule_occurrence', 26, 'r'],
    ['visit_schedule_idempotency', 26, 'r'],
    ['visit_algorithm_revision', 27, 'r'],
    ['visit_lab_agent_device_link', 27, 'r'],
    ['visit_evaluation_job', 27, 'r'],
    ['visit_evaluation', 27, 'r'],
    ['visit_evaluation_current', 27, 'r'],
    ['visit_evaluation_interval', 27, 'r'],
    ['geops_device_tenant', 28, 'r'],
    ['agent_device_link', 28, 'r'],
    ['agent_operational_identity', 31, 'r'],
    ['agent_responsibility', 31, 'r'],
    ['geocoding_cache', 31, 'r'],
    ['geocoding_provider_slot', 31, 'r'],
    ['geocoding_actor_bucket', 31, 'r'],
    ['gps_mdm_continuous_authorization', 32, 'r'],
    ['gps_mdm_continuous_one_active_device', 32, 'i'],
    ['visit_evaluation_outside_interval', 33, 'r'],
    ['gps_device_ownership', 34, 'r'],
    ['gps_device_ownership_history', 34, 'r'],
    ['catalog_revision', 36, 'r'],
    ['catalog_customer', 36, 'v'],
    ['catalog_establishment', 36, 'v'],
    ['catalog_customer_establishment', 36, 'v'],
    ['catalog_source', 36, 'v'],
    ['catalog_pin', 36, 'v'],
    ['kmz_import_session', 36, 'r'],
    ['kmz_import_file', 36, 'r'],
    ['kmz_import_record', 36, 'r'],
    ['kmz_analysis_run', 37, 'r'],
    ['kmz_analysis_result', 37, 'r'],
    ['kmz_analysis_candidate', 37, 'r'],
    ['kmz_review_session', 38, 'r'],
    ['kmz_review_record', 38, 'r'],
    ['kmz_review_event', 38, 'r'],
    ['kmz_import_commit', 39, 'r'],
    ['kmz_import_operation', 39, 'r'],
    ['kmz_import_review_archive', 40, 'r'],
    ['device_diagnostic_snapshot', 41, 'r'],
    ['device_diagnostic_latest', 41, 'i'],
    ['device_diagnostic_received', 41, 'i'],
    ['mdm_remediation_request', 42, 'r'],
    ['mdm_remediation_device_history', 42, 'i'],
    ['mdm_remediation_pending', 42, 'i'],
    ['mdm_remediation_event', 42, 'r'],
    ['mdm_remediation_event_request', 42, 'i'],
    ['commercial_workday_window', 43, 'r'],
    ['commercial_workday_agent_date', 43, 'i'],
    ['commercial_extra_visit_evaluation', 43, 'r'],
    ['commercial_extra_visit_current', 43, 'r'],
    ['commercial_extra_visit_interval', 43, 'r'],
    ['commercial_extra_visit_job', 44, 'r'],
    ['commercial_extra_visit_job_pending', 44, 'i'],
    ['commercial_extra_visit_job_running', 44, 'i'],
    ['position_event_commercial_pending', 44, 'i'],
  ];
  for (const [name, introduced, kind] of objects) {
    const found = await db.query<{ relkind: string }>(
      'SELECT relkind FROM pg_class WHERE oid=to_regclass($1)',
      [`public.${name}`],
    );
    if (
      (state >= introduced && found.rows[0]?.relkind !== kind) ||
      (state < introduced && found.rowCount !== 0)
    )
      throw new Error('Migration structural state mismatch');
  }
  const permission = await db.query<{ definition: string }>(
    `SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint
     WHERE conrelid='admin_permission'::regclass AND conname='admin_permission_permission_check'
       AND contype='c'`,
  );
  if (
    !permission.rows[0]?.definition.includes('gps.installation.manage') ||
    permission.rows[0].definition.includes('gps.user.manage') !== state >= 15 ||
    permission.rows[0].definition.includes('mdm.oauth.configure') !== state >= 23 ||
    permission.rows[0].definition.includes('catalog.import.confirm') !== state >= 36 ||
    permission.rows[0].definition.includes('mdm.diagnostics.view') !== state >= 41 ||
    permission.rows[0].definition.includes('mdm.policies.view') !== state >= 42
  )
    throw new Error('Permission constraint mismatch');
  const columns: Array<[string, string, SchemaVersion, boolean]> = [
    ['geops_operating_tenant', 'tenant_id', 15, true],
    ['geops_operating_tenant', 'audit_ref', 15, true],
    ['admin_user_invitation', 'token_hash', 15, true],
    ['admin_access_change', 'request_id', 15, true],
    ['gps_continuity_threshold', 'warning_after_s', 16, true],
    ['gps_continuity_threshold', 'critical_after_s', 16, true],
    ['gps_continuity_alert', 'tenant_id', 16, true],
    ['gps_continuity_alert', 'reason_code', 16, true],
    ['gps_continuity_alert', 'resolved_at', 16, false],
    ['gps_continuity_alert', 'evaluated_at', 17, false],
    ['gps_continuity_read_quota', 'admin_id', 17, true],
    ['gps_continuity_read_quota', 'request_count', 17, true],
    ['mdm_inventory_device', 'provider', 18, true],
    ['mdm_inventory_device', 'geops_device_id', 18, false],
    ['mdm_inventory_device', 'last_seen_at', 18, true],
    ['mdm_sync_run', 'id', 18, true],
    ['mdm_sync_run', 'outcome', 18, true],
    ['mdm_connection_control', 'credential_digest', 19, true],
    ['mdm_connection_control', 'remote_revoked', 19, true],
    ['admin_login_limit', 'key_digest', 19, true],
    ['admin_login_limit', 'blocked_until', 19, false],
    ['gps_mixed_batch_receipt', 'payload_digest', 20, true],
    ['gps_mixed_batch_receipt', 'session_mappings', 20, true],
    ['gps_policy_delivery', 'contract_version', 21, true],
    ['gps_policy_delivery', 'authorized_until', 21, false],
    ['gps_policy_delivery', 'assignment_start', 21, false],
    ['gps_session_event', 'time_evidence', 21, true],
    ['position_event', 'time_evidence', 21, true],
    ['gps_offline_boot_clock', 'first_elapsed_ms', 21, true],
    ['mdm_oauth_pending', 'state_digest', 22, true],
    ['mdm_oauth_pending', 'nonce_digest', 22, true],
    ['mdm_oauth_pending', 'admin_id', 22, true],
    ['mdm_oauth_pending', 'session_id', 22, true],
    ['mdm_oauth_pending', 'verifier_ciphertext', 22, true],
    ['mdm_oauth_pending', 'expires_at', 22, true],
    ['mdm_oauth_pending', 'client_generation', 23, true],
    ['mdm_oauth_client_config', 'ciphertext', 23, true],
    ['mdm_oauth_client_config', 'generation', 23, true],
    ['mdm_oauth_config_rate', 'next_allowed_at', 23, true],
    ['gps_policy_revision', 'mdm_continuous', 32, true],
    ['visit_algorithm_revision', 'decision_refs', 33, true],
    ['visit_algorithm_revision', 'default_required_s', 33, false],
    ['visit_algorithm_revision', 'activated_at', 33, false],
    ['visit_evaluation', 'outside_credited_s', 33, false],
    ['visit_evaluation', 'unknown_s', 33, false],
    ['visit_evaluation', 'coverage_percent', 33, false],
    ['visit_evaluation', 'potential_inside_upper_s', 33, false],
    ['gps_device_ownership', 'device_id', 34, true],
    ['gps_device_ownership_history', 'device_id', 34, true],
    ['kmz_import_session', 'created_by', 36, true],
    ['kmz_import_record', 'import_id', 36, true],
    ['kmz_analysis_run', 'catalog_revision', 37, true],
    ['kmz_review_record', 'target_customer_id', 38, false],
    ['kmz_review_record', 'target_establishment_id', 38, false],
    ['kmz_import_commit', 'plan_digest', 39, true],
    ['kmz_import_operation', 'source_code', 39, false],
    ['kmz_import_session', 'processing_token', 40, false],
    ['kmz_import_session', 'purged_at', 40, false],
    ['kmz_import_review_archive', 'import_id', 40, true],
    ['device_diagnostic_snapshot', 'device_id', 41, true],
    ['device_diagnostic_snapshot', 'installation_id', 41, true],
    ['device_diagnostic_snapshot', 'tenant_id', 41, true],
    ['device_diagnostic_snapshot', 'payload_digest', 41, true],
    ['mdm_remediation_request', 'tenant_id', 42, true],
    ['mdm_remediation_request', 'device_id', 42, true],
    ['mdm_remediation_request', 'preview_digest', 42, true],
    ['mdm_remediation_request', 'idempotency_key', 42, true],
    ['mdm_remediation_event', 'request_id', 42, true],
    ['commercial_workday_window', 'starts_at', 43, true],
    ['commercial_workday_window', 'ends_at', 43, true],
    ['commercial_extra_visit_evaluation', 'source_digest', 43, true],
    ['commercial_extra_visit_current', 'evaluation_id', 43, true],
    ['commercial_extra_visit_interval', 'operational_link_id', 43, true],
    ['commercial_extra_visit_job', 'generation', 44, true],
    ['commercial_extra_visit_job', 'attempt_token', 44, false],
    ['commercial_extra_visit_job', 'lease_until', 44, false],
    ['position_event', 'commercial_scan_at', 44, false],
  ];
  for (const [table, column, introduced, notNull] of columns) {
    const found = await db.query<{ attnotnull: boolean; type: string }>(
      `SELECT attnotnull,atttypid::regtype::text AS type FROM pg_attribute
       WHERE attrelid=to_regclass($1) AND attname=$2 AND NOT attisdropped`,
      [`public.${table}`, column],
    );
    if (
      (state >= introduced && (found.rowCount !== 1 || found.rows[0]?.attnotnull !== notNull)) ||
      (state < introduced && found.rowCount !== 0)
    )
      throw new Error('Migration column state mismatch');
    if (
      state >= introduced &&
      (column === 'evaluated_at' || column === 'commercial_scan_at') &&
      found.rows[0]?.type !== 'timestamp with time zone'
    )
      throw new Error('Evaluation timestamp type mismatch');
  }
  if (state >= 16) {
    const constraints = await db.query<{ foreign_keys: number; unique_open: boolean }>(
      `SELECT
        (SELECT count(*)::int FROM pg_constraint WHERE conrelid='gps_continuity_alert'::regclass
          AND contype='f') AS foreign_keys,
        (SELECT indisunique FROM pg_index WHERE indexrelid='gps_continuity_alert_one_open'::regclass)
          AS unique_open`,
    );
    const index = await db.query<{ definition: string }>(
      "SELECT pg_get_indexdef('gps_continuity_alert_one_open'::regclass) AS definition",
    );
    if (
      constraints.rows[0]?.foreign_keys !== 3 ||
      constraints.rows[0].unique_open !== true ||
      !index.rows[0]?.definition.includes('resolved_at IS NULL')
    )
      throw new Error('Continuity alert constraints mismatch');
  }
  if (state >= 17) {
    const constraints = await db.query<{
      primary_key: number;
      foreign_key: number;
      bounded: number;
    }>(
      `SELECT
        count(*) FILTER (WHERE contype='p')::int AS primary_key,
        count(*) FILTER (WHERE contype='f')::int AS foreign_key,
        count(*) FILTER (WHERE contype='c' AND pg_get_constraintdef(oid) LIKE '%60%')::int AS bounded
       FROM pg_constraint WHERE conrelid='gps_continuity_read_quota'::regclass`,
    );
    const page = await db.query<{ definition: string }>(
      "SELECT pg_get_indexdef('gps_continuity_alert_page'::regclass) AS definition",
    );
    if (
      constraints.rows[0]?.primary_key !== 1 ||
      constraints.rows[0].foreign_key !== 1 ||
      constraints.rows[0].bounded !== 1 ||
      !page.rows[0]?.definition.includes('tenant_id, opened_at DESC, id DESC')
    )
      throw new Error('Continuity read constraints mismatch');
  }
  if (state >= 18) {
    const constraints = await db.query<{
      device_primary: number;
      device_foreign: number;
      device_checks: number;
      run_primary: number;
      run_checks: number;
      unique_link: boolean;
      unique_definition: string;
      customer_definition: string;
    }>(`SELECT
      (SELECT count(*)::int FROM pg_constraint WHERE conrelid='mdm_inventory_device'::regclass AND contype='p') AS device_primary,
      (SELECT count(*)::int FROM pg_constraint WHERE conrelid='mdm_inventory_device'::regclass AND contype='f') AS device_foreign,
      (SELECT count(*)::int FROM pg_constraint WHERE conrelid='mdm_inventory_device'::regclass AND contype='c') AS device_checks,
      (SELECT count(*)::int FROM pg_constraint WHERE conrelid='mdm_sync_run'::regclass AND contype='p') AS run_primary,
      (SELECT count(*)::int FROM pg_constraint WHERE conrelid='mdm_sync_run'::regclass AND contype='c') AS run_checks,
      (SELECT indisunique FROM pg_index WHERE indexrelid='mdm_inventory_one_geops_device'::regclass) AS unique_link,
      (SELECT pg_get_indexdef('mdm_inventory_one_geops_device'::regclass)) AS unique_definition,
      (SELECT pg_get_indexdef('mdm_inventory_customer'::regclass)) AS customer_definition`);
    const row = constraints.rows[0];
    if (
      row?.device_primary !== 1 ||
      row.device_foreign !== 1 ||
      row.device_checks !== 1 ||
      row.run_primary !== 1 ||
      row.run_checks !== 1 ||
      row.unique_link !== true ||
      !row.unique_definition.includes('geops_device_id IS NOT NULL') ||
      !row.customer_definition.includes('region, customer_id, mdm_device_id')
    )
      throw new Error('MDM inventory constraints mismatch');
  }
  const outcome = await db.query<{ definition: string }>(
    `SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint
     WHERE conrelid=to_regclass('mdm_sync_run') AND conname='mdm_sync_run_outcome_check'`,
  );
  if (
    state >= 18 &&
    (outcome.rowCount !== 1 || outcome.rows[0]?.definition.includes('PARTIAL') !== state >= 19)
  )
    throw new Error('MDM sync outcome constraint mismatch');
  if (state >= 19) {
    const controls = await db.query<{
      connection_primary: number;
      connection_checks: number;
      login_primary: number;
    }>(
      `SELECT
       (SELECT count(*)::int FROM pg_constraint WHERE conrelid='mdm_connection_control'::regclass AND contype='p') AS connection_primary,
       (SELECT count(*)::int FROM pg_constraint WHERE conrelid='mdm_connection_control'::regclass AND contype='c') AS connection_checks,
       (SELECT count(*)::int FROM pg_constraint WHERE conrelid='admin_login_limit'::regclass AND contype='p') AS login_primary`,
    );
    if (
      controls.rows[0]?.connection_primary !== 1 ||
      controls.rows[0].connection_checks !== 4 ||
      controls.rows[0].login_primary !== 1
    )
      throw new Error('MDM security constraints mismatch');
  }
  if (state >= 22) {
    const oauth = await db.query<{
      foreign_keys: number;
      checks: number;
      unique_definition: string;
    }>(`SELECT
      (SELECT count(*)::int FROM pg_constraint WHERE conrelid='mdm_oauth_pending'::regclass
        AND contype='f') AS foreign_keys,
      (SELECT count(*)::int FROM pg_constraint WHERE conrelid='mdm_oauth_pending'::regclass
        AND contype='c') AS checks,
      pg_get_indexdef('mdm_oauth_one_pending_tenant'::regclass) AS unique_definition`);
    const row = oauth.rows[0];
    if (
      row?.foreign_keys !== 2 ||
      row.checks !== 4 ||
      !row.unique_definition.includes('UNIQUE INDEX') ||
      !row.unique_definition.includes('consumed_at IS NULL')
    )
      throw new Error('MDM OAuth pending structure mismatch');
  }
  if (state >= 26) {
    const overlap = await db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM pg_constraint
       WHERE conrelid='route_assignment'::regclass
         AND conname='route_assignment_agent_no_overlap' AND contype='x'`,
    );
    if (overlap.rows[0]?.n !== 1) throw new Error('Assignment overlap protection missing');
  }
  if (state >= 28) {
    const links = await db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM pg_constraint
       WHERE conrelid='agent_device_link'::regclass
         AND conname IN ('agent_device_no_device_overlap','agent_device_no_agent_overlap')
         AND contype='x'`,
    );
    if (links.rows[0]?.n !== 2) throw new Error('Agent-device overlap protection missing');
  }
  if (state >= 29) {
    const owner = await db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM pg_trigger
       WHERE tgname IN ('gps_position_owner','gps_session_event_owner','gps_effective_owner')
         AND NOT tgisinternal`,
    );
    if (owner.rows[0]?.n !== 3) throw new Error('GEOPS GPS owner guards missing');
  }
  if (state >= 30) {
    const continuity = await db.query<{ definition: string; guard: number }>(
      `SELECT pg_get_indexdef('gps_continuity_alert_one_open'::regclass) AS definition,
         (SELECT count(*)::int FROM pg_trigger WHERE tgname='gps_continuity_owner'
          AND NOT tgisinternal) AS guard`,
    );
    if (
      !continuity.rows[0]?.definition.includes('NULLS NOT DISTINCT') ||
      continuity.rows[0].guard !== 1
    )
      throw new Error('GEOPS continuity owner or uniqueness guard missing');
  }
  if (state >= 31) {
    const structure = await db.query<{ overlaps: number; guard: number; identities: number }>(
      `SELECT
         (SELECT count(*)::int FROM pg_constraint
          WHERE conrelid='agent_responsibility'::regclass
            AND conname='agent_responsibility_no_overlap' AND contype='x') AS overlaps,
         (SELECT count(*)::int FROM pg_trigger
          WHERE tgname='agent_responsibility_no_history_change' AND NOT tgisinternal) AS guard,
         (SELECT count(*)::int FROM pg_constraint
          WHERE conrelid='agent_operational_identity'::regclass
            AND contype='u') AS identities`,
    );
    if (
      structure.rows[0]?.overlaps !== 1 ||
      structure.rows[0].guard !== 1 ||
      structure.rows[0].identities < 2
    )
      throw new Error('B31 identity or responsibility guards missing');
  }
  if (state >= 32) {
    const result = await db.query<{
      policy_check: string | null;
      invitation_check: string | null;
      authorization_keys: number;
      active_index: string | null;
    }>(`SELECT
      (SELECT pg_get_constraintdef(oid) FROM pg_constraint
       WHERE conrelid='gps_policy_revision'::regclass
         AND conname='gps_policy_revision_time_mode_check' AND contype='c') AS policy_check,
      (SELECT pg_get_constraintdef(oid) FROM pg_constraint
       WHERE conrelid='device_invitation'::regclass
         AND conname='device_invitation_expiry_mode_check' AND contype='c') AS invitation_check,
      (SELECT count(*)::int FROM pg_constraint
       WHERE conrelid='gps_mdm_continuous_authorization'::regclass
         AND contype IN ('p','f','u')) AS authorization_keys,
      pg_get_indexdef('gps_mdm_continuous_one_active_device'::regclass) AS active_index`);
    const row = result.rows[0];
    if (
      !row?.policy_check?.includes('mdm_continuous') ||
      !row.policy_check.includes('00:00:00') ||
      !row.invitation_check?.includes('managed_configuration') ||
      !row.invitation_check.includes('24:00:00') ||
      row.authorization_keys !== 6 ||
      !row.active_index?.includes('UNIQUE INDEX') ||
      !row.active_index.includes('revoked_at IS NULL')
    )
      throw new Error('B32 continuous capture guards missing');
  }
  if (state >= 33) {
    const result = await db.query<{
      scope: string;
      activated_at: Date | null;
      coverage_min_fraction: string | null;
      non_compliance_enabled: string | null;
      immutable_guard: number;
    }>(`SELECT r.scope,r.activated_at,
      r.parameters->>'coverage_min_fraction' AS coverage_min_fraction,
      r.parameters->>'non_compliance_enabled' AS non_compliance_enabled,
      (SELECT count(*)::int FROM pg_trigger WHERE
       tgname='visit_evaluation_outside_interval_no_change' AND NOT tgisinternal)
       AS immutable_guard
      FROM visit_algorithm_revision r WHERE r.algorithm_id='dwell-pair-v1' AND r.revision=3`);
    const row = result.rows[0];
    if (
      result.rowCount !== 1 ||
      row?.scope !== 'TECHNICAL_ONLY' ||
      row.activated_at !== null ||
      row.coverage_min_fraction !== null ||
      row.non_compliance_enabled !== 'false' ||
      row.immutable_guard !== 1
    )
      throw new Error('B32 visit coverage guards or technical-only revision differ');
  }
  if (state >= 35) {
    const guards = await db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM pg_trigger WHERE tgname IN (
        'gps_no_decommissioned_ownership_grant','gps_no_decommissioned_policy_assignment',
        'gps_no_decommissioned_group_member','gps_no_decommissioned_continuous_authorization',
        'gps_no_decommissioned_agent_link','gps_no_decommissioned_effective_assignment',
        'gps_no_decommissioned_installation','gps_no_decommissioned_schedule')
        AND NOT tgisinternal`,
    );
    if (guards.rows[0]?.n !== 8) throw new Error('B32 decommission guards missing');
  }
  if (state >= 36) {
    const catalog = await db.query<{ revision_rows: number; revision_triggers: number }>(
      `SELECT (SELECT count(*)::int FROM catalog_revision WHERE singleton=true) AS revision_rows,
        (SELECT count(*)::int FROM pg_trigger WHERE tgname IN
          ('kmz_client_revision','kmz_site_revision') AND NOT tgisinternal) AS revision_triggers`,
    );
    if (catalog.rows[0]?.revision_rows !== 1 || catalog.rows[0].revision_triggers !== 2)
      throw new Error('KMZ catalog revision guards missing');
  }
  if (state >= 38) {
    const review = await db.query<{ client_fk: number; site_fk: number }>(
      `SELECT
        count(*) FILTER (WHERE pg_get_constraintdef(oid) LIKE '%REFERENCES client(%')::int AS client_fk,
        count(*) FILTER (WHERE pg_get_constraintdef(oid) LIKE '%REFERENCES client_site(%')::int AS site_fk
       FROM pg_constraint WHERE conrelid='kmz_review_record'::regclass AND contype='f'`,
    );
    if (review.rows[0]?.client_fk !== 1 || review.rows[0].site_fk !== 1)
      throw new Error('KMZ review targets do not use canonical catalog');
  }
  if (state >= 40) {
    const retention = await db.query<{ definition: string | null }>(
      "SELECT pg_get_indexdef(to_regclass('kmz_import_session_retention')) AS definition",
    );
    if (!retention.rows[0]?.definition?.includes('purged_at IS NULL'))
      throw new Error('KMZ retention index missing');
  }
  if (state >= 41) {
    const diagnostic = await db.query<{ immutable: number; unique_sequence: number }>(
      `SELECT
       (SELECT count(*)::int FROM pg_trigger WHERE tgrelid='device_diagnostic_snapshot'::regclass
         AND tgname='device_diagnostic_no_change' AND NOT tgisinternal) AS immutable,
       (SELECT count(*)::int FROM pg_constraint WHERE conrelid='device_diagnostic_snapshot'::regclass
         AND contype='u' AND pg_get_constraintdef(oid) LIKE '%installation_id, boot_id, sequence%') AS unique_sequence`,
    );
    if (diagnostic.rows[0]?.immutable !== 1 || diagnostic.rows[0].unique_sequence !== 1)
      throw new Error('Diagnostic immutability or idempotency guard missing');
  }
  if (state >= 42) {
    const workflow = await db.query<{ immutable: number; unique_request: number }>(
      `SELECT
       (SELECT count(*)::int FROM pg_trigger WHERE tgrelid='mdm_remediation_event'::regclass
         AND tgname='mdm_remediation_event_no_change' AND NOT tgisinternal) AS immutable,
       (SELECT count(*)::int FROM pg_constraint WHERE conrelid='mdm_remediation_request'::regclass
         AND contype='u' AND pg_get_constraintdef(oid) LIKE '%requested_by, idempotency_key%') AS unique_request`,
    );
    if (workflow.rows[0]?.immutable !== 1 || workflow.rows[0].unique_request !== 1)
      throw new Error('MDM remediation guards missing');
  }
  if (state >= 43) {
    const guards = await db.query<{ scope: boolean; overlap: boolean; immutable: number }>(
      `SELECT
       EXISTS(SELECT FROM pg_constraint WHERE conrelid='commercial_extra_visit_current'::regclass
         AND contype='f' AND convalidated AND pg_get_constraintdef(oid) LIKE
         'FOREIGN KEY (tenant_id, agent_id, local_date, site_id, evaluation_id)%') AS scope,
       EXISTS(SELECT FROM pg_constraint WHERE conrelid='commercial_workday_window'::regclass
         AND contype='x' AND conname='commercial_workday_no_overlap') AS overlap,
       (SELECT count(*)::int FROM pg_trigger WHERE
         (tgrelid,tgname) IN (
           ('commercial_extra_visit_evaluation'::regclass,'commercial_extra_visit_no_change'),
           ('commercial_extra_visit_interval'::regclass,'commercial_extra_visit_interval_no_change')
         ) AND tgfoid='visit_evaluation_immutable()'::regprocedure
         AND tgenabled IN ('O','A') AND NOT tgisinternal) AS immutable`,
    );
    if (
      guards.rows[0]?.scope !== true ||
      !guards.rows[0]?.overlap ||
      guards.rows[0]?.immutable !== 2
    )
      throw new Error('Commercial evidence guards missing');
  }
  if (state >= 44) {
    const queue = await db.query<{ key: boolean; seller: boolean; indexes: number }>(
      `SELECT
       EXISTS(SELECT FROM pg_constraint WHERE conrelid='commercial_extra_visit_job'::regclass
         AND contype='p' AND pg_get_constraintdef(oid)='PRIMARY KEY (tenant_id, agent_id, local_date)') AS key,
       EXISTS(SELECT FROM pg_constraint WHERE conrelid='commercial_extra_visit_job'::regclass
         AND contype='f' AND convalidated AND pg_get_constraintdef(oid) LIKE
         'FOREIGN KEY (tenant_id, agent_id) REFERENCES agent%') AS seller,
       (SELECT count(*)::int FROM pg_index WHERE indisvalid AND indisready AND (
         (indexrelid='position_event_commercial_pending'::regclass AND
           pg_get_expr(indpred,indrelid)='(commercial_scan_at IS NULL)') OR
         (indexrelid='commercial_extra_visit_job_pending'::regclass AND
           pg_get_expr(indpred,indrelid) LIKE '%PENDING%') OR
         (indexrelid='commercial_extra_visit_job_running'::regclass AND
           pg_get_expr(indpred,indrelid) LIKE '%RUNNING%')
       )) AS indexes`,
    );
    if (queue.rows[0]?.key !== true || !queue.rows[0]?.seller || queue.rows[0]?.indexes !== 3)
      throw new Error('Commercial queue guards missing');
  }
  return state;
}

async function identityFingerprint(db: PoolClient, baseline: SchemaVersion): Promise<string> {
  // These table names are fixed source constants. Values are hashed in memory and never logged.
  const tables = [
    'admin_user',
    'admin_session',
    'device_session',
    'admin_permission',
    'gps_data_tenant_access',
    'gps_health_tenant_access',
    'recovery_custodian',
    'geops_device',
    'mdm_binding',
    'device_key',
    'device_invitation',
    'enrollment_claim',
    ...(baseline >= 15
      ? ['geops_operating_tenant', 'admin_user_invitation', 'admin_access_change']
      : []),
    ...(baseline >= 16 ? ['gps_continuity_threshold', 'gps_continuity_alert'] : []),
    ...(baseline >= 17 ? ['gps_continuity_read_quota'] : []),
    ...(baseline >= 18 ? ['mdm_inventory_device', 'mdm_sync_run'] : []),
    ...(baseline >= 19 ? ['mdm_connection_control', 'admin_login_limit'] : []),
    ...(baseline >= 20 ? ['gps_mixed_batch_receipt'] : []),
    ...(baseline >= 24 ? ['client', 'client_site', 'client_geofence_revision'] : []),
    ...(baseline >= 25
      ? ['route_template', 'route_draft_stop', 'route_revision', 'route_stop_revision']
      : []),
    ...(baseline >= 26 ? ['agent', 'route_assignment', 'assignment_visit'] : []),
    ...(baseline >= 33 ? ['visit_algorithm_revision', 'visit_evaluation'] : []),
    ...(baseline >= 28 ? ['agent_device_link'] : []),
    ...(baseline >= 31 ? ['agent_operational_identity', 'agent_responsibility'] : []),
    ...(baseline >= 34 ? ['gps_device_ownership', 'gps_device_ownership_history'] : []),
    ...(baseline >= 41 ? ['device_diagnostic_snapshot'] : []),
    ...(baseline >= 42 ? ['mdm_remediation_request', 'mdm_remediation_event'] : []),
    ...(baseline >= 43
      ? [
          'commercial_workday_window',
          'commercial_extra_visit_evaluation',
          'commercial_extra_visit_current',
          'commercial_extra_visit_interval',
        ]
      : []),
    ...(baseline >= 44 ? ['commercial_extra_visit_job'] : []),
  ];
  const digest = createHash('sha256');
  for (const table of tables) {
    digest.update(`${table}\n`);
    // 0017 adds this column to existing alerts. Compare the exact 0016 row shape
    // across the migration while still rejecting changes to every prior value.
    const projection =
      table === 'gps_continuity_alert' && baseline === 16
        ? "(to_jsonb(t) - 'evaluated_at')"
        : 'to_jsonb(t)';
    const rows = await db.query<{ value: string }>(
      `SELECT ${projection}::text AS value FROM ${table} t ORDER BY ${projection}::text`,
    );
    for (const row of rows.rows) digest.update(`${row.value}\n`);
  }
  return digest.digest('hex');
}

async function authorize(db: PoolClient, auth: MaintenanceRecoveryAuthorization): Promise<void> {
  const admin = email(auth.adminEmail);
  const custodians = auth.custodians.map((item) => email(item.email));
  if (
    !TARGET.test(auth.target) ||
    !UUID.test(auth.epoch) ||
    !UUID.test(auth.requestId) ||
    !auth.compatibleReleaseConfirmed ||
    auth.reason.trim().length < 8 ||
    auth.reason.length > 240 ||
    custodians[0] === custodians[1] ||
    custodians.includes(admin)
  )
    throw new Error('Explicit recovery authorization required');
  const previous = await db.query(
    "SELECT 1 FROM audit_event WHERE correlation_id=$1 AND action LIKE 'maintenance.recovery.%' LIMIT 1",
    [auth.requestId],
  );
  if (previous.rowCount) throw new Error('Recovery request replay');
  const principal = (
    await db.query<{ password_hash: string }>(
      "SELECT password_hash FROM admin_user WHERE email_normalized=$1 AND state='ACTIVE' FOR SHARE",
      [admin],
    )
  ).rows[0];
  if (
    !principal ||
    !auth.adminPassword ||
    !(await argon2.verify(principal.password_hash, auth.adminPassword))
  )
    throw new Error('Recovery authorization denied');
  for (const custodianEmail of [...custodians].sort()) {
    const actor = (
      await db.query<{ password_hash: string }>(
        "SELECT password_hash FROM recovery_custodian WHERE email_normalized=$1 AND state='ACTIVE' FOR SHARE",
        [custodianEmail],
      )
    ).rows[0];
    const password = auth.custodians.find((item) => email(item.email) === custodianEmail)?.password;
    if (!actor || !password || !(await argon2.verify(actor.password_hash, password)))
      throw new Error('Recovery authorization denied');
  }
}

async function audit(
  db: PoolClient,
  auth: MaintenanceRecoveryAuthorization,
  action: string,
  state: number,
  outcome: 'success' | 'rejected' = 'success',
) {
  await db.query(
    "INSERT INTO audit_event(id,actor_type,action,outcome,correlation_id,metadata_redacted) VALUES($1,'SYSTEM',$2,$3,$4,$5::jsonb)",
    [
      randomUUID(),
      action,
      outcome,
      auth.requestId,
      JSON.stringify({ target: auth.target, schema: state, reason: auth.reason.trim() }),
    ],
  );
}

/** Forward-only, supervised recovery. A restored database or missing marker is never repaired here. */
export async function recoverMaintenance(
  pool: Pool,
  path: string,
  auth: MaintenanceRecoveryAuthorization,
  onStage?: (
    stage: 'authorized' | 'before_commit' | 'migrated' | 'audited',
    migration?: string,
  ) => Promise<void>,
): Promise<SchemaVersion> {
  const db = await pool.connect();
  let locked = false;
  try {
    await db.query('SELECT pg_advisory_lock(350021)');
    locked = true;
    const catalog = await recoveryCatalog();
    await checkIdentity(db, path, auth);
    const before = await schemaState(db, catalog);
    const identities = await identityFingerprint(db, before);
    await db.query('BEGIN');
    try {
      await authorize(db, auth);
      await audit(db, auth, 'maintenance.recovery.authorized', before);
      await db.query('COMMIT');
    } catch (error) {
      await db.query('ROLLBACK');
      throw error;
    }
    await onStage?.('authorized');
    for (let next = before + 1; next <= RECOVERY_TARGET_SCHEMA; next++) {
      const migration = catalog[next - 1];
      if (!migration) throw new Error('Recovery migration missing');
      await db.query('BEGIN');
      try {
        await db.query('SELECT pg_advisory_xact_lock(350001)');
        await checkIdentity(db, path, auth);
        if ((await schemaState(db, catalog)) !== next - 1)
          throw new Error('Migration state changed');
        await db.query(migration.sql);
        await db.query('INSERT INTO geops_schema_migrations(version,checksum) VALUES($1,$2)', [
          migration.version,
          migration.checksum,
        ]);
        if ((await schemaState(db, catalog)) !== next)
          throw new Error('Migration structure incomplete');
        await onStage?.('before_commit', migration.version);
        await db.query('COMMIT');
      } catch (error) {
        await db.query('ROLLBACK');
        await audit(db, auth, 'maintenance.recovery.migration_failed', next, 'rejected').catch(
          () => {},
        );
        throw error;
      }
      await onStage?.('migrated', migration.version);
      await checkIdentity(db, path, auth);
      if (identities !== (await identityFingerprint(db, before)))
        throw new Error('Identity or permission inventory changed during recovery');
    }
    await checkIdentity(db, path, auth);
    if ((await schemaState(db, catalog)) !== RECOVERY_TARGET_SCHEMA)
      throw new Error(`Schema ${RECOVERY_TARGET_SCHEMA} not committed`);
    if (identities !== (await identityFingerprint(db, before)))
      throw new Error('Identity or permission inventory changed during recovery');
    await db.query('BEGIN');
    try {
      await audit(db, auth, 'maintenance.recovery.validated', RECOVERY_TARGET_SCHEMA);
      await db.query('COMMIT');
    } catch (error) {
      await db.query('ROLLBACK');
      throw error;
    }
    await onStage?.('audited');
    const gate = await checkIdentity(db, path, auth);
    if (
      (await schemaState(db, catalog)) !== RECOVERY_TARGET_SCHEMA ||
      identities !== (await identityFingerprint(db, before))
    )
      throw new Error('Final maintenance integrity check failed');
    await recordGateEvent(path, 'maintenance.recovery.open', auth.epoch);
    await writeGate(path, { version: 1, phase: 'open', epoch: auth.epoch, nonce: gate.nonce });
    return before;
  } finally {
    if (locked) await db.query('SELECT pg_advisory_unlock(350021)').catch(() => {});
    db.release();
  }
}
