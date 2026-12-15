ALTER TABLE "tenant_owner_events"
    ADD CONSTRAINT "tenant_owner_events_tenant_id_fkey" FOREIGN KEY ("tenant_id")
    REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
