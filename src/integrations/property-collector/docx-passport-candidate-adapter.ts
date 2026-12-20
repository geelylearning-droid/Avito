import type {
  PassportEvidence,
  PassportFactObservation,
  PassportScope,
} from "../../domain/property-passport.js";
import { mapPassportFactKey } from "./passport-candidate-adapter.js";
import type { EditableDocumentBlock, EditableDocumentExtraction } from "./docx-document-extractor.js";
import { parseDocxPassportInlineLabelValue } from "./docx-passport-field-suggestion.js";

export interface DocxPassportMapping {
  locator: string;
  fieldKey: string;
  scope: PassportScope;
  subjectId: string;
  confidence?: number;
  unit?: string;
}

export interface DocxPassportCandidateContext {
  sourceId: string;
  artifactId: string;
  observedAt: string;
  createId: (kind: "evidence" | "fact") => string;
}

export interface DocxPassportCandidateResult {
  evidence: PassportEvidence[];
  factCandidates: PassportFactObservation[];
  skipped: Array<{ locator: string; reason: string }>;
}

function resolveLocator(
  extraction: EditableDocumentExtraction,
  locator: string,
): { text: string; tableCell: boolean; rowExcerpt?: string } | undefined {
  for (const block of extraction.blocks) {
    if (block.locator === locator && block.text) return { text: block.text, tableCell: false };
    for (const row of block.rows ?? []) {
      const cell = row.cells.find((item) => item.locator === locator && item.text);
      if (cell?.text) {
        const rowExcerpt = row.cells.map((item) => item.text?.trim()).filter(Boolean).join(" | ");
        return { text: cell.text, tableCell: true, ...(rowExcerpt ? { rowExcerpt } : {}) };
      }
    }
  }
  return undefined;
}

/**
 * Converts operator-selected DOCX locations into passport candidates.
 * The document parser never guesses fact semantics, subject scope or subject ID.
 */
export function mapDocxToPassportCandidates(
  extraction: EditableDocumentExtraction,
  mappings: readonly DocxPassportMapping[],
  context: DocxPassportCandidateContext,
): DocxPassportCandidateResult {
  const evidence: PassportEvidence[] = [];
  const factCandidates: PassportFactObservation[] = [];
  const skipped: DocxPassportCandidateResult["skipped"] = [];
  const seen = new Set<string>();

  for (const mapping of mappings) {
    const located = resolveLocator(extraction, mapping.locator);
    if (!located) {
      skipped.push({ locator: mapping.locator, reason: "The mapped document location is missing or empty." });
      continue;
    }
    if (!mapping.subjectId.trim()) {
      skipped.push({ locator: mapping.locator, reason: "An explicit passport subject ID is required." });
      continue;
    }
    const inline = located.tableCell ? undefined : parseDocxPassportInlineLabelValue(located.text);
    const factValue = inline && inline.suggestion.fieldKey === mapping.fieldKey && inline.suggestion.scope === mapping.scope
      ? inline.value
      : located.text;
    const confidence = mapping.confidence ?? 0.7;
    if (!Number.isFinite(confidence) || confidence < 0 || confidence > 1) {
      skipped.push({ locator: mapping.locator, reason: "Confidence must be between 0 and 1." });
      continue;
    }

    let factKey: string;
    try {
      factKey = mapPassportFactKey(mapping.fieldKey, mapping.scope);
    } catch (error) {
      skipped.push({ locator: mapping.locator, reason: error instanceof Error ? error.message : "Fact key is not allowed for this scope." });
      continue;
    }
    const identity = [mapping.locator, factKey, mapping.scope, mapping.subjectId].join("|");
    if (seen.has(identity)) {
      skipped.push({ locator: mapping.locator, reason: "Duplicate mapping was ignored." });
      continue;
    }
    seen.add(identity);
    const evidenceId = context.createId("evidence");
    evidence.push({
      id: evidenceId,
      sourceId: context.sourceId,
      artifactId: context.artifactId,
      locatorKind: located.tableCell ? "TABLE_CELL" : "TEXT_EXCERPT",
      locator: mapping.locator,
      excerpt: (located.rowExcerpt ?? located.text).slice(0, 500),
    });
    factCandidates.push({
      id: context.createId("fact"),
      factKey,
      scope: mapping.scope,
      subjectId: mapping.subjectId,
      rawValue: factValue,
      normalizedValue: factValue,
      ...(mapping.unit ? { unit: mapping.unit } : {}),
      sourceId: context.sourceId,
      evidenceId,
      status: "CANDIDATE",
      extractionMethod: "DOCUMENT_PARSE",
      confidence,
      observedAt: context.observedAt,
    });
  }

  return { evidence, factCandidates, skipped };
}
