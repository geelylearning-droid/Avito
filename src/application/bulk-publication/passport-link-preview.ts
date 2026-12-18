import type { PassportArchiveDocumentResult } from "./passport-archive-import.js";

export interface BulkPassportBatchCandidate {
  id: string;
  sequenceNo: number;
  sourceId?: string;
  action: "CREATE" | "UPDATE_CANDIDATE" | "NOOP" | "CONFLICT";
}

export type BulkPassportLinkPreviewStatus =
  | "MATCHED_NEEDS_REVIEW"
  | "PASSPORT_EXTRACTION_FAILED"
  | "ARCHIVE_SOURCE_ID_MISSING"
  | "DUPLICATE_ARCHIVE_SOURCE_ID"
  | "BATCH_ITEM_NOT_FOUND"
  | "DUPLICATE_BATCH_SOURCE_ID"
  | "BATCH_ITEM_CONFLICT"
  | "BATCH_ITEM_NOOP";

export interface BulkPassportLinkPreview {
  sourceId?: string;
  filePath: string;
  documentType: "PDF" | "DOCX";
  sha256: string;
  status: BulkPassportLinkPreviewStatus;
  itemId?: string;
  sequenceNo?: number;
  message: string;
}

/**
 * Build a deterministic, exact-ID-only preview between a passport ZIP manifest
 * and persisted batch rows. This is deliberately not a property/passport link:
 * extraction success is not employee review, and source IDs are not property IDs.
 */
export function previewBulkPassportLinks(
  batchItems: readonly BulkPassportBatchCandidate[],
  documents: readonly PassportArchiveDocumentResult[],
): readonly BulkPassportLinkPreview[] {
  const batchBySourceId = new Map<string, BulkPassportBatchCandidate[]>();
  for (const item of batchItems) {
    const sourceId = item.sourceId?.trim();
    if (!sourceId) continue;
    const matches = batchBySourceId.get(sourceId) ?? [];
    matches.push(item);
    batchBySourceId.set(sourceId, matches);
  }

  const archiveCounts = new Map<string, number>();
  for (const document of documents) {
    const sourceId = document.sourceId.trim();
    if (sourceId) archiveCounts.set(sourceId, (archiveCounts.get(sourceId) ?? 0) + 1);
  }

  return documents.map((document): BulkPassportLinkPreview => {
    const sourceId = document.sourceId.trim();
    const base = {
      ...(sourceId ? { sourceId } : {}),
      filePath: document.filePath,
      documentType: document.documentType,
      sha256: document.sha256,
    };

    if (!sourceId) {
      return { ...base, status: "ARCHIVE_SOURCE_ID_MISSING", message: "В записи архива отсутствует стабильный source_id." };
    }
    if ((archiveCounts.get(sourceId) ?? 0) > 1) {
      return { ...base, status: "DUPLICATE_ARCHIVE_SOURCE_ID", message: "В архиве несколько паспортов с одним source_id; автоматическое сопоставление запрещено." };
    }

    const matches = batchBySourceId.get(sourceId) ?? [];
    if (matches.length === 0) {
      return { ...base, status: "BATCH_ITEM_NOT_FOUND", message: "В выбранном пакете нет строки с точным совпадением source_id." };
    }
    if (matches.length > 1) {
      return { ...base, status: "DUPLICATE_BATCH_SOURCE_ID", message: "В пакете несколько строк с этим source_id; требуется разбор конфликта." };
    }

    const item = matches[0]!;
    const itemRef = { itemId: item.id, sequenceNo: item.sequenceNo };
    if (item.action === "CONFLICT") {
      return { ...base, ...itemRef, status: "BATCH_ITEM_CONFLICT", message: "Строка пакета уже имеет конфликт импорта; паспорт к ней не привязан." };
    }
    if (item.action === "NOOP") {
      return { ...base, ...itemRef, status: "BATCH_ITEM_NOOP", message: "Строка помечена как NOOP; сопоставление паспорта отложено." };
    }
    if (document.status === "NEEDS_REVIEW") {
      return { ...base, ...itemRef, status: "PASSPORT_EXTRACTION_FAILED", message: document.message };
    }
    return {
      ...base,
      ...itemRef,
      status: "MATCHED_NEEDS_REVIEW",
      message: "Найдено точное совпадение source_id. Текст паспорта извлечён, но сотрудник ещё должен проверить документ и связать его с объектом.",
    };
  }).sort((a, b) =>
    (a.sequenceNo ?? Number.MAX_SAFE_INTEGER) - (b.sequenceNo ?? Number.MAX_SAFE_INTEGER)
    || (a.sourceId ?? "").localeCompare(b.sourceId ?? "")
    || a.filePath.localeCompare(b.filePath),
  );
}
