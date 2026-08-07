-- Workflow Runtime V2 step types are the capability source of truth.
-- Document types only retain their optional default-workflow association.
ALTER TABLE "document_types"
  DROP COLUMN "require_approval",
  DROP COLUMN "require_digital_signing";
