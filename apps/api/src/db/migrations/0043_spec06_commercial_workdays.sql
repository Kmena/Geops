-- SPEC-06 R2. Commercial authorization is explicit and independent of GPS capture
-- policy and route scheduling. All windows are UTC instants with a civil-date label.
CREATE TABLE commercial_workday_window (
  id uuid PRIMARY KEY,
  tenant_id text NOT NULL,
  agent_id uuid NOT NULL,
  local_date date NOT NULL,
  time_zone text NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  state text NOT NULL DEFAULT 'ACTIVE' CHECK (state IN ('ACTIVE','REVOKED')),
  reason text NOT NULL CHECK (length(trim(reason)) BETWEEN 8 AND 240),
  created_by uuid NOT NULL REFERENCES admin_user(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_by uuid REFERENCES admin_user(id),
  revoked_at timestamptz,
  revoke_reason text,
  FOREIGN KEY (tenant_id,agent_id) REFERENCES agent(tenant_id,id),
  CHECK (starts_at < ends_at AND ends_at-starts_at <= interval '24 hours'),
  CHECK ((state='REVOKED') = (revoked_by IS NOT NULL AND revoked_at IS NOT NULL
    AND length(trim(revoke_reason)) BETWEEN 8 AND 240))
);
CREATE INDEX commercial_workday_agent_date ON commercial_workday_window
  (tenant_id,agent_id,local_date,starts_at) WHERE state='ACTIVE';
ALTER TABLE commercial_workday_window ADD CONSTRAINT commercial_workday_no_overlap
  EXCLUDE USING gist (tenant_id WITH =,agent_id WITH =,
    tstzrange(starts_at,ends_at,'[)') WITH &&) WHERE (state='ACTIVE');
CREATE TRIGGER commercial_workday_zone BEFORE INSERT OR UPDATE ON commercial_workday_window
  FOR EACH ROW EXECUTE FUNCTION gps_validate_revision_zone();

-- One conservative establishment presence per seller, site and commercial date.
-- The immutable history records every changed evaluation, including late GPS.
CREATE TABLE commercial_extra_visit_evaluation (
  id uuid PRIMARY KEY,
  tenant_id text NOT NULL,
  agent_id uuid NOT NULL,
  local_date date NOT NULL,
  site_id uuid NOT NULL,
  client_id uuid NOT NULL,
  workday_id uuid NOT NULL REFERENCES commercial_workday_window(id),
  geofence_revision integer NOT NULL,
  device_ids uuid[] NOT NULL,
  evaluation_no integer NOT NULL CHECK (evaluation_no > 0),
  source_digest text NOT NULL CHECK (source_digest ~ '^[0-9a-f]{64}$'),
  status text NOT NULL CHECK (status IN ('COMPLETED','INCOMPLETE','INSUFFICIENT_EVIDENCE','AMBIGUOUS')),
  provisional boolean NOT NULL,
  credited_s integer NOT NULL CHECK (credited_s >= 0),
  required_s integer NOT NULL DEFAULT 600 CHECK (required_s=600),
  first_qualified_at timestamptz,
  last_qualified_at timestamptz,
  sample_count integer NOT NULL CHECK (sample_count >= 0),
  source_watermark timestamptz,
  evaluated_by uuid NOT NULL REFERENCES admin_user(id),
  evaluation_reason text NOT NULL CHECK (length(trim(evaluation_reason)) BETWEEN 8 AND 240),
  evaluated_at timestamptz NOT NULL DEFAULT now(),
  supersedes_id uuid REFERENCES commercial_extra_visit_evaluation(id),
  FOREIGN KEY (tenant_id,agent_id) REFERENCES agent(tenant_id,id),
  FOREIGN KEY (tenant_id,client_id,site_id) REFERENCES client_site(tenant_id,client_id,id),
  FOREIGN KEY (site_id,geofence_revision) REFERENCES client_geofence_revision(site_id,revision),
  UNIQUE (tenant_id,agent_id,local_date,site_id,evaluation_no),
  UNIQUE (tenant_id,agent_id,local_date,site_id,id)
);
CREATE TABLE commercial_extra_visit_current (
  tenant_id text NOT NULL,
  agent_id uuid NOT NULL,
  local_date date NOT NULL,
  site_id uuid NOT NULL,
  evaluation_id uuid NOT NULL,
  PRIMARY KEY (tenant_id,agent_id,local_date,site_id),
  FOREIGN KEY (tenant_id,agent_id,local_date,site_id,evaluation_id)
    REFERENCES commercial_extra_visit_evaluation(tenant_id,agent_id,local_date,site_id,id)
);
CREATE TABLE commercial_extra_visit_interval (
  evaluation_id uuid NOT NULL REFERENCES commercial_extra_visit_evaluation(id),
  interval_no integer NOT NULL CHECK (interval_no > 0),
  device_id uuid NOT NULL REFERENCES geops_device(id),
  operational_link_id uuid NOT NULL REFERENCES agent_device_link(id),
  event_id_a uuid NOT NULL,
  event_id_b uuid NOT NULL,
  from_at timestamptz NOT NULL,
  to_at timestamptz NOT NULL,
  credited_s integer NOT NULL CHECK (credited_s > 0),
  PRIMARY KEY (evaluation_id,interval_no),
  CHECK (to_at > from_at)
);
CREATE TRIGGER commercial_extra_visit_no_change BEFORE UPDATE OR DELETE
  ON commercial_extra_visit_evaluation FOR EACH ROW EXECUTE FUNCTION visit_evaluation_immutable();
CREATE TRIGGER commercial_extra_visit_interval_no_change BEFORE UPDATE OR DELETE
  ON commercial_extra_visit_interval FOR EACH ROW EXECUTE FUNCTION visit_evaluation_immutable();
