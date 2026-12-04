-- SPEC-06 W5 laboratory queue. GPS ingest and ACK are unchanged.
-- A durable pending marker avoids missing a row committed after a later received_at.
-- The worker is lab-gated; operational services never scan or update this marker.
ALTER TABLE position_event ADD COLUMN commercial_scan_at timestamptz;
CREATE INDEX position_event_commercial_pending
  ON position_event(received_at,device_id,event_id)
  WHERE commercial_scan_at IS NULL;

CREATE TABLE commercial_extra_visit_job (
  tenant_id text NOT NULL,
  agent_id uuid NOT NULL,
  local_date date NOT NULL,
  site_ids uuid[], -- NULL means a rare authorized full reconciliation after a workday change.
  dirty_from timestamptz NOT NULL,
  dirty_to timestamptz NOT NULL,
  requested_by uuid NOT NULL REFERENCES admin_user(id),
  state text NOT NULL DEFAULT 'PENDING' CHECK (state IN ('PENDING','RUNNING','DONE','FAILED')),
  generation bigint NOT NULL DEFAULT 1 CHECK (generation > 0),
  claimed_generation bigint,
  attempt_token uuid,
  lease_until timestamptz,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  first_queued_at timestamptz NOT NULL DEFAULT now(),
  last_queued_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  finished_at timestamptz,
  last_error_code text,
  PRIMARY KEY(tenant_id,agent_id,local_date),
  FOREIGN KEY (tenant_id,agent_id) REFERENCES agent(tenant_id,id),
  CHECK (dirty_to >= dirty_from),
  CHECK (site_ids IS NULL OR cardinality(site_ids) BETWEEN 1 AND 200)
);
CREATE INDEX commercial_extra_visit_job_pending
  ON commercial_extra_visit_job(next_attempt_at,first_queued_at,agent_id)
  WHERE state='PENDING';
CREATE INDEX commercial_extra_visit_job_running
  ON commercial_extra_visit_job(lease_until) WHERE state='RUNNING';
