CREATE TABLE "grant_authorities" (
  "tenant_id" INTEGER NOT NULL,
  "user_id" INTEGER NOT NULL,
  "permission_id" INTEGER NOT NULL,
  "expires_at" TIMESTAMP(3) NOT NULL,
  PRIMARY KEY ("tenant_id", "user_id", "permission_id"),
  FOREIGN KEY ("user_id", "tenant_id") REFERENCES "users" ("id", "tenant_id") ON DELETE CASCADE ON UPDATE RESTRICT,
  FOREIGN KEY ("permission_id") REFERENCES "permissions" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE TABLE "grant_events" (
  "id" SERIAL PRIMARY KEY,
  "tenant_id" INTEGER NOT NULL REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  "actor_user_id" INTEGER NOT NULL,
  "operation" TEXT NOT NULL,
  "target_id" INTEGER,
  "before_ids" INTEGER[] NOT NULL,
  "after_ids" INTEGER[] NOT NULL,
  "outcome" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "grant_events_tenant_id_id_idx" ON "grant_events" ("tenant_id", "id");
