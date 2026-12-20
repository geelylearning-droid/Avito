import { createHash } from "node:crypto";
import type { PropertyPassportVersion } from "../../domain/property-passport.js";
import type { OwnerContextMaterial, OwnerContextSourceReference } from "../content/ai-copywriter.js";
import { extractDocxDocument } from "../../integrations/property-collector/docx-document-extractor.js";
import { extractRtfDocument } from "../../integrations/property-collector/rtf-document-extractor.js";
import type { PostgresPropertyPassportStore, StoredPassportUploadArtifact } from "../../infrastructure/db/postgres-property-passport-store.js";

const DOCX_MEDIA_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const RTF_MEDIA_TYPES = new Set(["application/rtf", "text/rtf"]);
const MAX_CONTEXT_CHARACTERS = 32_000;
const MAX_DOCUMENT_CHARACTERS = 12_000;
const MAX_DOCUMENTS = 8;

export interface PassportOwnerContextResult {
  materials: OwnerContextMaterial[];
  sources: OwnerContextSourceReference[];
  issues: Array<{ code: string; severity: "REVIEW"; message: string; recordId?: string }>;
}
type StorePort = { getUploadArtifact?: PostgresPropertyPassportStore["getUploadArtifact"] };
type Extractor = typeof extractDocxDocument;

function truncateAtCodePointBoundary(value: string, maxCodeUnits: number): string {
  let end = Math.max(0, Math.min(value.length, Math.floor(maxCodeUnits)));
  if (end > 0 && end < value.length) {
    const previous = value.charCodeAt(end - 1);
    const next = value.charCodeAt(end);
    const splitsSurrogatePair = previous >= 0xd800 && previous <= 0xdbff &&
      next >= 0xdc00 && next <= 0xdfff;
    if (splitsSurrogatePair) end -= 1;
  }
  return value.slice(0, end).trimEnd();
}

function documentText(extraction: Awaited<ReturnType<Extractor>>): string {
  return extraction.blocks.map((block) => {
    if (block.kind === "TABLE") {
      return (block.rows ?? []).map((row) => row.cells.map((cell) => cell.text.trim()).filter(Boolean).join(" | "))
        .filter(Boolean).join("\n");
    }
    const value = block.text?.trim() ?? "";
    if (!value) return "";
    if (block.kind === "HEADING") return "#".repeat(Math.max(1, Math.min(6, block.level ?? 2))) + " " + value;
    if (block.kind === "LIST_ITEM") return "- " + value;
    return value;
  }).filter(Boolean).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** Re-extract owner-supplied DOCX/RTF materials from immutable stored bytes; never promotes them to allowedFacts. */
export async function loadPassportOwnerContext(
  version: PropertyPassportVersion,
  store: StorePort,
  extractor: Extractor = extractDocxDocument,
): Promise<PassportOwnerContextResult> {
  const result: PassportOwnerContextResult = { materials: [], sources: [], issues: [] };
  const snapshot = version.snapshot;
  const documents = snapshot.artifacts
    .filter((artifact) => artifact.mediaType === DOCX_MEDIA_TYPE || RTF_MEDIA_TYPES.has(artifact.mediaType))
    .sort((a, b) => b.capturedAt.localeCompare(a.capturedAt) || b.id.localeCompare(a.id));
  if (!documents.length) return result;
  if (!store.getUploadArtifact) {
    result.issues.push({
      code: "owner_context_store_unavailable",
      severity: "REVIEW",
      message: "Хранилище не предоставляет чтение оригиналов DOCX/RTF; генерация продолжена без исследовательских материалов.",
    });
    return result;
  }
  const selectedDocuments = documents.slice(0, MAX_DOCUMENTS);
  const perDocumentBudget = Math.min(MAX_DOCUMENT_CHARACTERS, Math.floor(MAX_CONTEXT_CHARACTERS / selectedDocuments.length));
  let remaining = MAX_CONTEXT_CHARACTERS;
  if (documents.length > MAX_DOCUMENTS) result.issues.push({
    code: "owner_context_document_limit", severity: "REVIEW",
    message: "В паспорте " + documents.length + " DOCX/RTF-источников; в генерацию включены " + MAX_DOCUMENTS + " самых новых по времени загрузки.",
  });

  // Give every selected source a fair share instead of letting old/large files consume the whole budget.
  for (const metadata of selectedDocuments) {
    const source = snapshot.sources.find((item) => item.id === metadata.sourceId);
    if (!source || source.accessStatus !== "ALLOWED") {
      result.issues.push({ code: "owner_context_source_unavailable", severity: "REVIEW",
        message: "DOCX/RTF-материал пропущен: источник отсутствует в паспорте или не разрешён для использования.", recordId: metadata.id });
      continue;
    }
    let stored: StoredPassportUploadArtifact | undefined;
    try { stored = await store.getUploadArtifact(version.passportId, metadata.id); }
    catch {
      result.issues.push({ code: "owner_context_artifact_unavailable", severity: "REVIEW",
        message: "Не удалось получить сохранённый DOCX/RTF-материал; генерация продолжена без него.", recordId: metadata.id });
      continue;
    }
    if (!stored) {
      result.issues.push({ code: "owner_context_artifact_missing", severity: "REVIEW",
        message: "Оригинальный DOCX/RTF не найден в хранилище; генерация продолжена без него.", recordId: metadata.id });
      continue;
    }
    const actualHash = createHash("sha256").update(stored.content).digest("hex");
    const consistent = stored.passportId === version.passportId &&
      stored.artifactId === metadata.id && stored.sourceId === metadata.sourceId &&
      stored.mediaType === metadata.mediaType &&
      stored.sha256.toLowerCase() === metadata.sha256.toLowerCase() &&
      actualHash === metadata.sha256.toLowerCase() && stored.byteSize === metadata.byteSize &&
      metadata.storageRef === "artifact:" + metadata.id;
    if (!consistent) {
      result.issues.push({ code: "owner_context_artifact_integrity_mismatch", severity: "REVIEW",
        message: "DOCX/RTF-материал пропущен: метаданные или SHA-256 не совпадают с текущей версией паспорта.", recordId: metadata.id });
      continue;
    }
    if (remaining <= 0) {
      result.issues.push({ code: "owner_context_budget_exceeded", severity: "REVIEW",
        message: "Лимит объёма контекста исчерпан; остальные DOCX/RTF-материалы не переданы модели.", recordId: metadata.id });
      break;
    }
    try {
      const extraction = metadata.mediaType === DOCX_MEDIA_TYPE
        ? await extractor(stored.content)
        : await extractRtfDocument(stored.content);
      const fullText = documentText(extraction);
      if (!fullText) {
        result.issues.push({ code: "owner_context_empty_document", severity: "REVIEW",
          message: "В DOCX/RTF не найден поддерживаемый текст; материал не передан модели.", recordId: metadata.id });
        continue;
      }
      const limit = Math.min(perDocumentBudget, remaining);
      const truncated = fullText.length > limit;
      const text = truncated ? truncateAtCodePointBoundary(fullText, limit) : fullText;
      result.materials.push({
        artifactId: metadata.id, sourceId: source.id, sourceTitle: source.title,
        sourceKind: source.kind, sourceAuthority: source.authority, evidenceClass: source.evidenceClass,
        capturedAt: metadata.capturedAt, sha256: metadata.sha256, text, truncated,
      });
      result.sources.push({
        artifactId: metadata.id, sourceId: source.id, sourceTitle: source.title,
        sha256: metadata.sha256, capturedAt: metadata.capturedAt,
        excerptCharacters: text.length, truncated,
      });
      remaining -= text.length;
      if (truncated) result.issues.push({ code: "owner_context_document_truncated", severity: "REVIEW",
        message: "DOCX/RTF-материал передан частично из-за ограничения размера контекста.", recordId: metadata.id });
    } catch {
      result.issues.push({ code: "owner_context_extraction_failed", severity: "REVIEW",
        message: "Не удалось повторно извлечь текст DOCX/RTF; генерация продолжена без этого материала.", recordId: metadata.id });
    }
  }
  return result;
}
