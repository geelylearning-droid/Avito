export interface AvitoEncryptionKeyUsageRow {
  tableName: string;
  keyColumn: string;
  keyVersion: string;
  rowCount: string;
}

export interface AvitoEncryptionAuditQueryPort {
  query<T extends Record<string, unknown> = Record<string, unknown>>(
    sql: string,
  ): Promise<{ rows: T[] }>;
}

/**
 * Read-only inventory of every persisted Avito ciphertext key-version column.
 * Returns aggregate counts only; never selects ciphertext, IDs, account IDs or payloads.
 */
export async function readAvitoEncryptionKeyUsage(
  client: AvitoEncryptionAuditQueryPort,
): Promise<AvitoEncryptionKeyUsageRow[]> {
  const result = await client.query<AvitoEncryptionKeyUsageRow>(`
    SELECT table_name AS "tableName",
           key_column AS "keyColumn",
           key_version AS "keyVersion",
           COUNT(*)::text AS "rowCount"
    FROM (
      SELECT 'avito_conversations'::text AS table_name,
             'provider_chat_id_key_version'::text AS key_column,
             COALESCE(NULLIF(provider_chat_id_key_version, ''), '<missing>') AS key_version
      FROM avito_conversations
      UNION ALL
      SELECT 'avito_conversation_messages',
             'provider_message_id_key_version',
             COALESCE(NULLIF(provider_message_id_key_version, ''), '<missing>')
      FROM avito_conversation_messages
      UNION ALL
      SELECT 'avito_conversation_messages',
             'encryption_key_version',
             COALESCE(NULLIF(encryption_key_version, ''), '<missing>')
      FROM avito_conversation_messages
      UNION ALL
      SELECT 'avito_webhook_inbox',
             'encryption_key_version',
             COALESCE(NULLIF(encryption_key_version, ''), '<missing>')
      FROM avito_webhook_inbox
    ) AS key_usage
    GROUP BY table_name, key_column, key_version
    ORDER BY table_name, key_column, key_version
  `);
  return result.rows;
}
