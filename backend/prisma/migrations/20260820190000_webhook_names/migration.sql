-- Human-readable webhook names for administration. Existing rows receive a
-- stable fallback and can be renamed from the management screen.
ALTER TABLE "webhooks" ADD COLUMN "name" TEXT;

UPDATE "webhooks"
SET "name" = CASE
  WHEN "url" ILIKE '%powerautomate%' THEN 'Power Automate #' || "id"::text
  ELSE 'Webhook #' || "id"::text
END;

ALTER TABLE "webhooks"
  ALTER COLUMN "name" SET NOT NULL,
  ADD CONSTRAINT "webhooks_name_length_check" CHECK (char_length(btrim("name")) BETWEEN 2 AND 100);
