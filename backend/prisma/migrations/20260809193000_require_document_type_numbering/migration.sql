UPDATE "document_types"
SET "require_numbering" = true
WHERE "require_numbering" = false;

INSERT INTO "numbering_rules" (
  "tenant_id", "document_type_id", "pattern", "reset_yearly",
  "last_number", "is_active", "created_at"
)
SELECT
  dt."tenant_id", dt."id", '{TYPE}-{DAY}{MONTH}{YEAR}', true,
  0, true, NOW()
FROM "document_types" dt
WHERE NOT EXISTS (
  SELECT 1 FROM "numbering_rules" nr
  WHERE nr."tenant_id" = dt."tenant_id"
    AND nr."document_type_id" = dt."id"
);
