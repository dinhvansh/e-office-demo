-- No inferred ownership for existing users. The referenced unique index already exists.
CREATE TABLE "tenant_owners" (
    "tenant_id" INTEGER NOT NULL,
    "user_id" INTEGER NOT NULL,
    "assigned_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "tenant_owners_pkey" PRIMARY KEY ("tenant_id", "user_id"),
    CONSTRAINT "tenant_owners_user_id_tenant_id_fkey" FOREIGN KEY ("user_id", "tenant_id")
      REFERENCES "users" ("id", "tenant_id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- Retain historical identifiers after removal of an account.
CREATE TABLE "tenant_owner_events" (
    "id" SERIAL PRIMARY KEY,
    "tenant_id" INTEGER NOT NULL,
    "actor_user_id" INTEGER,
    "user_id" INTEGER NOT NULL,
    "action" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "tenant_owner_events_tenant_id_id_idx" ON "tenant_owner_events" ("tenant_id", "id");
