-- Additive, no rewrite or backfill of existing tenant rows.
BEGIN;
SET LOCAL lock_timeout = '5s';
CREATE TABLE platform_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id integer NOT NULL,
  code text NOT NULL, name text NOT NULL, owner_id integer NOT NULL,
  UNIQUE (tenant_id, code), UNIQUE (tenant_id, id), FOREIGN KEY (owner_id, tenant_id) REFERENCES users (id, tenant_id) ON UPDATE RESTRICT ON DELETE RESTRICT
);
CREATE TABLE platform_app_environments (
  tenant_id integer NOT NULL, app_id uuid NOT NULL, environment text NOT NULL, active_release_id uuid, revision integer NOT NULL DEFAULT 0,
  PRIMARY KEY (tenant_id, app_id, environment), CHECK (environment IN ('DEV','TEST','PROD')), CHECK (revision >= 0),
  FOREIGN KEY (tenant_id, app_id) REFERENCES platform_applications (tenant_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE TABLE platform_app_members (
  tenant_id integer NOT NULL, app_id uuid NOT NULL, environment text NOT NULL, user_id integer NOT NULL, role text NOT NULL,
  PRIMARY KEY (tenant_id, app_id, environment, user_id), FOREIGN KEY (tenant_id, app_id, environment) REFERENCES platform_app_environments (tenant_id, app_id, environment) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY (user_id, tenant_id) REFERENCES users (id, tenant_id) ON UPDATE RESTRICT ON DELETE RESTRICT, CHECK (role IN ('OWNER','BUILDER','REVIEWER','PUBLISHER','USER','STEWARD'))
);
CREATE INDEX platform_member_catalog ON platform_app_members (tenant_id, user_id);
CREATE UNIQUE INDEX platform_one_owner ON platform_app_members (tenant_id, app_id, environment) WHERE role = 'OWNER';
CREATE TABLE platform_app_drafts (
  tenant_id integer NOT NULL, app_id uuid NOT NULL, environment text NOT NULL, manifest jsonb NOT NULL, hash text NOT NULL, author_id integer NOT NULL,
  lock_version integer NOT NULL CHECK (lock_version > 0), reviewer_id integer, reviewed_hash text, reviewed_version integer,
  PRIMARY KEY (tenant_id, app_id, environment), FOREIGN KEY (tenant_id, app_id, environment) REFERENCES platform_app_environments (tenant_id, app_id, environment) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY (author_id, tenant_id) REFERENCES users (id, tenant_id) ON UPDATE RESTRICT ON DELETE RESTRICT, FOREIGN KEY (reviewer_id, tenant_id) REFERENCES users (id, tenant_id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CHECK ((reviewer_id IS NULL AND reviewed_hash IS NULL AND reviewed_version IS NULL) OR
         (reviewer_id IS NOT NULL AND reviewer_id <> author_id AND reviewed_hash IS NOT NULL AND reviewed_hash = hash
          AND reviewed_version IS NOT NULL AND reviewed_version = lock_version))
);
CREATE TABLE platform_app_releases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id integer NOT NULL, app_id uuid NOT NULL, environment text NOT NULL, version integer NOT NULL CHECK (version > 0),
  hash text NOT NULL, manifest jsonb NOT NULL, pins jsonb NOT NULL, author_id integer NOT NULL,
  reviewer_id integer NOT NULL, published_by integer NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, app_id, environment, id), UNIQUE (tenant_id, app_id, environment, version), FOREIGN KEY (tenant_id, app_id, environment) REFERENCES platform_app_environments (tenant_id, app_id, environment) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY (author_id, tenant_id) REFERENCES users (id, tenant_id) ON UPDATE RESTRICT ON DELETE RESTRICT, FOREIGN KEY (reviewer_id, tenant_id) REFERENCES users (id, tenant_id) ON UPDATE RESTRICT ON DELETE RESTRICT, FOREIGN KEY (published_by, tenant_id) REFERENCES users (id, tenant_id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CHECK (author_id <> reviewer_id AND reviewer_id <> published_by AND author_id <> published_by)
);
ALTER TABLE platform_app_environments ADD CONSTRAINT platform_active_scope_fk
  FOREIGN KEY (tenant_id, app_id, environment, active_release_id) REFERENCES platform_app_releases (tenant_id, app_id, environment, id) ON UPDATE RESTRICT ON DELETE RESTRICT;
CREATE TABLE platform_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id integer NOT NULL, app_id uuid NOT NULL, environment text NOT NULL, entity_key text NOT NULL,
  release_id uuid NOT NULL, owner_id integer NOT NULL, state text NOT NULL DEFAULT 'DRAFT',
  row_version integer NOT NULL DEFAULT 1 CHECK (row_version > 0), input_json jsonb NOT NULL, computed_json jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (state IN ('DRAFT','ARCHIVED','ACTIVE','INACTIVE')),
  UNIQUE (tenant_id, app_id, environment, entity_key, id), UNIQUE (tenant_id, app_id, environment, id), FOREIGN KEY (owner_id, tenant_id) REFERENCES users (id, tenant_id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, app_id, environment, release_id) REFERENCES platform_app_releases (tenant_id, app_id, environment, id) ON UPDATE RESTRICT ON DELETE RESTRICT
);
CREATE INDEX platform_owned_rows ON platform_records (tenant_id, app_id, environment, entity_key, owner_id, state, id);
CREATE INDEX platform_master_rows ON platform_records (tenant_id, app_id, environment, entity_key, state, id);
CREATE TABLE platform_record_indexes (
  tenant_id integer NOT NULL, app_id uuid NOT NULL, environment text NOT NULL, entity_key text NOT NULL, record_id uuid NOT NULL, field_key text NOT NULL,
  FOREIGN KEY (tenant_id, app_id, environment, entity_key, record_id) REFERENCES platform_records (tenant_id, app_id, environment, entity_key, id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  text_value text, decimal_value numeric(38,12), date_value timestamptz, boolean_value boolean,
  PRIMARY KEY (tenant_id, app_id, environment, entity_key, record_id, field_key),
  CHECK (num_nonnulls(text_value, decimal_value, date_value, boolean_value) = 1)
);
CREATE INDEX platform_lookup_text ON platform_record_indexes (tenant_id, app_id, environment, entity_key, field_key, text_value, record_id) WHERE text_value IS NOT NULL;
CREATE INDEX platform_lookup_decimal ON platform_record_indexes (tenant_id, app_id, environment, entity_key, field_key, decimal_value, record_id) WHERE decimal_value IS NOT NULL;
CREATE INDEX platform_lookup_date ON platform_record_indexes (tenant_id, app_id, environment, entity_key, field_key, date_value, record_id) WHERE date_value IS NOT NULL;
CREATE INDEX platform_lookup_boolean ON platform_record_indexes (tenant_id, app_id, environment, entity_key, field_key, boolean_value, record_id) WHERE boolean_value IS NOT NULL;
CREATE TABLE platform_record_unique_values (
  tenant_id integer NOT NULL, app_id uuid NOT NULL, environment text NOT NULL, entity_key text NOT NULL, record_id uuid NOT NULL, field_key text NOT NULL,
  FOREIGN KEY (tenant_id, app_id, environment, entity_key, record_id) REFERENCES platform_records (tenant_id, app_id, environment, entity_key, id) ON UPDATE RESTRICT ON DELETE RESTRICT, normalized_value text NOT NULL,
  PRIMARY KEY (tenant_id, app_id, environment, entity_key, field_key, normalized_value),
  UNIQUE (tenant_id, app_id, environment, entity_key, record_id, field_key)
);
CREATE TABLE platform_record_links (
  tenant_id integer NOT NULL, app_id uuid NOT NULL, environment text NOT NULL, entity_key text NOT NULL, record_id uuid NOT NULL, field_key text NOT NULL,
  FOREIGN KEY (tenant_id, app_id, environment, entity_key, record_id) REFERENCES platform_records (tenant_id, app_id, environment, entity_key, id) ON UPDATE RESTRICT ON DELETE RESTRICT, target_id uuid NOT NULL,
  PRIMARY KEY (tenant_id, app_id, environment, entity_key, record_id, field_key),
  FOREIGN KEY (tenant_id, app_id, environment, target_id) REFERENCES platform_records (tenant_id, app_id, environment, id) ON UPDATE RESTRICT ON DELETE RESTRICT
);
CREATE INDEX platform_link_target ON platform_record_links (tenant_id, app_id, environment, target_id);
CREATE TABLE platform_app_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id integer NOT NULL, app_id uuid NOT NULL, environment text NOT NULL, actor_id integer NOT NULL, kind text NOT NULL,
  record_id uuid, metadata jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, app_id, environment) REFERENCES platform_app_environments (tenant_id, app_id, environment) ON DELETE RESTRICT ON UPDATE RESTRICT, FOREIGN KEY (actor_id, tenant_id) REFERENCES users (id, tenant_id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, app_id, environment, record_id) REFERENCES platform_records (tenant_id, app_id, environment, id) ON UPDATE RESTRICT ON DELETE RESTRICT
);
CREATE INDEX platform_event_history ON platform_app_events (tenant_id, app_id, environment, record_id, created_at DESC, id DESC);
COMMIT;
