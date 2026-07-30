ALTER TABLE "users"
  ADD COLUMN "seal_image_path" TEXT,
  ADD COLUMN "seal_updated_at" TIMESTAMP(3);

ALTER TABLE "sign_request_fields"
  ADD COLUMN "appearance_config" JSONB;
