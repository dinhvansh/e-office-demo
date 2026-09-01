BEGIN;

CREATE TABLE "integration_reference_data" (
  "id" SERIAL NOT NULL,
  "tenant_id" INTEGER NOT NULL,
  "integration_connection_id" INTEGER NOT NULL,
  "source_key" TEXT NOT NULL,
  "external_key" TEXT NOT NULL,
  "display_label" TEXT NOT NULL,
  "attributes_json" JSONB NOT NULL DEFAULT '{}',
  "value_hash" TEXT NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "sync_batch_id" TEXT NOT NULL,
  "source_updated_at" TIMESTAMP(3),
  "synced_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deactivated_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "integration_reference_data_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "integration_reference_data_source_check" CHECK ("source_key" ~ '^[A-Z][A-Z0-9_]{1,63}$'),
  CONSTRAINT "integration_reference_data_external_key_check" CHECK (char_length("external_key") BETWEEN 1 AND 300),
  CONSTRAINT "integration_reference_data_label_check" CHECK (char_length("display_label") BETWEEN 1 AND 500),
  CONSTRAINT "integration_reference_data_hash_check" CHECK ("value_hash" ~ '^[a-f0-9]{64}$'),
  CONSTRAINT "integration_reference_data_batch_check" CHECK (char_length("sync_batch_id") BETWEEN 8 AND 160),
  CONSTRAINT "integration_reference_data_deactivation_check" CHECK (("active" AND "deactivated_at" IS NULL) OR (NOT "active"))
);

CREATE UNIQUE INDEX "integration_reference_data_source_key" ON "integration_reference_data"("tenant_id", "integration_connection_id", "source_key", "external_key");
CREATE UNIQUE INDEX "integration_reference_data_id_tenant_key" ON "integration_reference_data"("id", "tenant_id");
CREATE INDEX "integration_reference_data_lookup_idx" ON "integration_reference_data"("tenant_id", "integration_connection_id", "source_key", "active", "display_label");
CREATE INDEX "integration_reference_data_freshness_idx" ON "integration_reference_data"("tenant_id", "source_key", "synced_at");

ALTER TABLE "integration_reference_data"
  ADD CONSTRAINT "integration_reference_data_tenant_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "integration_reference_data"
  ADD CONSTRAINT "integration_reference_data_connection_tenant_fkey"
  FOREIGN KEY ("integration_connection_id", "tenant_id") REFERENCES "integration_connections"("id", "tenant_id") ON DELETE CASCADE;

COMMIT;
