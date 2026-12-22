BEGIN;

CREATE TABLE avito_conversations (
  id uuid PRIMARY KEY,
  avito_account_id bigint NOT NULL CHECK (avito_account_id > 0),
  provider_chat_ref_hash char(64) NOT NULL,
  provider_chat_id_ciphertext bytea NOT NULL,
  listing_id uuid,
  listing_external_item_id text,
  chat_type text,
  provider_created_at timestamptz,
  provider_updated_at timestamptz,
  last_message_at timestamptz,
  last_synced_at timestamptz,
  sync_status text NOT NULL DEFAULT 'PENDING'
    CHECK (sync_status IN ('PENDING','SYNCING','SUCCEEDED','FAILED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (avito_account_id, provider_chat_ref_hash)
);

CREATE INDEX avito_conversations_listing_idx
  ON avito_conversations (listing_id, last_message_at DESC)
  WHERE listing_id IS NOT NULL;
CREATE INDEX avito_conversations_sync_idx
  ON avito_conversations (avito_account_id, sync_status, last_message_at DESC);

CREATE TABLE avito_conversation_messages (
  id uuid PRIMARY KEY,
  conversation_id uuid NOT NULL REFERENCES avito_conversations(id) ON DELETE CASCADE,
  provider_message_ref_hash char(64) NOT NULL,
  provider_message_id_ciphertext bytea NOT NULL,
  direction text NOT NULL CHECK (direction IN ('in','out')),
  content_type text NOT NULL,
  occurred_at timestamptz NOT NULL,
  body_ciphertext bytea,
  body_nonce bytea,
  body_auth_tag bytea,
  body_fingerprint char(64),
  encryption_key_version text,
  safe_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (body_ciphertext IS NULL AND body_nonce IS NULL AND body_auth_tag IS NULL AND body_fingerprint IS NULL AND encryption_key_version IS NULL)
    OR
    (body_ciphertext IS NOT NULL AND body_nonce IS NOT NULL AND body_auth_tag IS NOT NULL AND body_fingerprint IS NOT NULL AND encryption_key_version IS NOT NULL)
  ),
  UNIQUE (conversation_id, provider_message_ref_hash)
);

CREATE INDEX avito_conversation_messages_timeline_idx
  ON avito_conversation_messages (conversation_id, occurred_at DESC, id DESC);

CREATE TABLE avito_conversation_sync_state (
  avito_account_id bigint PRIMARY KEY CHECK (avito_account_id > 0),
  last_successful_sync_at timestamptz,
  last_observed_message_at timestamptz,
  lease_owner text,
  lease_expires_at timestamptz,
  consecutive_failures integer NOT NULL DEFAULT 0 CHECK (consecutive_failures >= 0),
  last_error_code text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE avito_conversation_sync_runs (
  id uuid PRIMARY KEY,
  avito_account_id bigint NOT NULL CHECK (avito_account_id > 0),
  status text NOT NULL CHECK (status IN ('RUNNING','SUCCEEDED','FAILED','PARTIAL')),
  started_at timestamptz NOT NULL,
  completed_at timestamptz,
  chats_requested integer NOT NULL DEFAULT 0 CHECK (chats_requested >= 0),
  chats_received integer NOT NULL DEFAULT 0 CHECK (chats_received >= 0),
  messages_received integer NOT NULL DEFAULT 0 CHECK (messages_received >= 0),
  messages_saved integer NOT NULL DEFAULT 0 CHECK (messages_saved >= 0),
  error_code text,
  CHECK ((status = 'RUNNING' AND completed_at IS NULL) OR (status <> 'RUNNING' AND completed_at IS NOT NULL))
);

CREATE INDEX avito_conversation_sync_runs_account_idx
  ON avito_conversation_sync_runs (avito_account_id, started_at DESC);

COMMIT;
