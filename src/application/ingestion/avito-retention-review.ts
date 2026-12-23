export interface AvitoRetentionReviewCutoffs {
  messagesBefore: string;
  conversationsBefore: string;
  processedWebhookBefore: string;
  syncRunsBefore: string;
}
export interface AvitoRetentionReviewRow {
  dataClass: string;
  status: string;
  rowCount: string;
}
export interface AvitoRetentionReviewQueryPort {
  query(sql: string, values: unknown[]): Promise<{ rows: AvitoRetentionReviewRow[] }>;
}
function validIso(value: string): boolean {
  return typeof value === "string" && /^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(?:\\.\\d{1,3})?Z$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
}
/**
 * Age-only, read-only inventory. Counts are NOT deletion candidates:
 * legal holds, backup obligations and policy approval are not represented in this schema.
 */
export async function readAvitoRetentionReview(
  client: AvitoRetentionReviewQueryPort,
  cutoffs: AvitoRetentionReviewCutoffs,
): Promise<AvitoRetentionReviewRow[]> {
  const requiredKeys = [
    "messagesBefore", "conversationsBefore", "processedWebhookBefore", "syncRunsBefore",
  ];
  if (!cutoffs || typeof cutoffs !== "object" || Array.isArray(cutoffs) ||
      Object.keys(cutoffs).sort().join(",") !== requiredKeys.slice().sort().join(",")) {
    throw new Error("Exactly four explicit UTC cutoffs are required");
  }
  for (const name of requiredKeys) {
    const value = cutoffs[name as keyof AvitoRetentionReviewCutoffs];
    if (!validIso(value)) throw new Error(`Invalid explicit UTC cutoff: ${name}`);
  }
  const result = await client.query(`
    SELECT data_class AS "dataClass", status, COUNT(*)::text AS "rowCount"
    FROM (
      SELECT 'message_bodies'::text AS data_class, 'older_than_cutoff'::text AS status
      FROM avito_conversation_messages
      WHERE body_ciphertext IS NOT NULL AND occurred_at < $1::timestamptz
      UNION ALL
      SELECT 'message_identifiers', 'older_than_cutoff'
      FROM avito_conversation_messages WHERE occurred_at < $1::timestamptz
      UNION ALL
      SELECT 'conversation_metadata', 'older_than_cutoff'
      FROM avito_conversations
      WHERE last_message_at IS NOT NULL AND last_message_at < $2::timestamptz
      UNION ALL
      SELECT 'conversation_identifiers', 'older_than_cutoff'
      FROM avito_conversations
      WHERE last_message_at IS NOT NULL AND last_message_at < $2::timestamptz
      UNION ALL
      SELECT 'webhook_processed_payloads', 'older_than_cutoff'
      FROM avito_webhook_inbox
      WHERE status='PROCESSED' AND processed_at < $3::timestamptz
      UNION ALL
      SELECT 'webhook_operational', status
      FROM avito_webhook_inbox WHERE status IN ('PENDING','RETRY','PROCESSING','DEAD_LETTER')
      UNION ALL
      SELECT 'sync_runs', status
      FROM avito_conversation_sync_runs
      WHERE completed_at IS NOT NULL AND completed_at < $4::timestamptz
      UNION ALL
      SELECT 'sync_runs', 'RUNNING'
      FROM avito_conversation_sync_runs WHERE status='RUNNING'
    ) AS review_rows
    GROUP BY data_class, status
    ORDER BY data_class, status
  `, [cutoffs.messagesBefore, cutoffs.conversationsBefore, cutoffs.processedWebhookBefore, cutoffs.syncRunsBefore]);
  return result.rows;
}
