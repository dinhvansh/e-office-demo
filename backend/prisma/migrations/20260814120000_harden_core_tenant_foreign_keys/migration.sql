BEGIN;

-- Abort before replacing any constraint if legacy data crosses tenant boundaries.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "documents" d JOIN "users" u ON u."id" = d."owner_id" WHERE u."tenant_id" <> d."tenant_id"
    UNION ALL
    SELECT 1 FROM "documents" d JOIN "document_types" t ON t."id" = d."document_type_id" WHERE t."tenant_id" <> d."tenant_id"
    UNION ALL
    SELECT 1 FROM "documents" d JOIN "departments" p ON p."id" = d."department_id" WHERE p."tenant_id" <> d."tenant_id"
    UNION ALL
    SELECT 1 FROM "documents" d JOIN "sign_requests" r ON r."id" = d."sign_request_id" WHERE r."tenant_id" <> d."tenant_id"
    UNION ALL
    SELECT 1 FROM "sign_requests" r JOIN "documents" d ON d."id" = r."document_id" WHERE d."tenant_id" <> r."tenant_id"
  ) THEN
    RAISE EXCEPTION 'Tenant isolation preflight failed for core document relations';
  END IF;
END $$;

CREATE UNIQUE INDEX "document_types_id_tenant_key" ON "document_types"("id", "tenant_id");
CREATE UNIQUE INDEX "sign_requests_id_tenant_key" ON "sign_requests"("id", "tenant_id");
CREATE UNIQUE INDEX "documents_sign_request_id_tenant_key" ON "documents"("sign_request_id", "tenant_id");

ALTER TABLE "documents" DROP CONSTRAINT "documents_owner_id_fkey";
ALTER TABLE "documents" DROP CONSTRAINT "documents_document_type_id_fkey";
ALTER TABLE "documents" DROP CONSTRAINT "documents_department_id_fkey";
ALTER TABLE "documents" DROP CONSTRAINT "documents_sign_request_id_fkey";
ALTER TABLE "sign_requests" DROP CONSTRAINT "sign_requests_document_id_fkey";

ALTER TABLE "documents" ADD CONSTRAINT "documents_owner_id_tenant_id_fkey"
  FOREIGN KEY ("owner_id", "tenant_id") REFERENCES "users"("id", "tenant_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "documents" ADD CONSTRAINT "documents_document_type_id_tenant_id_fkey"
  FOREIGN KEY ("document_type_id", "tenant_id") REFERENCES "document_types"("id", "tenant_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "documents" ADD CONSTRAINT "documents_department_id_tenant_id_fkey"
  FOREIGN KEY ("department_id", "tenant_id") REFERENCES "departments"("id", "tenant_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "documents" ADD CONSTRAINT "documents_sign_request_id_tenant_id_fkey"
  FOREIGN KEY ("sign_request_id", "tenant_id") REFERENCES "sign_requests"("id", "tenant_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "sign_requests" ADD CONSTRAINT "sign_requests_document_id_tenant_id_fkey"
  FOREIGN KEY ("document_id", "tenant_id") REFERENCES "documents"("id", "tenant_id") ON DELETE RESTRICT ON UPDATE CASCADE;

COMMIT;
