-- Repair additive schema changes that exist in the current demo database and
-- Prisma schema but were absent from the committed migration history. The
-- IF NOT EXISTS clauses keep deployment safe for databases that already have
-- these columns.
ALTER TABLE "sign_request_fields"
  ADD COLUMN IF NOT EXISTS "appearance_config" JSONB;

ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "seal_image_path" TEXT,
  ADD COLUMN IF NOT EXISTS "seal_updated_at" TIMESTAMP(3);

-- The Prisma schema owns this timestamp through @updatedAt. Older empty
-- installs inherited a database default from the USB session migration.
ALTER TABLE "usb_token_signing_sessions"
  ALTER COLUMN "updated_at" DROP DEFAULT;
