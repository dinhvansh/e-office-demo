BEGIN;

CREATE TABLE "form_workflow_plan_versions" (
  "id" SERIAL NOT NULL, "tenant_id" INTEGER NOT NULL, "document_type_id" INTEGER NOT NULL, "base_workflow_id" INTEGER NOT NULL,
  "form_schema_version_id" INTEGER NOT NULL, "version_no" INTEGER NOT NULL, "status" "ConfigVersionStatus" NOT NULL DEFAULT 'DRAFT',
  "definition_json" JSONB NOT NULL, "compiled_plan_json" JSONB, "dependency_manifest_json" JSONB NOT NULL DEFAULT '{}',
  "plan_hash" TEXT, "compiler_version" TEXT, "assignment_policy_json" JSONB NOT NULL DEFAULT '{}', "lock_version" INTEGER NOT NULL DEFAULT 1,
  "published_by" INTEGER, "published_at" TIMESTAMP(3), "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "form_workflow_plan_versions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "form_workflow_plan_versions_lock_version_check" CHECK ("lock_version" > 0),
  CONSTRAINT "form_workflow_plan_versions_version_no_check" CHECK ("version_no" > 0),
  CONSTRAINT "form_workflow_plan_versions_published_shape_check" CHECK ("status" <> 'PUBLISHED' OR ("compiled_plan_json" IS NOT NULL AND "plan_hash" ~ '^[a-f0-9]{64}$' AND "compiler_version" IS NOT NULL AND "published_by" IS NOT NULL AND "published_at" IS NOT NULL))
);

CREATE TABLE "form_workflow_plan_resolutions" (
  "id" SERIAL NOT NULL, "tenant_id" INTEGER NOT NULL, "form_instance_id" INTEGER NOT NULL, "plan_version_id" INTEGER NOT NULL,
  "base_workflow_id" INTEGER NOT NULL, "resolved_workflow_id" INTEGER NOT NULL, "canonical_data_hash" TEXT NOT NULL, "plan_hash" TEXT NOT NULL,
  "resolved_plan_hash" TEXT NOT NULL, "result_summary_json" JSONB NOT NULL, "evidence_json" JSONB NOT NULL, "engine_version" TEXT NOT NULL,
  "idempotency_key" TEXT NOT NULL, "resolved_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "form_workflow_plan_resolutions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "form_workflow_plan_resolutions_hash_check" CHECK ("canonical_data_hash" ~ '^[a-f0-9]{64}$' AND "plan_hash" ~ '^[a-f0-9]{64}$' AND "resolved_plan_hash" ~ '^[a-f0-9]{64}$')
);

CREATE UNIQUE INDEX "form_workflow_plan_version_key" ON "form_workflow_plan_versions"("tenant_id", "document_type_id", "base_workflow_id", "version_no");
CREATE UNIQUE INDEX "form_workflow_plan_versions_id_tenant_key" ON "form_workflow_plan_versions"("id", "tenant_id");
CREATE INDEX "form_workflow_plan_versions_tenant_document_status_idx" ON "form_workflow_plan_versions"("tenant_id", "document_type_id", "status");
CREATE UNIQUE INDEX "form_workflow_plan_resolutions_tenant_idempotency_key" ON "form_workflow_plan_resolutions"("tenant_id", "idempotency_key");
CREATE UNIQUE INDEX "form_workflow_plan_resolutions_tenant_instance_key" ON "form_workflow_plan_resolutions"("tenant_id", "form_instance_id");
CREATE UNIQUE INDEX "form_workflow_plan_resolutions_id_tenant_key" ON "form_workflow_plan_resolutions"("id", "tenant_id");
CREATE INDEX "form_workflow_plan_resolutions_tenant_resolved_workflow_idx" ON "form_workflow_plan_resolutions"("tenant_id", "resolved_workflow_id");

ALTER TABLE "form_workflow_plan_versions" ADD CONSTRAINT "form_workflow_plan_versions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "form_workflow_plan_versions" ADD CONSTRAINT "form_workflow_plan_versions_document_type_id_tenant_id_fkey" FOREIGN KEY ("document_type_id", "tenant_id") REFERENCES "document_types"("id", "tenant_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "form_workflow_plan_versions" ADD CONSTRAINT "form_workflow_plan_versions_base_workflow_id_tenant_id_fkey" FOREIGN KEY ("base_workflow_id", "tenant_id") REFERENCES "workflows"("id", "tenant_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "form_workflow_plan_versions" ADD CONSTRAINT "form_workflow_plan_schema_tenant_fkey" FOREIGN KEY ("form_schema_version_id", "tenant_id") REFERENCES "form_definition_versions"("id", "tenant_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "form_workflow_plan_versions" ADD CONSTRAINT "form_workflow_plan_versions_published_by_tenant_id_fkey" FOREIGN KEY ("published_by", "tenant_id") REFERENCES "users"("id", "tenant_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "document_type_releases" ADD CONSTRAINT "document_type_release_plan_tenant_fkey" FOREIGN KEY ("form_workflow_plan_version_id", "tenant_id") REFERENCES "form_workflow_plan_versions"("id", "tenant_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "form_instances" ADD CONSTRAINT "form_instances_form_workflow_plan_version_id_tenant_id_fkey" FOREIGN KEY ("form_workflow_plan_version_id", "tenant_id") REFERENCES "form_workflow_plan_versions"("id", "tenant_id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "form_workflow_plan_resolutions" ADD CONSTRAINT "form_workflow_plan_resolutions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "form_workflow_plan_resolutions" ADD CONSTRAINT "form_workflow_plan_resolutions_form_instance_id_tenant_id_fkey" FOREIGN KEY ("form_instance_id", "tenant_id") REFERENCES "form_instances"("id", "tenant_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "form_workflow_plan_resolutions" ADD CONSTRAINT "form_workflow_plan_resolutions_plan_version_id_tenant_id_fkey" FOREIGN KEY ("plan_version_id", "tenant_id") REFERENCES "form_workflow_plan_versions"("id", "tenant_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "form_workflow_plan_resolutions" ADD CONSTRAINT "form_workflow_plan_resolutions_base_workflow_id_tenant_id_fkey" FOREIGN KEY ("base_workflow_id", "tenant_id") REFERENCES "workflows"("id", "tenant_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "form_workflow_plan_resolutions" ADD CONSTRAINT "form_workflow_resolution_workflow_tenant_fkey" FOREIGN KEY ("resolved_workflow_id", "tenant_id") REFERENCES "workflows"("id", "tenant_id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TRIGGER "form_workflow_plan_versions_published_immutable" BEFORE UPDATE ON "form_workflow_plan_versions"
FOR EACH ROW WHEN (OLD."status" = 'PUBLISHED') EXECUTE FUNCTION "enforce_published_dynamic_form_version_immutability"();

CREATE FUNCTION "validate_form_workflow_plan_release_dependency"() RETURNS trigger AS $$
BEGIN
  IF NEW."form_workflow_plan_version_id" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "form_workflow_plan_versions" p WHERE p."id" = NEW."form_workflow_plan_version_id" AND p."tenant_id" = NEW."tenant_id"
      AND p."document_type_id" = NEW."document_type_id" AND p."base_workflow_id" = NEW."base_workflow_id"
      AND p."form_schema_version_id" = NEW."form_schema_version_id"
  ) THEN RAISE EXCEPTION 'Release workflow plan must match tenant, document type, base workflow and form schema'; END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "document_type_releases_plan_dependency_guard" BEFORE INSERT OR UPDATE OF "tenant_id", "document_type_id", "base_workflow_id", "form_schema_version_id", "form_workflow_plan_version_id" ON "document_type_releases"
FOR EACH ROW EXECUTE FUNCTION "validate_form_workflow_plan_release_dependency"();

INSERT INTO "permissions" ("resource", "action", "description") VALUES
  ('form_workflow_plan', 'read', 'View Form Workflow Plans'),
  ('form_workflow_plan', 'manage', 'Manage Form Workflow Plan drafts'),
  ('form_workflow_plan', 'test', 'Test Form Workflow Plan conditions'),
  ('form_workflow_plan_resolution', 'read', 'View authorized Form Workflow Plan resolution evidence')
ON CONFLICT ("resource", "action") DO UPDATE SET "description" = EXCLUDED."description";

INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id" FROM "roles" r JOIN "permissions" p ON p."resource" IN ('form_workflow_plan', 'form_workflow_plan_resolution')
WHERE LOWER(r."name") IN ('admin', 'system admin', 'super admin', 'tenant admin')
ON CONFLICT DO NOTHING;

COMMIT;
