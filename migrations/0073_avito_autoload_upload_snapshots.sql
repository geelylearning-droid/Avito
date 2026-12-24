BEGIN;
CREATE TABLE avito_autoload_upload_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id bigint NOT NULL CHECK (account_id > 0),
  upload_id bigint NOT NULL CHECK (upload_id > 0),
  status text CHECK (status IS NULL OR status IN ('processing','success','success_warning','error')),
  source text, started_at timestamptz, captured_at timestamptz NOT NULL,
  stats jsonb NOT NULL, events jsonb NOT NULL DEFAULT '[]'::jsonb, raw_payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX avito_autoload_upload_snapshots_latest_idx ON avito_autoload_upload_snapshots(account_id,captured_at DESC,id DESC);
CREATE INDEX avito_autoload_upload_snapshots_upload_idx ON avito_autoload_upload_snapshots(account_id,upload_id,captured_at DESC);
CREATE TABLE avito_autoload_upload_items (
  snapshot_id uuid NOT NULL REFERENCES avito_autoload_upload_snapshots(id) ON DELETE CASCADE,
  ad_id text NOT NULL CHECK (length(ad_id) BETWEEN 1 AND 500), avito_id bigint,
  avito_status text CHECK (avito_status IS NULL OR avito_status IN ('active','old','blocked','rejected','archived','removed')),
  section_slug text NOT NULL, section_title text NOT NULL, feed_name text, item_url text,
  messages jsonb NOT NULL DEFAULT '[]'::jsonb, raw_payload jsonb NOT NULL,
  PRIMARY KEY(snapshot_id,ad_id)
);
CREATE INDEX avito_autoload_upload_items_status_idx ON avito_autoload_upload_items(snapshot_id,section_slug,avito_status);
COMMIT;
