BEGIN;

ALTER TABLE avito_conversations
  DROP CONSTRAINT avito_conversations_chat_id_envelope_complete;
ALTER TABLE avito_conversations
  ADD CONSTRAINT avito_conversations_chat_id_envelope_complete CHECK (
    (provider_chat_id_nonce IS NULL AND provider_chat_id_auth_tag IS NULL AND provider_chat_id_key_version IS NULL)
    OR
    (provider_chat_id_nonce IS NOT NULL AND octet_length(provider_chat_id_nonce)=12
      AND provider_chat_id_auth_tag IS NOT NULL AND octet_length(provider_chat_id_auth_tag)=16
      AND provider_chat_id_key_version IS NOT NULL AND length(provider_chat_id_key_version)>0)
  );

ALTER TABLE avito_conversation_messages
  DROP CONSTRAINT avito_conversation_messages_provider_id_envelope_complete;
ALTER TABLE avito_conversation_messages
  ADD CONSTRAINT avito_conversation_messages_provider_id_envelope_complete CHECK (
    (provider_message_id_nonce IS NULL AND provider_message_id_auth_tag IS NULL AND provider_message_id_key_version IS NULL)
    OR
    (provider_message_id_nonce IS NOT NULL AND octet_length(provider_message_id_nonce)=12
      AND provider_message_id_auth_tag IS NOT NULL AND octet_length(provider_message_id_auth_tag)=16
      AND provider_message_id_key_version IS NOT NULL AND length(provider_message_id_key_version)>0)
  );

COMMIT;
