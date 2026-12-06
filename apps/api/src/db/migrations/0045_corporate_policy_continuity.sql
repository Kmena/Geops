-- W2-R1: mark only server-issued, MDM-authorized Corporate deliveries.
-- The legacy 12-hour column remains mandatory and continues to govern Personal/v1.
ALTER TABLE gps_policy_delivery
  ADD COLUMN corporate_continuity boolean NOT NULL DEFAULT false,
  ADD COLUMN corporate_decision text CHECK
    (corporate_decision IN ('AUTHORIZE','REVOKE','NO_CHANGE')),
  ADD COLUMN corporate_policy_payload bytea,
  ADD COLUMN corporate_policy_signature bytea,
  ADD CONSTRAINT gps_delivery_corporate_continuity CHECK (
    NOT corporate_continuity OR
    (contract_version=2 AND policy_id IS NOT NULL AND policy_revision IS NOT NULL AND
     health_tenant_id IS NOT NULL AND
     corporate_decision='AUTHORIZE' AND corporate_policy_payload IS NOT NULL AND
     corporate_policy_signature IS NOT NULL)),
  ADD CONSTRAINT gps_delivery_corporate_proof_pair CHECK (
    (corporate_decision IS NULL AND corporate_policy_payload IS NULL AND
      corporate_policy_signature IS NULL) OR
    (corporate_decision IS NOT NULL AND corporate_policy_payload IS NOT NULL AND
      corporate_policy_signature IS NOT NULL));

CREATE INDEX gps_delivery_corporate_revocation_lookup
  ON gps_policy_delivery(device_id,installation_id,health_tenant_id,server_time)
  WHERE corporate_decision='REVOKE' AND corporate_policy_signature IS NOT NULL;
