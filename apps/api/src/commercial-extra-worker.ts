import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { CommercialExtraVisitService } from './commercial-extra-visits.js';

type ScanRow = {
  device_id: string;
  event_id: string;
  received_at: Date;
  captured_at: Date;
};
type MatchRow = {
  tenant_id: string;
  agent_id: string;
  local_date: string;
  requested_by: string;
  site_id: string;
  captured_at: Date;
};
type JobRow = {
  tenant_id: string;
  agent_id: string;
  local_date: string;
  requested_by: string;
  site_ids: string[] | null;
  generation: string;
  attempts: number;
};

export interface CommercialTick {
  scanned: number;
  queued_contexts: number;
  processed: number;
  failed: number;
  pending: number;
  oldest_pending_s: number;
  backpressure: boolean;
}

/** Polls committed GPS evidence; never runs inside the ingestion transaction or ACK. */
export class CommercialExtraWorker {
  constructor(
    private readonly pool: Pool,
    private readonly evaluation = new CommercialExtraVisitService(pool),
    private readonly debounceSeconds = 60,
  ) {
    if (!Number.isInteger(debounceSeconds) || debounceSeconds < 1 || debounceSeconds > 3600)
      throw new Error('commercial_debounce_invalid');
  }

  private async assertLab(): Promise<void> {
    if (
      process.env.GEOPS_COMMERCIAL_AUTO_EVALUATION !== 'lab' ||
      process.env.GEOPS_DATA_MODE !== 'synthetic'
    )
      throw new Error('commercial_worker_lab_gate_closed');
    const row = await this.pool.query<{ name: string }>('SELECT current_database() AS name');
    if (!/^geops_verify_[0-9]+$/.test(row.rows[0]?.name ?? ''))
      throw new Error('commercial_worker_database_gate_closed');
  }

  async scan(limit = 500): Promise<{ scanned: number; queued: number; backpressure: boolean }> {
    await this.assertLab();
    if (!Number.isInteger(limit) || limit < 1 || limit > 1000)
      throw new Error('scan_limit_invalid');
    const db = await this.pool.connect();
    try {
      await db.query('BEGIN');
      const queueSize = await db.query<{ n: string }>(
        "SELECT count(*)::text AS n FROM commercial_extra_visit_job WHERE state IN ('PENDING','RUNNING')",
      );
      if (Number(queueSize.rows[0]?.n ?? 0) >= 1000) {
        await db.query('COMMIT');
        return { scanned: 0, queued: 0, backpressure: true };
      }
      const batch = (
        await db.query<ScanRow>(
          `SELECT device_id,event_id,received_at,captured_at FROM position_event
           WHERE commercial_scan_at IS NULL
           ORDER BY received_at,device_id,event_id LIMIT $1 FOR UPDATE SKIP LOCKED`,
          [limit],
        )
      ).rows;
      if (!batch.length) {
        await db.query('COMMIT');
        return { scanned: 0, queued: 0, backpressure: false };
      }
      const matches = (
        await db.query<MatchRow>(
          `WITH keys AS (
             SELECT * FROM unnest($1::uuid[],$2::uuid[]) AS k(device_id,event_id)
           )
           SELECT p.tenant_id,l.agent_id,w.local_date::text,w.created_by AS requested_by,
             g.site_id,p.captured_at
           FROM keys k JOIN position_event p ON p.device_id=k.device_id AND p.event_id=k.event_id
           JOIN agent_device_link l ON l.tenant_id=p.tenant_id AND l.device_id=p.device_id
             AND l.state<>'REVOKED' AND p.captured_at>=l.valid_from
             AND p.captured_at<coalesce(l.valid_to,'infinity'::timestamptz)
           JOIN commercial_workday_window w ON w.tenant_id=p.tenant_id AND w.agent_id=l.agent_id
             AND w.state='ACTIVE' AND p.captured_at>=w.starts_at AND p.captured_at<w.ends_at
           JOIN client_geofence_revision g ON g.tenant_id=p.tenant_id
             AND ST_DWithin(g.center,p.geom,100000)
             AND ST_DWithin(g.center,p.geom,g.radius_m)
             AND g.revision=(SELECT max(revision) FROM client_geofence_revision
               WHERE site_id=g.site_id)
             AND g.state='ACTIVE'
           JOIN client_site s ON s.tenant_id=p.tenant_id AND s.id=g.site_id AND s.state='ACTIVE'
           JOIN client c ON c.tenant_id=p.tenant_id AND c.id=s.client_id AND c.state='ACTIVE'
           WHERE NOT EXISTS (SELECT 1 FROM assignment_visit v JOIN route_assignment a
             ON a.tenant_id=v.tenant_id AND a.id=v.assignment_id
             WHERE v.tenant_id=p.tenant_id AND v.site_id=g.site_id AND a.agent_id=l.agent_id
               AND a.state='PLANNED' AND a.starts_at<w.ends_at AND a.ends_at>w.starts_at)`,
          [batch.map((row) => row.device_id), batch.map((row) => row.event_id)],
        )
      ).rows;
      const contexts = new Map<
        string,
        {
          tenant: string;
          agent: string;
          date: string;
          actor: string;
          sites: Set<string>;
          from: Date;
          to: Date;
        }
      >();
      for (const row of matches) {
        const key = `${row.tenant_id}:${row.agent_id}:${row.local_date}`;
        const item = contexts.get(key) ?? {
          tenant: row.tenant_id,
          agent: row.agent_id,
          date: row.local_date,
          actor: row.requested_by,
          sites: new Set<string>(),
          from: row.captured_at,
          to: row.captured_at,
        };
        item.sites.add(row.site_id);
        if (row.captured_at < item.from) item.from = row.captured_at;
        if (row.captured_at > item.to) item.to = row.captured_at;
        contexts.set(key, item);
      }
      for (const item of contexts.values()) {
        if (item.sites.size > 200) throw new Error('commercial_scan_candidate_limit');
        await db.query(
          `INSERT INTO commercial_extra_visit_job
           (tenant_id,agent_id,local_date,site_ids,dirty_from,dirty_to,requested_by,next_attempt_at)
           VALUES($1,$2,$3,$4,$5,$6,$7,now()+make_interval(secs=>$8))
           ON CONFLICT(tenant_id,agent_id,local_date) DO UPDATE SET
             site_ids=CASE WHEN commercial_extra_visit_job.state IN ('DONE','FAILED')
               THEN EXCLUDED.site_ids
               WHEN commercial_extra_visit_job.site_ids IS NULL THEN NULL
               ELSE ARRAY(SELECT DISTINCT unnest(commercial_extra_visit_job.site_ids || EXCLUDED.site_ids)) END,
             dirty_from=least(commercial_extra_visit_job.dirty_from,EXCLUDED.dirty_from),
             dirty_to=greatest(commercial_extra_visit_job.dirty_to,EXCLUDED.dirty_to),
             state=CASE WHEN commercial_extra_visit_job.state='RUNNING' THEN 'RUNNING' ELSE 'PENDING' END,
             generation=commercial_extra_visit_job.generation+1,
             next_attempt_at=CASE WHEN commercial_extra_visit_job.state='PENDING'
               THEN least(commercial_extra_visit_job.next_attempt_at,EXCLUDED.next_attempt_at)
               ELSE EXCLUDED.next_attempt_at END,
             attempts=CASE WHEN commercial_extra_visit_job.state='FAILED' THEN 0
               ELSE commercial_extra_visit_job.attempts END,
             last_queued_at=now(),last_error_code=NULL`,
          [
            item.tenant,
            item.agent,
            item.date,
            [...item.sites],
            item.from,
            item.to,
            item.actor,
            this.debounceSeconds,
          ],
        );
      }
      await db.query(
        `UPDATE position_event p SET commercial_scan_at=now()
         FROM unnest($1::uuid[],$2::uuid[]) AS k(device_id,event_id)
         WHERE p.device_id=k.device_id AND p.event_id=k.event_id AND p.commercial_scan_at IS NULL`,
        [batch.map((row) => row.device_id), batch.map((row) => row.event_id)],
      );
      await db.query('COMMIT');
      return { scanned: batch.length, queued: contexts.size, backpressure: false };
    } catch (error) {
      await db.query('ROLLBACK');
      throw error;
    } finally {
      db.release();
    }
  }

  async processNext(): Promise<'DONE' | 'FAILED' | null> {
    await this.assertLab();
    const db = await this.pool.connect();
    const token = randomUUID();
    let job: JobRow | undefined;
    try {
      await db.query('BEGIN');
      await db.query(
        `UPDATE commercial_extra_visit_job SET state='PENDING',attempt_token=NULL,
           lease_until=NULL,next_attempt_at=now(),last_error_code='lease_expired'
         WHERE state='RUNNING' AND lease_until<now()`,
      );
      job = (
        await db.query<JobRow>(
          `SELECT tenant_id,agent_id,local_date::text,requested_by,site_ids,generation,attempts
           FROM commercial_extra_visit_job WHERE state='PENDING' AND next_attempt_at<=now()
           ORDER BY first_queued_at,agent_id FOR UPDATE SKIP LOCKED LIMIT 1`,
        )
      ).rows[0];
      if (job) {
        await db.query(
          `UPDATE commercial_extra_visit_job
           SET state='RUNNING',claimed_generation=generation,attempt_token=$4,
             lease_until=now()+interval '15 minutes',started_at=now(),attempts=attempts+1
           WHERE tenant_id=$1 AND agent_id=$2 AND local_date=$3`,
          [job.tenant_id, job.agent_id, job.local_date, token],
        );
      }
      await db.query('COMMIT');
    } catch (error) {
      await db.query('ROLLBACK');
      throw error;
    } finally {
      db.release();
    }
    if (!job) return null;
    try {
      await this.evaluation.recompute(
        job.requested_by,
        {
          agent_id: job.agent_id,
          local_date: job.local_date,
          reason: 'Evaluación comercial automática W5 en laboratorio',
        },
        job.site_ids ?? undefined,
      );
      await this.pool.query(
        `UPDATE commercial_extra_visit_job SET
           state=CASE WHEN generation=claimed_generation THEN 'DONE' ELSE 'PENDING' END,
           next_attempt_at=CASE WHEN generation=claimed_generation THEN next_attempt_at
             ELSE now()+make_interval(secs=>$5) END,
           finished_at=now(),attempt_token=NULL,lease_until=NULL,last_error_code=NULL
         WHERE tenant_id=$1 AND agent_id=$2 AND local_date=$3 AND attempt_token=$4`,
        [job.tenant_id, job.agent_id, job.local_date, token, this.debounceSeconds],
      );
      return 'DONE';
    } catch (error) {
      const code =
        error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
          ? error.code
          : 'commercial_evaluation_failed';
      await this.pool.query(
        `UPDATE commercial_extra_visit_job SET
           state=CASE WHEN attempts>=5 THEN 'FAILED' ELSE 'PENDING' END,
           next_attempt_at=now()+make_interval(secs=>least(300,10*power(2,attempts)::int)),
           finished_at=now(),attempt_token=NULL,lease_until=NULL,last_error_code=$5
         WHERE tenant_id=$1 AND agent_id=$2 AND local_date=$3 AND attempt_token=$4`,
        [job.tenant_id, job.agent_id, job.local_date, token, code],
      );
      return 'FAILED';
    }
  }

  async tick(): Promise<CommercialTick> {
    const scanned = await this.scan();
    let processed = 0;
    let failed = 0;
    for (let i = 0; i < 10; i++) {
      const result = await this.processNext();
      if (!result) break;
      if (result === 'DONE') processed++;
      else failed++;
    }
    const queue = (
      await this.pool.query<{ pending: string; oldest_s: string }>(
        `SELECT count(*) FILTER(WHERE state='PENDING')::text AS pending,
           coalesce(extract(epoch FROM now()-min(first_queued_at) FILTER(WHERE state='PENDING')),0)::text AS oldest_s
         FROM commercial_extra_visit_job`,
      )
    ).rows[0];
    return {
      scanned: scanned.scanned,
      queued_contexts: scanned.queued,
      processed,
      failed,
      pending: Number(queue?.pending ?? 0),
      oldest_pending_s: Number(queue?.oldest_s ?? 0),
      backpressure: scanned.backpressure,
    };
  }
}
