import type { EditableDocumentBlock } from "./docx-document-extractor.js";
import { suggestDocxPassportField, type DocxPassportFieldScope, type DocxPassportFieldSuggestion } from "./docx-passport-field-suggestion.js";

export interface DocxPassportMappingItem {
  locator: string;
  text: string;
  kind: string;
  isLabelCell: boolean;
  context?: string;
  suggestion?: DocxPassportFieldSuggestion;
}

/**
 * Converts extracted DOCX blocks into value candidates for passport mapping.
 * A two-cell row is interpreted as label/value only when both cells contain text.
 * The label remains visible as context and is never offered as a fact value.
 */
export function buildDocxPassportMappingItems(blocks: readonly EditableDocumentBlock[]): DocxPassportMappingItem[] {
  const items: DocxPassportMappingItem[] = [];

  for (const block of blocks) {
    if (block.kind === "TABLE") {
      for (const row of block.rows ?? []) {
        const rowCells = row.cells ?? [];
        const cells = rowCells.filter((cell) => cell.text?.trim());
        const simpleLabelValueRow = rowCells.length === 2 && rowCells.every((cell) => cell.text?.trim());

        for (const [index, cell] of cells.entries()) {
          const labelCell = simpleLabelValueRow && index === 1 ? cells[0] : undefined;
          items.push({
            locator: cell.locator,
            text: cell.text,
            kind: "Ячейка таблицы",
            isLabelCell: simpleLabelValueRow && index === 0,
            ...(labelCell
              ? { context: labelCell.text, suggestion: suggestDocxPassportField(labelCell.text) }
              : {}),
          });
        }
      }
    } else if (block.text?.trim()) {
      items.push({
        locator: block.locator,
        text: block.text,
        kind: block.kind,
        isLabelCell: false,
      });
    }
  }

  return items;
}


export interface DocxPassportSuggestedMapping {
  locator: string;
  fieldKey: string;
  scope: DocxPassportFieldScope;
  subjectId: string;
}

/** Applies an explicitly selected passport subject to unambiguous suggestions of the same scope. */
export function buildDocxPassportSuggestedMappings(
  items: readonly DocxPassportMappingItem[],
  target: { scope: DocxPassportFieldScope; subjectId: string },
): DocxPassportSuggestedMapping[] {
  if (!target.subjectId.trim()) return [];
  return items.flatMap((item) => item.suggestion && item.suggestion.scope === target.scope
    ? [{ locator: item.locator, fieldKey: item.suggestion.fieldKey, scope: target.scope, subjectId: target.subjectId }]
    : []);
}
