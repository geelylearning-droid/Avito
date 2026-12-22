BEGIN;

CREATE TABLE avito_webhook_inbox (
  id uuid PRIMARY KEY,
  avito_account_id bigint NOT NULL CHECK (avito_account_id > 0),
  event_ref_hash char(64) NOT NULL,
  payload_fingerprint char(64) NOT NULL,
  conversation_ref_hash char(64) NOT NULL,
  payload_type text NOT NULL,
  message_type text,
  external_item_id text,
  provider_event_at timestamptz,
  message_created_at timestamptz,
  received_at timestamptz NOT NULL,
  payload_ciphertext bytea NOT NULL,
  payload_nonce bytea NOT NULL CHECK (octet_length(payload_nonce)=12),
  payload_auth_tag bytea NOT NULL CHECK (octet_length(payload_auth_tag)=16),
  encryption_key_version text NOT NULL CHECK (length(encryption_key_version)>0),
  status text NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING','PROCESSING','RETRY','PROCESSED','DEAD_LETTER')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at timestamptz NOT NULL,
  lease_owner uuid,
  lease_expires_at timestamptz,
  processed_at timestamptz,
  last_error_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (avito_account_id,event_ref_hash),
  CHECK (
    (status='PROCESSING' AND lease_owner IS NOT NULL AND lease_expires_at IS NOT NULL)
    OR
    (status<>'PROCESSING' AND lease_owner IS NULL AND lease_expires_at IS NULL)
  ),
  CHECK (
    (status='PROCESSED' AND processed_at IS NOT NULL)
    OR
    (status<>'PROCESSED' AND processed_at IS NULL)
  )
);

CREATE INDEX avito_webhook_inbox_ready_idx
  ON avito_webhook_inbox (next_attempt_at,received_at,id)
  WHERE status IN ('PENDING','RETRY');

CREATE INDEX avito_webhook_inbox_expired_lease_idx
  ON avito_webhook_inbox (lease_expires_at,received_at,id)
  WHERE status='PROCESSING';

CREATE INDEX avito_webhook_inbox_conversation_idx
  ON avito_webhook_inbox (avito_account_id,conversation_ref_hash,received_at DESC);

COMMIT;
