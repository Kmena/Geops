-- W4-R1: an observed fix can be commercial evidence without becoming a trajectory row.
-- No spatial index: visit queries may build geography on demand from exact doubles.
CREATE TABLE gps_compact_commercial_evidence (
  device_id uuid NOT NULL REFERENCES geops_device(id),
  event_id uuid NOT NULL,
  session_id uuid NOT NULL,
  assignment_version bigint NOT NULL,
  captured_at timestamptz NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  capture_anchor_id uuid NOT NULL REFERENCES gps_policy_delivery(capture_anchor_id),
  boot_id uuid NOT NULL,
  anchor_elapsed_realtime_ms bigint NOT NULL,
  elapsed_realtime_ms bigint NOT NULL,
  latitude double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  accuracy_m double precision NOT NULL CHECK (accuracy_m > 0 AND accuracy_m <= 10000),
  payload_digest bytea NOT NULL,
  quality_state text NOT NULL,
  tenant_id text NOT NULL,
  mdm_binding_id uuid,
  installation_id uuid NOT NULL,
  time_evidence text NOT NULL CHECK (time_evidence IN ('SERVER_ANCHORED_V1','DEVICE_CLOCK_OFFLINE_V2')),
  commercial_scan_at timestamptz,
  PRIMARY KEY (device_id,event_id),
  FOREIGN KEY (session_id,device_id) REFERENCES gps_effective_session(id,device_id),
  FOREIGN KEY (installation_id,device_id)
    REFERENCES gps_device_installation(installation_id,device_id),
  FOREIGN KEY (mdm_binding_id,device_id,tenant_id)
    REFERENCES mdm_binding(id,geops_device_id,customer_id),
  CHECK (anchor_elapsed_realtime_ms <= elapsed_realtime_ms)
);
CREATE TRIGGER gps_compact_evidence_owner BEFORE INSERT OR UPDATE ON gps_compact_commercial_evidence
  FOR EACH ROW EXECUTE FUNCTION gps_geops_owner_guard();
CREATE INDEX gps_compact_evidence_device_time ON gps_compact_commercial_evidence(device_id,captured_at);
CREATE INDEX gps_compact_evidence_commercial_pending
  ON gps_compact_commercial_evidence(received_at,device_id,event_id)
  WHERE commercial_scan_at IS NULL;

CREATE VIEW gps_visit_observation AS
  SELECT device_id,event_id,session_id,assignment_version,captured_at,received_at,
    capture_anchor_id,boot_id,anchor_elapsed_realtime_ms,elapsed_realtime_ms,
    geom,accuracy_m,payload_digest,quality_state,tenant_id,mdm_binding_id,
    installation_id,time_evidence,commercial_scan_at
  FROM position_event
  UNION ALL
  SELECT device_id,event_id,session_id,assignment_version,captured_at,received_at,
    capture_anchor_id,boot_id,anchor_elapsed_realtime_ms,elapsed_realtime_ms,
    ST_SetSRID(ST_MakePoint(longitude,latitude),4326)::geography,
    accuracy_m,payload_digest,quality_state,tenant_id,mdm_binding_id,
    installation_id,time_evidence,commercial_scan_at
  FROM gps_compact_commercial_evidence;
