BEGIN;

ALTER TABLE avito_conversations
  ADD COLUMN history_complete boolean NOT NULL DEFAULT true;

COMMENT ON COLUMN avito_conversations.history_complete IS
  'False when provider pagination limits prevented importing the full available conversation history; remains false until a verified backfill completes.';

COMMIT;
