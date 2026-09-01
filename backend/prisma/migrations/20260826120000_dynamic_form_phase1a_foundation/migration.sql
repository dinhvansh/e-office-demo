BEGIN;

CREATE TYPE "DocumentTypeReleaseStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'RETIRED');
CREATE TYPE "DocumentCreationMode" AS ENUM ('UPLOAD_ONLY', 'FORM_ONLY', 'UPLOAD_OR_FORM');
CREATE TYPE "ConfigVersionStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'RETIRED');
CREATE TYPE "FormInstanceStatus" AS ENUM ('DRAFT', 'GENERATION_PENDING', 'GENERATING', 'READY', 'GENERATION_FAILED', 'MATERIALIZED', 'SUPERSEDED', 'CANCELLED');

CREATE TABLE "form_definitions" (
  "id" SERIAL NOT NULL,
  "tenant_id" INTEGER NOT NULL,
  "document_type_id" INTEGER NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "form_definitions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "form_definition_versions" (
  "id" SERIAL NOT NULL,
  "tenant_id" INTEGER NOT NULL,
  "form_definition_id" INTEGER NOT NULL,
  "version_no" INTEGER NOT NULL,
  "status" "ConfigVersionStatus" NOT NULL DEFAULT 'DRAFT',
  "definition_json" JSONB NOT NULL,
  "compiled_schema_json" JSONB,
  "definition_hash" TEXT NOT NULL,
  "dependency_manifest_json" JSONB NOT NULL DEFAULT '{}',
  "lock_version" INTEGER NOT NULL DEFAULT 1,
  "published_by" INTEGER,
  "published_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "form_definition_versions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "form_definition_versions_lock_version_check" CHECK ("lock_version" > 0),
  CONSTRAINT "form_definition_versions_version_no_check" CHECK ("version_no" > 0)
);

CREATE TABLE "document_templates" (
  "id" SERIAL NOT NULL,
  "tenant_id" INTEGER NOT NULL,
  "document_type_id" INTEGER NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "document_templates_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "document_template_versions" (
  "id" SERIAL NOT NULL,
  "tenant_id" INTEGER NOT NULL,
  "template_id" INTEGER NOT NULL,
  "version_no" INTEGER NOT NULL,
  "status" "ConfigVersionStatus" NOT NULL DEFAULT 'DRAFT',
  "source_storage_key" TEXT NOT NULL,
  "source_sha256" TEXT NOT NULL,
  "source_size" INTEGER NOT NULL,
  "placeholder_manifest_json" JSONB NOT NULL DEFAULT '{}',
  "binding_config_json" JSONB NOT NULL DEFAULT '{}',
  "generation_config_json" JSONB NOT NULL DEFAULT '{}',
  "lock_version" INTEGER NOT NULL DEFAULT 1,
  "published_by" INTEGER,
  "published_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "document_template_versions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "document_template_versions_lock_version_check" CHECK ("lock_version" > 0),
  CONSTRAINT "document_template_versions_version_no_check" CHECK ("version_no" > 0),
  CONSTRAINT "document_template_versions_source_size_check" CHECK ("source_size" > 0),
  CONSTRAINT "document_template_versions_source_sha256_check" CHECK ("source_sha256" ~ '^[a-f0-9]{64}$')
);

CREATE TABLE "document_type_releases" (
  "id" SERIAL NOT NULL,
  "tenant_id" INTEGER NOT NULL,
  "document_type_id" INTEGER NOT NULL,
  "version_no" INTEGER NOT NULL,
  "status" "DocumentTypeReleaseStatus" NOT NULL DEFAULT 'DRAFT',
  "creation_mode" "DocumentCreationMode" NOT NULL DEFAULT 'UPLOAD_ONLY',
  "base_workflow_id" INTEGER,
  "form_schema_version_id" INTEGER,
  "template_version_id" INTEGER,
  "form_workflow_plan_version_id" INTEGER,
  "integration_mapping_version_id" INTEGER,
  "dependency_manifest_json" JSONB NOT NULL DEFAULT '{}',
  "compiler_version" TEXT,
  "release_hash" TEXT,
  "lock_version" INTEGER NOT NULL DEFAULT 1,
  "published_by" INTEGER,
  "published_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "document_type_releases_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "document_type_releases_lock_version_check" CHECK ("lock_version" > 0),
  CONSTRAINT "document_type_releases_version_no_check" CHECK ("version_no" > 0),
  CONSTRAINT "document_type_releases_upload_only_plan_check" CHECK ("creation_mode" <> 'UPLOAD_ONLY' OR "form_workflow_plan_version_id" IS NULL)
);

CREATE TABLE "document_type_configurations" (
  "id" SERIAL NOT NULL,
  "tenant_id" INTEGER NOT NULL,
  "document_type_id" INTEGER NOT NULL,
  "current_release_id" INTEGER,
  "lock_version" INTEGER NOT NULL DEFAULT 1,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "document_type_configurations_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "document_type_configurations_lock_version_check" CHECK ("lock_version" > 0)
);

CREATE TABLE "form_instances" (
  "id" SERIAL NOT NULL,
  "tenant_id" INTEGER NOT NULL,
  "document_type_id" INTEGER NOT NULL,
  "document_type_release_id" INTEGER NOT NULL,
  "form_schema_version_id" INTEGER NOT NULL,
  "template_version_id" INTEGER,
  "form_workflow_plan_version_id" INTEGER,
  "owner_id" INTEGER NOT NULL,
  "root_instance_id" INTEGER,
  "supersedes_instance_id" INTEGER,
  "revision_no" INTEGER NOT NULL DEFAULT 1,
  "user_input_json" JSONB NOT NULL DEFAULT '{}',
  "computed_json" JSONB NOT NULL DEFAULT '{}',
  "references_json" JSONB NOT NULL DEFAULT '{}',
  "system_context_json" JSONB NOT NULL DEFAULT '{}',
  "canonical_data_json" JSONB NOT NULL DEFAULT '{}',
  "data_hash" TEXT NOT NULL,
  "lock_version" INTEGER NOT NULL DEFAULT 1,
  "status" "FormInstanceStatus" NOT NULL DEFAULT 'DRAFT',
  "document_id" INTEGER,
  "locked_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  "materialized_at" TIMESTAMP(3),
  "cancelled_at" TIMESTAMP(3),
  CONSTRAINT "form_instances_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "form_instances_lock_version_check" CHECK ("lock_version" > 0),
  CONSTRAINT "form_instances_revision_no_check" CHECK ("revision_no" > 0),
  CONSTRAINT "form_instances_materialized_shape_check" CHECK (
    ("status" <> 'MATERIALIZED') OR ("document_id" IS NOT NULL AND "materialized_at" IS NOT NULL)
  )
);

CREATE TABLE "dynamic_form_audit_events" (
  "id" TEXT NOT NULL,
  "tenant_id" INTEGER NOT NULL,
  "aggregate_type" TEXT NOT NULL,
  "aggregate_id" TEXT NOT NULL,
  "event" TEXT NOT NULL,
  "actor_id" INTEGER,
  "metadata_json" JSONB NOT NULL DEFAULT '{}',
  "before_hash" TEXT,
  "after_hash" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "dynamic_form_audit_events_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "form_definitions_tenant_id_document_type_id_key" ON "form_definitions"("tenant_id", "document_type_id");
CREATE UNIQUE INDEX "form_definitions_document_type_id_tenant_id_key" ON "form_definitions"("document_type_id", "tenant_id");
CREATE UNIQUE INDEX "form_definitions_tenant_id_code_key" ON "form_definitions"("tenant_id", "code");
CREATE UNIQUE INDEX "form_definitions_id_tenant_key" ON "form_definitions"("id", "tenant_id");
CREATE UNIQUE INDEX "form_definition_versions_tenant_id_form_definition_id_version_no_key" ON "form_definition_versions"("tenant_id", "form_definition_id", "version_no");
CREATE UNIQUE INDEX "form_definition_versions_id_tenant_key" ON "form_definition_versions"("id", "tenant_id");
CREATE INDEX "form_definition_versions_tenant_id_form_definition_id_status_idx" ON "form_definition_versions"("tenant_id", "form_definition_id", "status");
CREATE UNIQUE INDEX "document_templates_tenant_id_document_type_id_key" ON "document_templates"("tenant_id", "document_type_id");
CREATE UNIQUE INDEX "document_templates_document_type_id_tenant_id_key" ON "document_templates"("document_type_id", "tenant_id");
CREATE UNIQUE INDEX "document_templates_tenant_id_code_key" ON "document_templates"("tenant_id", "code");
CREATE UNIQUE INDEX "document_templates_id_tenant_key" ON "document_templates"("id", "tenant_id");
CREATE UNIQUE INDEX "document_template_versions_tenant_id_template_id_version_no_key" ON "document_template_versions"("tenant_id", "template_id", "version_no");
CREATE UNIQUE INDEX "document_template_versions_id_tenant_key" ON "document_template_versions"("id", "tenant_id");
CREATE INDEX "document_template_versions_tenant_id_template_id_status_idx" ON "document_template_versions"("tenant_id", "template_id", "status");
CREATE UNIQUE INDEX "document_type_releases_tenant_id_document_type_id_version_no_key" ON "document_type_releases"("tenant_id", "document_type_id", "version_no");
CREATE UNIQUE INDEX "document_type_releases_id_tenant_key" ON "document_type_releases"("id", "tenant_id");
CREATE UNIQUE INDEX "document_type_releases_one_published_key" ON "document_type_releases"("tenant_id", "document_type_id") WHERE "status" = 'PUBLISHED';
CREATE INDEX "document_type_releases_tenant_id_document_type_id_status_idx" ON "document_type_releases"("tenant_id", "document_type_id", "status");
CREATE INDEX "document_type_releases_tenant_id_form_schema_version_id_idx" ON "document_type_releases"("tenant_id", "form_schema_version_id");
CREATE INDEX "document_type_releases_tenant_id_template_version_id_idx" ON "document_type_releases"("tenant_id", "template_version_id");
CREATE UNIQUE INDEX "document_type_configurations_tenant_id_document_type_id_key" ON "document_type_configurations"("tenant_id", "document_type_id");
CREATE UNIQUE INDEX "document_type_configurations_document_type_id_tenant_id_key" ON "document_type_configurations"("document_type_id", "tenant_id");
CREATE UNIQUE INDEX "document_type_configurations_id_tenant_key" ON "document_type_configurations"("id", "tenant_id");
CREATE INDEX "document_type_configurations_tenant_id_current_release_id_idx" ON "document_type_configurations"("tenant_id", "current_release_id");
CREATE UNIQUE INDEX "form_instances_document_id_key" ON "form_instances"("document_id");
CREATE UNIQUE INDEX "form_instances_id_tenant_key" ON "form_instances"("id", "tenant_id");
CREATE UNIQUE INDEX "form_instances_document_id_tenant_id_key" ON "form_instances"("document_id", "tenant_id");
CREATE UNIQUE INDEX "form_instances_tenant_id_root_instance_id_revision_no_key" ON "form_instances"("tenant_id", "root_instance_id", "revision_no");
CREATE INDEX "form_instances_tenant_id_owner_id_status_updated_at_idx" ON "form_instances"("tenant_id", "owner_id", "status", "updated_at");
CREATE INDEX "form_instances_tenant_id_document_type_id_status_idx" ON "form_instances"("tenant_id", "document_type_id", "status");
CREATE INDEX "dynamic_form_audit_events_tenant_id_aggregate_type_aggregate_id_created_at_idx" ON "dynamic_form_audit_events"("tenant_id", "aggregate_type", "aggregate_id", "created_at");
CREATE INDEX "dynamic_form_audit_events_tenant_id_event_created_at_idx" ON "dynamic_form_audit_events"("tenant_id", "event", "created_at");

ALTER TABLE "form_definitions" ADD CONSTRAINT "form_definitions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "form_definitions" ADD CONSTRAINT "form_definitions_document_type_id_tenant_id_fkey" FOREIGN KEY ("document_type_id", "tenant_id") REFERENCES "document_types"("id", "tenant_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "form_definition_versions" ADD CONSTRAINT "form_definition_versions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "form_definition_versions" ADD CONSTRAINT "form_definition_versions_form_definition_id_tenant_id_fkey" FOREIGN KEY ("form_definition_id", "tenant_id") REFERENCES "form_definitions"("id", "tenant_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "form_definition_versions" ADD CONSTRAINT "form_definition_versions_published_by_tenant_id_fkey" FOREIGN KEY ("published_by", "tenant_id") REFERENCES "users"("id", "tenant_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "document_templates" ADD CONSTRAINT "document_templates_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "document_templates" ADD CONSTRAINT "document_templates_document_type_id_tenant_id_fkey" FOREIGN KEY ("document_type_id", "tenant_id") REFERENCES "document_types"("id", "tenant_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "document_template_versions" ADD CONSTRAINT "document_template_versions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "document_template_versions" ADD CONSTRAINT "document_template_versions_template_id_tenant_id_fkey" FOREIGN KEY ("template_id", "tenant_id") REFERENCES "document_templates"("id", "tenant_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "document_template_versions" ADD CONSTRAINT "document_template_versions_published_by_tenant_id_fkey" FOREIGN KEY ("published_by", "tenant_id") REFERENCES "users"("id", "tenant_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "document_type_releases" ADD CONSTRAINT "document_type_releases_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "document_type_releases" ADD CONSTRAINT "document_type_releases_document_type_id_tenant_id_fkey" FOREIGN KEY ("document_type_id", "tenant_id") REFERENCES "document_types"("id", "tenant_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "document_type_releases" ADD CONSTRAINT "document_type_releases_base_workflow_id_tenant_id_fkey" FOREIGN KEY ("base_workflow_id", "tenant_id") REFERENCES "workflows"("id", "tenant_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "document_type_releases" ADD CONSTRAINT "document_type_releases_form_schema_version_id_tenant_id_fkey" FOREIGN KEY ("form_schema_version_id", "tenant_id") REFERENCES "form_definition_versions"("id", "tenant_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "document_type_releases" ADD CONSTRAINT "document_type_releases_template_version_id_tenant_id_fkey" FOREIGN KEY ("template_version_id", "tenant_id") REFERENCES "document_template_versions"("id", "tenant_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "document_type_releases" ADD CONSTRAINT "document_type_releases_published_by_tenant_id_fkey" FOREIGN KEY ("published_by", "tenant_id") REFERENCES "users"("id", "tenant_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "document_type_configurations" ADD CONSTRAINT "document_type_configurations_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "document_type_configurations" ADD CONSTRAINT "document_type_configurations_document_type_id_tenant_id_fkey" FOREIGN KEY ("document_type_id", "tenant_id") REFERENCES "document_types"("id", "tenant_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "document_type_configurations" ADD CONSTRAINT "document_type_configurations_current_release_id_tenant_id_fkey" FOREIGN KEY ("current_release_id", "tenant_id") REFERENCES "document_type_releases"("id", "tenant_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "form_instances" ADD CONSTRAINT "form_instances_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "form_instances" ADD CONSTRAINT "form_instances_document_type_id_tenant_id_fkey" FOREIGN KEY ("document_type_id", "tenant_id") REFERENCES "document_types"("id", "tenant_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "form_instances" ADD CONSTRAINT "form_instances_document_type_release_id_tenant_id_fkey" FOREIGN KEY ("document_type_release_id", "tenant_id") REFERENCES "document_type_releases"("id", "tenant_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "form_instances" ADD CONSTRAINT "form_instances_form_schema_version_id_tenant_id_fkey" FOREIGN KEY ("form_schema_version_id", "tenant_id") REFERENCES "form_definition_versions"("id", "tenant_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "form_instances" ADD CONSTRAINT "form_instances_template_version_id_tenant_id_fkey" FOREIGN KEY ("template_version_id", "tenant_id") REFERENCES "document_template_versions"("id", "tenant_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "form_instances" ADD CONSTRAINT "form_instances_owner_id_tenant_id_fkey" FOREIGN KEY ("owner_id", "tenant_id") REFERENCES "users"("id", "tenant_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "form_instances" ADD CONSTRAINT "form_instances_document_id_tenant_id_fkey" FOREIGN KEY ("document_id", "tenant_id") REFERENCES "documents"("id", "tenant_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "form_instances" ADD CONSTRAINT "form_instances_root_instance_id_tenant_id_fkey" FOREIGN KEY ("root_instance_id", "tenant_id") REFERENCES "form_instances"("id", "tenant_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "form_instances" ADD CONSTRAINT "form_instances_supersedes_instance_id_tenant_id_fkey" FOREIGN KEY ("supersedes_instance_id", "tenant_id") REFERENCES "form_instances"("id", "tenant_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "dynamic_form_audit_events" ADD CONSTRAINT "dynamic_form_audit_events_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "dynamic_form_audit_events" ADD CONSTRAINT "dynamic_form_audit_events_actor_id_tenant_id_fkey" FOREIGN KEY ("actor_id", "tenant_id") REFERENCES "users"("id", "tenant_id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE FUNCTION "validate_dynamic_form_release_dependencies"() RETURNS trigger AS $$
BEGIN
  IF NEW."form_schema_version_id" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "form_definition_versions" v JOIN "form_definitions" d ON d."id" = v."form_definition_id" AND d."tenant_id" = v."tenant_id"
    WHERE v."id" = NEW."form_schema_version_id" AND v."tenant_id" = NEW."tenant_id" AND d."document_type_id" = NEW."document_type_id"
  ) THEN RAISE EXCEPTION 'Release form schema must belong to the same tenant and document type'; END IF;
  IF NEW."template_version_id" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "document_template_versions" v JOIN "document_templates" d ON d."id" = v."template_id" AND d."tenant_id" = v."tenant_id"
    WHERE v."id" = NEW."template_version_id" AND v."tenant_id" = NEW."tenant_id" AND d."document_type_id" = NEW."document_type_id"
  ) THEN RAISE EXCEPTION 'Release template must belong to the same tenant and document type'; END IF;
  IF NEW."base_workflow_id" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "workflows" w WHERE w."id" = NEW."base_workflow_id" AND w."tenant_id" = NEW."tenant_id" AND w."document_type_id" = NEW."document_type_id"
  ) THEN RAISE EXCEPTION 'Release workflow must belong to the same tenant and document type'; END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "document_type_releases_dependency_guard" BEFORE INSERT OR UPDATE ON "document_type_releases"
FOR EACH ROW EXECUTE FUNCTION "validate_dynamic_form_release_dependencies"();

CREATE FUNCTION "validate_document_type_current_release"() RETURNS trigger AS $$
BEGIN
  IF NEW."current_release_id" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "document_type_releases" r
    WHERE r."id" = NEW."current_release_id" AND r."tenant_id" = NEW."tenant_id"
      AND r."document_type_id" = NEW."document_type_id" AND r."status" = 'PUBLISHED'
  ) THEN RAISE EXCEPTION 'Current release must be a published release of the same tenant and document type'; END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "document_type_configurations_current_release_guard" BEFORE INSERT OR UPDATE ON "document_type_configurations"
FOR EACH ROW EXECUTE FUNCTION "validate_document_type_current_release"();

CREATE FUNCTION "validate_form_instance_dependencies"() RETURNS trigger AS $$
DECLARE release_row "document_type_releases"%ROWTYPE;
BEGIN
  SELECT * INTO release_row FROM "document_type_releases" r
  WHERE r."id" = NEW."document_type_release_id" AND r."tenant_id" = NEW."tenant_id";
  IF NOT FOUND OR release_row."document_type_id" <> NEW."document_type_id"
    OR release_row."form_schema_version_id" IS DISTINCT FROM NEW."form_schema_version_id"
    OR release_row."template_version_id" IS DISTINCT FROM NEW."template_version_id"
    OR release_row."form_workflow_plan_version_id" IS DISTINCT FROM NEW."form_workflow_plan_version_id"
  THEN RAISE EXCEPTION 'Form instance dependencies must exactly match its pinned release'; END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "form_instances_dependency_guard" BEFORE INSERT OR UPDATE OF "tenant_id", "document_type_id", "document_type_release_id", "form_schema_version_id", "template_version_id", "form_workflow_plan_version_id" ON "form_instances"
FOR EACH ROW EXECUTE FUNCTION "validate_form_instance_dependencies"();

CREATE FUNCTION "enforce_published_dynamic_form_version_immutability"() RETURNS trigger AS $$
BEGIN
  IF OLD."status" = 'PUBLISHED' AND (
    NEW."status" <> 'RETIRED' OR
    (to_jsonb(NEW) - 'status' - 'updated_at') IS DISTINCT FROM (to_jsonb(OLD) - 'status' - 'updated_at')
  ) THEN
    RAISE EXCEPTION 'Published configuration versions are immutable';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "form_definition_versions_published_immutable" BEFORE UPDATE ON "form_definition_versions"
FOR EACH ROW WHEN (OLD."status" = 'PUBLISHED') EXECUTE FUNCTION "enforce_published_dynamic_form_version_immutability"();
CREATE TRIGGER "document_template_versions_published_immutable" BEFORE UPDATE ON "document_template_versions"
FOR EACH ROW WHEN (OLD."status" = 'PUBLISHED') EXECUTE FUNCTION "enforce_published_dynamic_form_version_immutability"();

CREATE FUNCTION "enforce_published_document_type_release_immutability"() RETURNS trigger AS $$
BEGIN
  IF OLD."status" = 'PUBLISHED' AND (
    NEW."status" <> 'RETIRED' OR
    (to_jsonb(NEW) - 'status' - 'updated_at') IS DISTINCT FROM (to_jsonb(OLD) - 'status' - 'updated_at')
  ) THEN
    RAISE EXCEPTION 'Published document type releases are immutable';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "document_type_releases_published_immutable" BEFORE UPDATE ON "document_type_releases"
FOR EACH ROW WHEN (OLD."status" = 'PUBLISHED') EXECUTE FUNCTION "enforce_published_document_type_release_immutability"();

INSERT INTO "permissions" ("resource", "action", "description") VALUES
  ('form_definition', 'read', 'View Dynamic Form definitions'),
  ('form_definition', 'create', 'Create Dynamic Form definitions'),
  ('form_definition', 'update_draft', 'Edit and compile Dynamic Form drafts'),
  ('form_definition', 'publish', 'Publish Dynamic Form dependencies through a release'),
  ('document_template', 'read', 'View DOCX template versions'),
  ('document_template', 'create', 'Create DOCX template versions'),
  ('document_template', 'publish', 'Publish DOCX templates through a release'),
  ('document_type_release', 'read', 'View Document Type releases'),
  ('document_type_release', 'update_draft', 'Edit Document Type release drafts'),
  ('document_type_release', 'publish', 'Publish Document Type releases'),
  ('workflow_condition', 'read', 'View Form Workflow Plan Conditions'),
  ('workflow_condition', 'manage', 'Manage Form Workflow Plan Conditions'),
  ('workflow_condition', 'test', 'Test Form Workflow Plan Conditions'),
  ('workflow_condition_evidence', 'read', 'View authorized Condition resolution evidence'),
  ('integration_mapping', 'manage', 'Manage ERP integration mappings'),
  ('integration_reference', 'read_all', 'View all classified ERP references'),
  ('integration_operation', 'retry', 'Retry ERP integration operations'),
  ('integration_operation', 'reconcile', 'Reconcile ERP integration operations')
ON CONFLICT ("resource", "action") DO UPDATE SET "description" = EXCLUDED."description";

INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT role."id", permission."id"
FROM "roles" role
JOIN "permissions" permission ON permission."resource" IN (
  'form_definition', 'document_template', 'document_type_release', 'workflow_condition',
  'workflow_condition_evidence', 'integration_mapping', 'integration_reference', 'integration_operation'
)
WHERE role."is_system" = TRUE AND LOWER(role."name") IN ('admin', 'super admin', 'super_admin')
ON CONFLICT ("role_id", "permission_id") DO NOTHING;

COMMIT;
