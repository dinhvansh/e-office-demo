-- Supporting indexes for normalized signing field reads and expiry cleanup.
CREATE INDEX IF NOT EXISTS "signers_request_status_order_idx"
  ON "signers" ("sign_request_id", "status", "signing_order");

CREATE INDEX IF NOT EXISTS "sign_request_fields_assignment_idx"
  ON "sign_request_fields" ("sign_request_id", "assigned_signer_id", "type");

CREATE INDEX IF NOT EXISTS "usb_token_sessions_status_expiry_idx"
  ON "usb_token_signing_sessions" ("tenant_id", "status", "expires_at");
