import {
  fingerprintBulkHeaders,
  mapBulkRows,
  type BulkFieldMappingDefinition,
  type BulkMappedRow,
} from "../../application/bulk-publication/field-mapping.js";
import type { BulkBatchDb } from "./postgres-bulk-publication-batch-store.js";

export interface ProcessedBulkMappingChunk {
  batchId: string;
  processedItems: number;
  nextSequence: number;
  completed: boolean;
}

function objectValue(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function json(value: unknown): string {
  const serialized = JSON.stringify(value);
  if (serialized === undefined) throw new Error("Mapping output must be JSON serializable.");
  return serialized;
}

function validDefinition(value: unknown): value is BulkFieldMappingDefinition {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

/**
 * Applies an immutable mapping snapshot to one bounded chunk.
 * Each chunk is a single transaction: a crash rolls it back, and the persisted
 * cursor resumes from the first unprocessed source row. No listing is created.
 */
export class PostgresBulkPublicationMappingApplicationStore {
  constructor(private readonly db: BulkBatchDb) {}

  async processNextChunk(chunkSize = 100): Promise<ProcessedBulkMappingChunk | undefined> {
    if (!Number.isInteger(chunkSize) || chunkSize < 1 || chunkSize > 250) {
      throw new Error("chunkSize must be between 1 and 250.");
    }
    const client = await this.db.connect();
    try {
      await client.query("BEGIN");
      const batchResult = await client.query(
        `SELECT b.id::text, b.created_by_user_id::text, b.source_file_name,
                b.source_format, b.source_sha256, b.total_items, b.mapping_next_sequence,
                s.source_headers, s.source_header_fingerprint, s.mapping_definition,
                s.snapshot_sha256, s.template_version AS snapshot_template_version,
                s.template_definition_sha256, t.template_key, t.template_version AS stored_template_version
         FROM bulk_publication_batches b
         INNER JOIN bulk_publication_batch_mapping_snapshots s
           ON s.batch_id=b.id AND s.owner_user_id=b.created_by_user_id
         INNER JOIN bulk_publication_mapping_templates t
           ON t.id=s.template_id AND t.owner_user_id=s.owner_user_id
         WHERE b.status='COMPLETED' AND b.mapping_status IN ('QUEUED','RUNNING')
         ORDER BY b.created_at, b.id
         LIMIT 1 FOR UPDATE OF b SKIP LOCKED`,
      );
      const batch = batchResult.rows[0];
      if (!batch) {
        await client.query("COMMIT");
        return undefined;
      }

      const batchId = String(batch.id);
      const ownerUserId = String(batch.created_by_user_id);
      const headers = batch.source_headers;
      const definition = batch.mapping_definition;
      const snapshotSha256 = String(batch.snapshot_sha256).trim();
      const sourceHeaderFingerprint = String(batch.source_header_fingerprint).trim();
      const snapshotTemplateVersion = Number(batch.snapshot_template_version);
      const storedTemplateVersion = Number(batch.stored_template_version);
      const templateKey = String(batch.template_key);
      const templateDefinitionSha256 = String(batch.template_definition_sha256).trim();
      if (!Array.isArray(headers) || headers.length < 1 || headers.some((h) => typeof h !== "string")
        || !validDefinition(definition)
        || fingerprintBulkHeaders(headers as string[]) !== sourceHeaderFingerprint
        || sourceHeaderFingerprint !== definition.headerFingerprint
        || definition.templateId !== templateKey
        || definition.templateVersion !== snapshotTemplateVersion
        || snapshotTemplateVersion !== storedTemplateVersion
        || !/^[0-9a-f]{64}$/.test(templateDefinitionSha256)
        || !/^[0-9a-f]{64}$/.test(snapshotSha256)) {
        await client.query(
          `UPDATE bulk_publication_batches SET mapping_status='FAILED', updated_at=now()
           WHERE id=$1::uuid`,
          [batchId],
        );
        await client.query(
          `INSERT INTO bulk_publication_batch_events(batch_id, actor_user_id, event_type, payload)
           VALUES ($1::uuid,$2::uuid,'BATCH_MAPPING_FAILED',$3::jsonb)`,
          [batchId, ownerUserId, json({ code: "MAPPING_SNAPSHOT_INVALID" })],
        );
        await client.query("COMMIT");
        return { batchId, processedItems: 0, nextSequence: Number(batch.mapping_next_sequence), completed: false };
      }

      const startSequence = Number(batch.mapping_next_sequence);
      const rowsResult = await client.query(
        `SELECT id::text, sequence_no, row_number, action, status, value_payload, issues
         FROM bulk_publication_batch_items
         WHERE batch_id=$1::uuid AND sequence_no >= $2 AND mapping_status='PENDING'
         ORDER BY sequence_no
         LIMIT $3 FOR UPDATE`,
        [batchId, startSequence, chunkSize],
      );
      const rows = rowsResult.rows;
      if (rows.length === 0) {
        await this.finishBatch(client, batchId, ownerUserId, Number(batch.total_items));
        await client.query("COMMIT");
        return { batchId, processedItems: 0, nextSequence: Number(batch.total_items) + 1, completed: true };
      }

      const eligible = rows.filter((row) => String(row.status) === "NEEDS_REVIEW" && String(row.action) !== "NOOP");
      const mappedRows = eligible.length
        ? mapBulkRows(eligible.map((row) => ({
            rowNumber: Number(row.row_number),
            values: objectValue(row.value_payload) as Record<string, string>,
          })), headers as string[], definition)
        : [];
      const mappedByRow = new Map<number, BulkMappedRow>(mappedRows.map((row) => [row.rowNumber, row]));
      const mappedAt = new Date().toISOString();

      for (const row of rows) {
        const itemId = String(row.id);
        const rowNumber = Number(row.row_number);
        const existingIssues = Array.isArray(row.issues) ? row.issues as Array<Record<string, unknown>> : [];
        if (String(row.status) !== "NEEDS_REVIEW" || String(row.action) === "NOOP") {
          await client.query(
            `UPDATE bulk_publication_batch_items
             SET mapping_status='SKIPPED', mapping_processed_at=now(), updated_at=now()
             WHERE id=$1::uuid AND batch_id=$2::uuid AND mapping_status='PENDING'`,
            [itemId, batchId],
          );
          continue;
        }
        const mapped = mappedByRow.get(rowNumber);
        if (!mapped) throw new Error("Mapped row result is missing for source row " + rowNumber + ".");
        const provenance = Object.fromEntries(Object.entries(mapped.provenance).map(([field, detail]) => [
          field,
          {
            ...detail,
            sourceFileName: String(batch.source_file_name),
            sourceFormat: String(batch.source_format),
            sourceFileSha256: String(batch.source_sha256).trim(),
            sourceRowNumber: rowNumber,
            batchId,
            mappingSnapshotSha256: snapshotSha256,
            mappedAt,
          },
        ]));
        const retainedIssues = existingIssues.filter((issue) => issue.code !== "property_mapping_required");
        const mergedIssues = mapped.readiness === "BLOCKED"
          ? [...retainedIssues, ...mapped.issues]
          : retainedIssues;
        const mappingStatus = mapped.readiness === "BLOCKED" ? "BLOCKED" : "APPLIED";
        const itemStatus = mapped.readiness === "BLOCKED" ? "BLOCKED" : "NEEDS_REVIEW";
        await client.query(
          `UPDATE bulk_publication_batch_items
           SET mapping_status=$3, status=$4, mapped_payload=$5::jsonb,
               field_provenance=$6::jsonb, mapping_issues=$7::jsonb,
               mapping_snapshot_sha256=$8, issues=$9::jsonb,
               mapping_processed_at=now(), updated_at=now()
           WHERE id=$1::uuid AND batch_id=$2::uuid AND mapping_status='PENDING'`,
          [itemId, batchId, mappingStatus, itemStatus, json(mapped.fields), json(provenance),
            json(mapped.issues), snapshotSha256, json(mergedIssues)],
        );
      }

      const lastSequence = Number(rows[rows.length - 1]?.sequence_no ?? startSequence);
      const nextSequence = lastSequence + 1;
      const remaining = await client.query(
        `SELECT COUNT(*)::int AS count
         FROM bulk_publication_batch_items
         WHERE batch_id=$1::uuid AND mapping_status='PENDING'`,
        [batchId],
      );
      const isComplete = Number(remaining.rows[0]?.count ?? 0) === 0;
      await client.query(
        `UPDATE bulk_publication_batches
         SET mapping_status=$2, mapping_next_sequence=$3,
             mapping_started_at=COALESCE(mapping_started_at,now()),
             mapping_completed_at=CASE WHEN $2='COMPLETED' THEN now() ELSE NULL END,
             updated_at=now()
         WHERE id=$1::uuid`,
        [batchId, isComplete ? "COMPLETED" : "RUNNING", nextSequence],
      );
      if (isComplete) await this.reconcileDuplicateSourceIds(client, batchId);
      await client.query(
        `INSERT INTO bulk_publication_batch_events(batch_id, actor_user_id, event_type, payload)
         VALUES ($1::uuid,$2::uuid,$3,$4::jsonb)`,
        [batchId, ownerUserId, isComplete ? "BATCH_MAPPING_COMPLETED" : "BATCH_MAPPING_CHUNK_COMPLETED",
          json({ processedItems: rows.length, nextSequence, remainingItems: Number(remaining.rows[0]?.count ?? 0) })],
      );
      await client.query("COMMIT");
      return { batchId, processedItems: rows.length, nextSequence, completed: isComplete };
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  private async finishBatch(client: { query(sql: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> },
    batchId: string, ownerUserId: string, totalItems: number): Promise<void> {
    await this.reconcileDuplicateSourceIds(client, batchId);
    await client.query(
      `UPDATE bulk_publication_batches
       SET mapping_status='COMPLETED', mapping_next_sequence=$2,
           mapping_started_at=COALESCE(mapping_started_at,now()), mapping_completed_at=now(), updated_at=now()
       WHERE id=$1::uuid`,
      [batchId, totalItems + 1],
    );
    await client.query(
      `INSERT INTO bulk_publication_batch_events(batch_id, actor_user_id, event_type, payload)
       VALUES ($1::uuid,$2::uuid,'BATCH_MAPPING_COMPLETED',$3::jsonb)`,
      [batchId, ownerUserId, json({ processedItems: 0, nextSequence: totalItems + 1, remainingItems: 0 })],
    );
  }

  private async reconcileDuplicateSourceIds(
    client: { query(sql: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> },
    batchId: string,
  ): Promise<void> {
    await client.query(
      `WITH duplicate_ids AS (
         SELECT mapped_payload->>'sourceId' AS source_id
         FROM bulk_publication_batch_items
         WHERE batch_id=$1::uuid AND mapping_status IN ('APPLIED','BLOCKED')
           AND mapped_payload ? 'sourceId'
         GROUP BY mapped_payload->>'sourceId'
         HAVING COUNT(*) > 1
       )
       UPDATE bulk_publication_batch_items item
       SET status='BLOCKED', mapping_status='BLOCKED',
           mapping_issues=CASE
             WHEN EXISTS (
               SELECT 1 FROM jsonb_array_elements(item.mapping_issues) issue
               WHERE issue->>'code'='mapping_duplicate_source_id'
             ) THEN item.mapping_issues
             ELSE item.mapping_issues || jsonb_build_array(jsonb_build_object(
               'code','mapping_duplicate_source_id',
               'message','Stable source ID repeats in this batch.',
               'targetField','sourceId'
             ))
           END,
           updated_at=now()
       WHERE item.batch_id=$1::uuid
         AND item.mapped_payload->>'sourceId' IN (SELECT source_id FROM duplicate_ids)`,
      [batchId],
    );
  }
}
