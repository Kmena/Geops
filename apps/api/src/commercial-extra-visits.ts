import { createHash, randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { ApiError } from './errors.js';
import { appendAudit } from './audit/index.js';
import {
  evaluateDwell,
  validateDwellParameters,
  type DwellSample,
  type DwellInterval,
} from './visit-dwell-engine.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const bad = () => new ApiError(422, 'invalid_request', 'Invalid request');
const validId = (value: unknown): string => {
  if (typeof value !== 'string' || !UUID.test(value)) throw bad();
  return value;
};
const validInstant = (value: unknown): string => {
  if (typeof value !== 'string' || !ISO.test(value) || !Number.isFinite(Date.parse(value)))
    throw bad();
  return new Date(value).toISOString();
};
const validDate = (value: unknown): string => {
  if (
    typeof value !== 'string' ||
    !DATE.test(value) ||
    new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) !== value
  )
    throw bad();
  return value;
};
const reason = (value: unknown): string => {
  if (typeof value !== 'string' || value.trim().length < 8 || value.trim().length > 240)
    throw bad();
  return value.trim();
};
const iso = (value: unknown) => (value instanceof Date ? value.toISOString() : String(value));
const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

interface Workday {
  id: string;
  agent_id: string;
  local_date: string;
  time_zone: string;
  starts_at: Date;
  ends_at: Date;
}
interface Candidate {
  site_id: string;
  client_id: string;
  revision: number;
  radius_m: string;
}
interface PairRow {
  site_id: string;
  device_id: string;
  event_id: string;
  session_id: string;
  link_id: string;
  capture_anchor_id: string;
  boot_id: string;
  captured_at: Date;
  received_at: Date;
  payload_digest: Buffer;
  accuracy_m: number;
  quality_state: string;
  distance_m: number;
  move_distance_m: number | null;
}
interface Outcome {
  candidate: Candidate;
  status: 'COMPLETED' | 'INCOMPLETE' | 'INSUFFICIENT_EVIDENCE' | 'AMBIGUOUS';
  creditedS: number;
  first: string | null;
  last: string | null;
  sampleCount: number;
  intervals: DwellInterval[];
  watermark: string | null;
  devices: string[];
  sourceDigest: string;
}

export class CommercialExtraVisitService {
  constructor(
    private readonly pool: Pool,
    private readonly now: () => Date = () => new Date(),
  ) {}

  private async tenant(db: PoolClient, actor: string, permission: string): Promise<string> {
    const rows = await db.query<{ tenant_id: string }>(
      `SELECT t.tenant_id FROM geops_operating_tenant t
       JOIN admin_user u ON u.id=$1 AND u.state='ACTIVE'
       JOIN gps_data_tenant_access a ON a.admin_id=u.id AND a.tenant_id=t.tenant_id AND a.revoked_at IS NULL
       JOIN admin_permission p ON p.admin_id=u.id AND p.permission=$2 AND p.revoked_at IS NULL
       WHERE t.singleton=true`,
      [actor, permission],
    );
    if (!rows.rows[0]) throw new ApiError(403, 'commercial_visit_forbidden', 'Forbidden');
    return rows.rows[0].tenant_id;
  }

  private async queueWorkdayChange(
    db: PoolClient,
    tenant: string,
    agent: string,
    date: string,
    start: string,
    end: string,
    actor: string,
  ): Promise<void> {
    if (
      process.env.GEOPS_COMMERCIAL_AUTO_EVALUATION !== 'lab' ||
      process.env.GEOPS_DATA_MODE !== 'synthetic'
    )
      return;
    const database = (await db.query<{ name: string }>('SELECT current_database() AS name')).rows[0]
      ?.name;
    if (!/^geops_verify_[0-9]+$/.test(database ?? '')) return;
    await db.query(
      `INSERT INTO commercial_extra_visit_job
       (tenant_id,agent_id,local_date,site_ids,dirty_from,dirty_to,requested_by,next_attempt_at)
       VALUES($1,$2,$3,NULL,$4,$5,$6,now())
       ON CONFLICT(tenant_id,agent_id,local_date) DO UPDATE SET
         site_ids=NULL,dirty_from=least(commercial_extra_visit_job.dirty_from,EXCLUDED.dirty_from),
         dirty_to=greatest(commercial_extra_visit_job.dirty_to,EXCLUDED.dirty_to),
         state=CASE WHEN commercial_extra_visit_job.state='RUNNING' THEN 'RUNNING' ELSE 'PENDING' END,
         generation=commercial_extra_visit_job.generation+1,next_attempt_at=now(),
         attempts=0,last_queued_at=now(),last_error_code=NULL`,
      [tenant, agent, date, start, end, actor],
    );
  }

  async createWorkday(actor: string, input: unknown) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw bad();
    const body = input as Record<string, unknown>;
    if (
      Object.keys(body).sort().join(',') !==
      ['agent_id', 'ends_at', 'local_date', 'reason', 'starts_at', 'time_zone'].sort().join(',')
    )
      throw bad();
    const agent = validId(body.agent_id),
      date = validDate(body.local_date);
    const start = validInstant(body.starts_at),
      end = validInstant(body.ends_at);
    const why = reason(body.reason);
    if (Date.parse(end) <= Date.parse(start) || Date.parse(end) - Date.parse(start) > 86_400_000)
      throw bad();
    if (typeof body.time_zone !== 'string' || body.time_zone.length > 80) throw bad();
    let localDate: string;
    try {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: body.time_zone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).formatToParts(new Date(start));
      const part = (name: string) => parts.find((item) => item.type === name)?.value;
      localDate = `${part('year')}-${part('month')}-${part('day')}`;
    } catch {
      throw bad();
    }
    if (localDate !== date) throw bad();
    const db = await this.pool.connect();
    try {
      await db.query('BEGIN');
      const tenant = await this.tenant(db, actor, 'visit.schedule.write');
      const id = randomUUID();
      const inserted = await db.query(
        `INSERT INTO commercial_workday_window
         (id,tenant_id,agent_id,local_date,time_zone,starts_at,ends_at,reason,created_by)
         SELECT $1,$2,a.id,$4,$5,$6,$7,$8,$9 FROM agent a
         WHERE a.tenant_id=$2 AND a.id=$3 AND a.state='ACTIVE'
         RETURNING id,agent_id,local_date,time_zone,starts_at,ends_at,state`,
        [id, tenant, agent, date, body.time_zone, start, end, why, actor],
      );
      if (!inserted.rows[0]) throw new ApiError(404, 'agent_not_found', 'Not found');
      await appendAudit(db, {
        actorType: 'ADMIN',
        actorId: actor,
        action: 'commercial.workday.create',
        outcome: 'success',
        correlationId: randomUUID(),
        metadata: { tenant_id: tenant, agent_id: agent, workday_id: id },
      });
      await this.queueWorkdayChange(db, tenant, agent, date, start, end, actor);
      await db.query('COMMIT');
      return inserted.rows[0];
    } catch (error) {
      await db.query('ROLLBACK');
      if (error && typeof error === 'object' && 'code' in error && error.code === '23P01')
        throw new ApiError(409, 'workday_overlap', 'Conflict');
      throw error;
    } finally {
      db.release();
    }
  }

  async revokeWorkday(actor: string, id: string, input: unknown) {
    validId(id);
    if (
      !input ||
      typeof input !== 'object' ||
      Array.isArray(input) ||
      Object.keys(input).join(',') !== 'reason'
    )
      throw bad();
    const why = reason((input as { reason: unknown }).reason);
    const db = await this.pool.connect();
    try {
      await db.query('BEGIN');
      const tenant = await this.tenant(db, actor, 'visit.schedule.write');
      const rows = await db.query(
        `UPDATE commercial_workday_window SET state='REVOKED',revoked_by=$3,revoked_at=now(),revoke_reason=$4
         WHERE tenant_id=$1 AND id=$2 AND state='ACTIVE'
         RETURNING id,state,agent_id,local_date::text,starts_at,ends_at`,
        [tenant, id, actor, why],
      );
      if (!rows.rows[0]) throw new ApiError(404, 'workday_not_found', 'Not found');
      await appendAudit(db, {
        actorType: 'ADMIN',
        actorId: actor,
        action: 'commercial.workday.revoke',
        outcome: 'success',
        correlationId: randomUUID(),
        metadata: { tenant_id: tenant, workday_id: id },
      });
      const changed = rows.rows[0];
      await this.queueWorkdayChange(
        db,
        tenant,
        changed.agent_id,
        changed.local_date,
        iso(changed.starts_at),
        iso(changed.ends_at),
        actor,
      );
      await db.query('COMMIT');
      return rows.rows[0];
    } catch (error) {
      await db.query('ROLLBACK');
      throw error;
    } finally {
      db.release();
    }
  }

  async listWorkdays(actor: string, agentId: string, localDate: string) {
    const agent = validId(agentId),
      date = validDate(localDate);
    const db = await this.pool.connect();
    try {
      const tenant = await this.tenant(db, actor, 'visit.schedule.read');
      const rows = await db.query(
        `SELECT id,agent_id,local_date,time_zone,starts_at,ends_at,state,created_at,revoked_at
         FROM commercial_workday_window WHERE tenant_id=$1 AND agent_id=$2 AND local_date=$3
         ORDER BY starts_at,id`,
        [tenant, agent, date],
      );
      return { items: rows.rows };
    } finally {
      db.release();
    }
  }

  async recompute(actor: string, input: unknown, affectedSiteIds?: string[]) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw bad();
    const body = input as Record<string, unknown>;
    if (Object.keys(body).sort().join(',') !== 'agent_id,local_date,reason') throw bad();
    const agent = validId(body.agent_id),
      date = validDate(body.local_date),
      why = reason(body.reason);
    if (
      affectedSiteIds !== undefined &&
      (!Array.isArray(affectedSiteIds) ||
        affectedSiteIds.length < 1 ||
        affectedSiteIds.length > 200 ||
        affectedSiteIds.some((id) => !UUID.test(id)))
    )
      throw bad();
    const db = await this.pool.connect();
    try {
      await db.query('BEGIN');
      const tenant = await this.tenant(db, actor, 'visit.evaluation.recompute');
      await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
        `${tenant}:${agent}:${date}:extra-visits`,
      ]);
      const windows = (
        await db.query<Workday>(
          `SELECT id,agent_id,local_date,time_zone,starts_at,ends_at
         FROM commercial_workday_window WHERE tenant_id=$1 AND agent_id=$2 AND local_date=$3 AND state='ACTIVE'
         ORDER BY starts_at,id`,
          [tenant, agent, date],
        )
      ).rows;
      const firstWindow = windows[0];
      const lastWindow = windows.at(-1);
      if (!firstWindow || !lastWindow) {
        await db.query(
          `DELETE FROM commercial_extra_visit_current
           WHERE tenant_id=$1 AND agent_id=$2 AND local_date=$3`,
          [tenant, agent, date],
        );
        await db.query('COMMIT');
        return {
          agent_id: agent,
          local_date: date,
          workday_source: 'MISSING',
          created: 0,
          unchanged: 0,
        };
      }
      const minAt = firstWindow.starts_at;
      const maxAt = lastWindow.ends_at;
      const algorithm = (
        await db.query<{ scope: string; parameters: unknown }>(
          `SELECT scope,parameters FROM visit_algorithm_revision
         WHERE algorithm_id='dwell-pair-v1' AND
         ((scope='APPROVED' AND calibration_evidence_ref IS NOT NULL AND activated_at<=now()) OR
          (scope='TECHNICAL_ONLY' AND $1))
         ORDER BY (scope='APPROVED') DESC,revision DESC LIMIT 1`,
          [process.env.GEOPS_DATA_MODE === 'synthetic'],
        )
      ).rows[0];
      if (!algorithm) throw new ApiError(409, 'algorithm_not_approved', 'Conflict');
      if (algorithm.scope === 'TECHNICAL_ONLY') {
        const current = (await db.query<{ name: string }>('SELECT current_database() AS name'))
          .rows[0]?.name;
        if (!/^geops_verify_[0-9]+$/.test(current ?? ''))
          throw new ApiError(409, 'lab_algorithm_disabled', 'Conflict');
      }
      const params = validateDwellParameters(algorithm.parameters);
      const candidates = (
        await db.query<Candidate>(
          `WITH latest AS (
           SELECT DISTINCT ON (g.site_id) g.site_id,g.client_id,g.revision,g.center,g.radius_m,g.state
           FROM client_geofence_revision g WHERE g.tenant_id=$1 ORDER BY g.site_id,g.revision DESC
         )
         SELECT g.site_id,g.client_id,g.revision,g.radius_m
         FROM latest g JOIN client_site s ON s.id=g.site_id AND s.tenant_id=$1 AND s.state='ACTIVE'
         JOIN client c ON c.id=g.client_id AND c.tenant_id=$1 AND c.state='ACTIVE'
         WHERE g.state='ACTIVE'
           AND ($5::uuid[] IS NULL OR g.site_id=ANY($5::uuid[]))
           AND NOT EXISTS (SELECT 1 FROM assignment_visit v JOIN route_assignment a
             ON a.tenant_id=v.tenant_id AND a.id=v.assignment_id
             WHERE v.tenant_id=$1 AND v.site_id=g.site_id AND a.agent_id=$2 AND a.state='PLANNED'
               AND a.starts_at<$4 AND a.ends_at>$3)
           AND EXISTS (SELECT 1 FROM gps_visit_observation p JOIN agent_device_link l
             ON l.tenant_id=p.tenant_id AND l.agent_id=$2 AND l.device_id=p.device_id
             AND l.state<>'REVOKED' AND p.captured_at>=l.valid_from
             AND p.captured_at<coalesce(l.valid_to,'infinity'::timestamptz)
             WHERE p.tenant_id=$1 AND p.captured_at>=$3 AND p.captured_at<$4
               AND ST_DWithin(p.geom,g.center,g.radius_m))
         ORDER BY g.site_id LIMIT 201`,
          [tenant, agent, minAt, maxAt, affectedSiteIds ?? null],
        )
      ).rows;
      if (candidates.length > 200)
        throw new ApiError(422, 'evaluation_candidate_limit', 'Invalid request');
      const candidateIds = candidates.map((item) => item.site_id);
      await db.query(
        `DELETE FROM commercial_extra_visit_current
         WHERE tenant_id=$1 AND agent_id=$2 AND local_date=$3
           AND ($4::uuid[] IS NULL OR site_id=ANY($4::uuid[]))
           AND NOT (site_id=ANY($5::uuid[]))`,
        [tenant, agent, date, affectedSiteIds ?? null, candidateIds],
      );
      if (!candidates.length) {
        await db.query('COMMIT');
        return {
          agent_id: agent,
          local_date: date,
          workday_source: 'AUTHORIZED',
          created: 0,
          unchanged: 0,
        };
      }
      const rows = (
        await db.query<PairRow>(
          `WITH fixes AS (
           SELECT p.*,l.id AS link_id,
             ST_Distance(p.geom,LAG(p.geom) OVER(PARTITION BY p.device_id ORDER BY p.captured_at,p.event_id)) AS move_distance_m
           FROM gps_visit_observation p JOIN agent_device_link l ON l.tenant_id=p.tenant_id
             AND l.agent_id=$2 AND l.device_id=p.device_id AND l.state<>'REVOKED'
             AND p.captured_at>=l.valid_from AND p.captured_at<coalesce(l.valid_to,'infinity'::timestamptz)
           JOIN gps_effective_session e ON e.id=p.session_id AND e.device_id=p.device_id
             AND e.tenant_id=p.tenant_id AND e.assignment_version=p.assignment_version
             AND p.captured_at>=e.started_at AND (e.stopped_at IS NULL OR p.captured_at<e.stopped_at)
           JOIN gps_scheduled_session ss ON ss.id=e.scheduled_session_id AND ss.device_id=p.device_id
             AND ss.assignment_version=p.assignment_version AND p.captured_at>=ss.start_at AND p.captured_at<ss.end_at
           WHERE p.tenant_id=$1 AND p.captured_at>=$3 AND p.captured_at<$4
           ORDER BY p.captured_at,p.event_id LIMIT 5001
         )
         SELECT g.site_id,f.device_id,f.event_id,f.session_id,f.link_id,f.capture_anchor_id,f.boot_id,
           f.captured_at,f.received_at,f.payload_digest,f.accuracy_m,f.quality_state,f.move_distance_m,
           ST_Distance(f.geom,g.center) AS distance_m
         FROM fixes f JOIN client_geofence_revision g ON g.site_id=ANY($5::uuid[])
           AND g.tenant_id=$1 AND g.revision=(SELECT max(revision) FROM client_geofence_revision WHERE site_id=g.site_id)
         ORDER BY g.site_id,f.captured_at,f.event_id`,
          [tenant, agent, minAt, maxAt, candidateIds],
        )
      ).rows;
      if (rows.length > 5000 * candidates.length)
        throw new ApiError(422, 'evaluation_window_limit', 'Invalid request');
      const barriers = (
        await db.query<{ occurred_at: Date }>(
          `SELECT DISTINCT se.occurred_at FROM gps_session_event se
         WHERE se.tenant_id=$1 AND se.occurred_at>=$2 AND se.occurred_at<$3
           AND se.type IN ('INTERRUPTED','STOPPED','RESUMED')
           AND se.session_id=ANY($4::uuid[]) ORDER BY se.occurred_at`,
          [tenant, minAt, maxAt, [...new Set(rows.map((row) => row.session_id))]],
        )
      ).rows.map((row) => row.occurred_at.toISOString());
      const bySite = new Map<string, PairRow[]>();
      for (const row of rows) {
        const siteRows = bySite.get(row.site_id) ?? [];
        siteRows.push(row);
        bySite.set(row.site_id, siteRows);
      }
      const outcomes: Outcome[] = [];
      for (const candidate of candidates) {
        const siteRows = bySite.get(candidate.site_id) ?? [];
        let creditedS = 0,
          sampleCount = 0;
        const intervals: DwellInterval[] = [];
        let first: string | null = null,
          last: string | null = null,
          watermark: string | null = null;
        for (const window of windows) {
          const selected = siteRows.filter(
            (row) => row.captured_at >= window.starts_at && row.captured_at < window.ends_at,
          );
          const samples: DwellSample[] = selected.map((row) => ({
            deviceId: row.device_id,
            eventId: row.event_id,
            sessionId: row.session_id,
            linkId: row.link_id,
            captureAnchorId: row.capture_anchor_id,
            bootId: row.boot_id,
            capturedAt: iso(row.captured_at),
            receivedAt: iso(row.received_at),
            payloadDigest: row.payload_digest.toString('hex'),
            accuracyM: Number(row.accuracy_m),
            distanceM: Number(row.distance_m),
            moveDistanceM: row.move_distance_m === null ? null : Number(row.move_distance_m),
            qualityState: row.quality_state,
          }));
          const result = evaluateDwell({
            samples,
            barriers,
            radiusM: Number(candidate.radius_m),
            requiredS: 600,
            startsAt: iso(window.starts_at),
            endsAt: iso(window.ends_at),
            now: this.now().toISOString(),
            parameters: params,
          });
          creditedS += result.creditedS;
          sampleCount += result.sampleCount;
          intervals.push(...result.intervals);
          if (result.firstQualifiedAt && (!first || result.firstQualifiedAt < first))
            first = result.firstQualifiedAt;
          if (result.lastQualifiedAt && (!last || result.lastQualifiedAt > last))
            last = result.lastQualifiedAt;
          for (const row of selected)
            if (!watermark || iso(row.received_at) > watermark) watermark = iso(row.received_at);
        }
        const devices = [...new Set(intervals.map((interval) => interval.deviceId))].sort();
        outcomes.push({
          candidate,
          status:
            creditedS >= 600 ? 'COMPLETED' : sampleCount ? 'INCOMPLETE' : 'INSUFFICIENT_EVIDENCE',
          creditedS,
          first,
          last,
          sampleCount,
          intervals,
          watermark,
          devices,
          sourceDigest: digest({
            candidate,
            windows: windows.map((item) => [item.id, iso(item.starts_at), iso(item.ends_at)]),
            samples: siteRows
              .filter((row) =>
                windows.some(
                  (window) =>
                    row.captured_at >= window.starts_at && row.captured_at < window.ends_at,
                ),
              )
              .map((row) => [
                row.device_id,
                row.event_id,
                iso(row.captured_at),
                row.payload_digest.toString('hex'),
                row.link_id,
                row.distance_m,
              ]),
            params,
          }),
        });
      }
      // The same credited GPS interval cannot establish two commercial visits.
      const owners = new Map<string, string[]>();
      for (const item of outcomes)
        for (const interval of item.intervals) {
          const key = `${interval.deviceId}:${interval.eventIdA}:${interval.eventIdB}`;
          owners.set(key, [...(owners.get(key) ?? []), item.candidate.site_id]);
        }
      for (const item of outcomes)
        if (
          item.intervals.some(
            (interval) =>
              (owners.get(`${interval.deviceId}:${interval.eventIdA}:${interval.eventIdB}`)
                ?.length ?? 0) > 1,
          )
        )
          item.status = 'AMBIGUOUS';
      const priorRows = (
        await db.query<{
          site_id: string;
          id: string;
          evaluation_no: number;
          source_digest: string;
        }>(
          `SELECT DISTINCT ON (e.site_id) e.site_id,e.id,e.evaluation_no,e.source_digest
           FROM commercial_extra_visit_evaluation e
           WHERE e.tenant_id=$1 AND e.agent_id=$2 AND e.local_date=$3
             AND e.site_id=ANY($4::uuid[])
           ORDER BY e.site_id,e.evaluation_no DESC`,
          [tenant, agent, date, candidateIds],
        )
      ).rows;
      const priorBySite = new Map(priorRows.map((row) => [row.site_id, row]));
      let created = 0,
        unchanged = 0;
      for (const item of outcomes) {
        const prior = priorBySite.get(item.candidate.site_id);
        const finalDigest = digest([
          item.sourceDigest,
          item.status,
          this.now() >= maxAt ? 'FINAL' : 'PROVISIONAL',
        ]);
        if (prior?.source_digest === finalDigest) {
          unchanged++;
          continue;
        }
        const id = randomUUID();
        await db.query(
          `INSERT INTO commercial_extra_visit_evaluation
           (id,tenant_id,agent_id,local_date,site_id,client_id,workday_id,geofence_revision,
            device_ids,evaluation_no,source_digest,status,provisional,credited_s,first_qualified_at,
            last_qualified_at,sample_count,source_watermark,supersedes_id,evaluated_by,evaluation_reason)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)`,
          [
            id,
            tenant,
            agent,
            date,
            item.candidate.site_id,
            item.candidate.client_id,
            firstWindow.id,
            item.candidate.revision,
            item.devices,
            (prior?.evaluation_no ?? 0) + 1,
            finalDigest,
            item.status,
            this.now() < maxAt,
            item.creditedS,
            item.first,
            item.last,
            item.sampleCount,
            item.watermark,
            prior?.id ?? null,
            actor,
            why,
          ],
        );
        for (const [index, interval] of item.intervals.entries())
          await db.query(
            `INSERT INTO commercial_extra_visit_interval
           (evaluation_id,interval_no,device_id,operational_link_id,event_id_a,event_id_b,from_at,to_at,credited_s)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
            [
              id,
              index + 1,
              interval.deviceId,
              interval.linkId,
              interval.eventIdA,
              interval.eventIdB,
              interval.fromAt,
              interval.toAt,
              interval.creditedS,
            ],
          );
        await db.query(
          `INSERT INTO commercial_extra_visit_current(tenant_id,agent_id,local_date,site_id,evaluation_id)
           VALUES($1,$2,$3,$4,$5) ON CONFLICT(tenant_id,agent_id,local_date,site_id)
           DO UPDATE SET evaluation_id=EXCLUDED.evaluation_id`,
          [tenant, agent, date, item.candidate.site_id, id],
        );
        created++;
      }
      await appendAudit(db, {
        actorType: 'ADMIN',
        actorId: actor,
        action: 'commercial.extra_visit.recompute',
        outcome: 'success',
        correlationId: randomUUID(),
        metadata: { tenant_id: tenant, agent_id: agent, local_date: date, created, unchanged },
      });
      await db.query('COMMIT');
      return {
        agent_id: agent,
        local_date: date,
        workday_source: 'AUTHORIZED',
        created,
        unchanged,
        reason: why,
      };
    } catch (error) {
      await db.query('ROLLBACK');
      throw error;
    } finally {
      db.release();
    }
  }

  async listVerified(actor: string, deviceId: string, from: string, to: string) {
    const device = validId(deviceId),
      start = validInstant(from),
      end = validInstant(to);
    if (
      Date.parse(end) <= Date.parse(start) ||
      Date.parse(end) - Date.parse(start) > 32 * 86_400_000
    )
      throw bad();
    const db = await this.pool.connect();
    try {
      const tenant = await this.tenant(db, actor, 'visit.result.read');
      await this.tenant(db, actor, 'visit.device.read');
      const linked = (
        await db.query<{ agent_id: string }>(
          `SELECT DISTINCT agent_id FROM agent_device_link
         WHERE tenant_id=$1 AND device_id=$2 AND state<>'REVOKED'
           AND valid_from<$4 AND coalesce(valid_to,'infinity'::timestamptz)>$3`,
          [tenant, device, start, end],
        )
      ).rows;
      const knownAgent = linked.length === 1 ? (linked[0]?.agent_id ?? null) : null;
      let assignmentState: 'ASSIGNED' | 'NONE' | 'UNKNOWN' = 'UNKNOWN';
      let workdayState: 'AUTHORIZED' | 'MISSING' | 'UNKNOWN' = 'UNKNOWN';
      if (knownAgent) {
        const context = (
          await db.query<{ routes: string; workdays: string }>(
            `SELECT
           (SELECT count(*) FROM route_assignment WHERE tenant_id=$1 AND agent_id=$2
             AND state='PLANNED' AND starts_at<$4 AND ends_at>$3) AS routes,
           (SELECT count(*) FROM commercial_workday_window WHERE tenant_id=$1 AND agent_id=$2
             AND state='ACTIVE' AND starts_at<$4 AND ends_at>$3) AS workdays`,
            [tenant, knownAgent, start, end],
          )
        ).rows[0];
        assignmentState = Number(context?.routes) > 0 ? 'ASSIGNED' : 'NONE';
        workdayState = Number(context?.workdays) > 0 ? 'AUTHORIZED' : 'MISSING';
      }
      const rows = await db.query(
        `SELECT e.id AS evaluation_id,e.agent_id,a.name AS agent_name,e.local_date,e.site_id,
           e.client_id,c.code AS client_code,c.name AS client_name,s.code AS site_code,s.name AS site_name,
           ST_Y(g.center::geometry) AS latitude,ST_X(g.center::geometry) AS longitude,
           g.radius_m,e.geofence_revision,e.status,e.provisional,e.credited_s,e.required_s,
           e.first_qualified_at,e.last_qualified_at,e.evaluated_at,e.source_watermark,
           w.starts_at,w.ends_at,w.time_zone,w.id AS workday_id,e.device_ids
         FROM commercial_extra_visit_current current
         JOIN commercial_extra_visit_evaluation e ON e.id=current.evaluation_id
         JOIN commercial_workday_window w ON w.id=e.workday_id AND w.state='ACTIVE'
         JOIN agent a ON a.id=e.agent_id AND a.tenant_id=e.tenant_id
         JOIN client_site s ON s.id=e.site_id AND s.tenant_id=e.tenant_id AND s.state='ACTIVE'
         JOIN client c ON c.id=e.client_id AND c.tenant_id=e.tenant_id AND c.state='ACTIVE'
         JOIN client_geofence_revision g ON g.site_id=e.site_id AND g.revision=e.geofence_revision
         WHERE e.tenant_id=$1 AND $2::uuid=ANY(e.device_ids) AND e.status='COMPLETED'
           AND w.starts_at<$4 AND w.ends_at>$3
           AND NOT EXISTS (SELECT 1 FROM commercial_extra_visit_interval i
             JOIN agent_device_link l ON l.id=i.operational_link_id
             WHERE i.evaluation_id=e.id AND (l.state='REVOKED' OR i.from_at<l.valid_from
               OR i.to_at>coalesce(l.valid_to,'infinity'::timestamptz)))
           AND NOT EXISTS (SELECT 1 FROM assignment_visit v JOIN route_assignment r
             ON r.tenant_id=v.tenant_id AND r.id=v.assignment_id
             WHERE v.tenant_id=e.tenant_id AND v.site_id=e.site_id AND r.agent_id=e.agent_id
               AND r.state='PLANNED' AND r.starts_at<w.ends_at AND r.ends_at>w.starts_at)
         ORDER BY e.local_date,e.site_id LIMIT 1001`,
        [tenant, device, start, end],
      );
      if (rows.rows.length > 1000)
        throw new ApiError(422, 'extra_visit_range_limit', 'Invalid request');
      return {
        items: rows.rows.map((row) => ({
          ...row,
          local_date: iso(row.local_date).slice(0, 10),
          radius_m: Number(row.radius_m),
          visit_type: 'ADDITIONAL',
          assignment_state: 'NOT_ASSIGNED',
          evidence_state: 'QUALIFIED',
          route_name: null,
          assignment_id: null,
          stop_id: null,
        })),
        total_sites: rows.rows.length,
        agent_id: knownAgent,
        assignment_state: assignmentState,
        workday_state: workdayState,
      };
    } finally {
      db.release();
    }
  }
}
