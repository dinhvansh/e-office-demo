ALTER TABLE "usb_token_signing_sessions"
  ADD COLUMN IF NOT EXISTS "agent_token_expires_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "result_received_at" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "usb_token_signing_sessions_agent_token_expires_at_idx"
  ON "usb_token_signing_sessions"("agent_token_expires_at");
