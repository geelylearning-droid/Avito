import type { EditableDocumentBlock } from "./docx-document-extractor.js";
import { parseDocxPassportInlineLabelValue, suggestDocxPassportField, type DocxPassportFieldScope, type DocxPassportFieldSuggestion } from "./docx-passport-field-suggestion.js";

export interface DocxPassportMappingItem {
  locator: string;
  text: string;
  kind: string;
  isLabelCell: boolean;
  isUnitCell?: boolean;
  isStatusCell?: boolean;
  context?: string;
  statusContext?: string;
  unit?: string;
  suggestion?: DocxPassportFieldSuggestion;
}

function normalizedUnit(value: string): string {
  return value.toLocaleLowerCase("ru").replace(/ё/g, "е").replace(/[²]/g, "2").replace(/[.,]/g, "").replace(/\s+/g, " ").trim();
}

function isKnownUnit(fieldKey: string, value: string): boolean {
  const unit = normalizedUnit(value);
  if (fieldKey === "property.area") return ["м2", "кв м", "квм"].includes(unit);
  if (fieldKey === "property.price") return ["₽", "руб", "рубль", "рубля", "рублей", "р"].includes(unit);
  return false;
}

function isRecognizedSourceStatus(value: string): boolean {
  const status = value.toLocaleLowerCase("ru").replace(/ё/g, "е").replace(/\s+/g, " ").trim();
  return [
    "подтверждено", "заявлено", "указан", "требует", "расхождение", "срок уже",
    "проверить", "не подтвержден", "не указан", "не добавлять", "нужен", "нужно",
    "в одном источнике", "в источниках встречаются",
  ].some((prefix) => status.startsWith(prefix));
}

/**
 * Converts extracted document blocks into value candidates.
 * Exact inline paragraph label/value pairs, two-cell label/value rows and
 * three-cell label/value/unit or label/value/source-status rows are supported
 * only when labels are exact and the trailing context is recognized.
 */
export function buildDocxPassportMappingItems(blocks: readonly EditableDocumentBlock[]): DocxPassportMappingItem[] {
  const items: DocxPassportMappingItem[] = [];

  for (const block of blocks) {
    if (block.kind === "TABLE") {
      for (const row of block.rows ?? []) {
        const rowCells = row.cells ?? [];
        const allPopulated = rowCells.length > 0 && rowCells.every((cell) => Boolean(cell.text?.trim()));
        const twoCellLabelValue = rowCells.length === 2 && allPopulated;
        const labelSuggestion = rowCells[0]?.text ? suggestDocxPassportField(rowCells[0].text) : undefined;
        const thirdCellText = rowCells[2]?.text;
        const threeCellLabelValueUnit = rowCells.length === 3 && allPopulated && Boolean(
          labelSuggestion && thirdCellText && isKnownUnit(labelSuggestion.fieldKey, thirdCellText),
        );
        const threeCellLabelValueStatus = rowCells.length === 3 && allPopulated && Boolean(
          labelSuggestion && thirdCellText && isRecognizedSourceStatus(thirdCellText),
        );
        const supportedThreeCellRow = threeCellLabelValueUnit || threeCellLabelValueStatus;
        const labelCell = twoCellLabelValue || supportedThreeCellRow ? rowCells[0] : undefined;
        const valueCell = labelCell ? rowCells[1] : undefined;
        const unitCell = threeCellLabelValueUnit ? rowCells[2] : undefined;
        const statusCell = threeCellLabelValueStatus ? rowCells[2] : undefined;

        for (const cell of rowCells) {
          if (!cell.text?.trim()) continue;
          if (labelCell && cell.locator === labelCell.locator) {
            items.push({ locator: cell.locator, text: cell.text, kind: "Ячейка таблицы", isLabelCell: true });
          } else if (labelCell && valueCell && cell.locator === valueCell.locator) {
            items.push({
              locator: cell.locator,
              text: cell.text,
              kind: "Ячейка таблицы",
              isLabelCell: false,
              context: labelCell.text,
              suggestion: labelSuggestion,
              ...(unitCell?.text ? { unit: unitCell.text.trim() } : {}),
              ...(statusCell?.text ? { statusContext: statusCell.text.trim() } : {}),
            });
          } else if (unitCell && cell.locator === unitCell.locator) {
            items.push({ locator: cell.locator, text: cell.text, kind: "Единица измерения", isLabelCell: false, isUnitCell: true });
          } else if (statusCell && cell.locator === statusCell.locator) {
            items.push({ locator: cell.locator, text: cell.text, kind: "Статус источника", isLabelCell: false, isStatusCell: true });
          } else {
            items.push({ locator: cell.locator, text: cell.text, kind: "Ячейка таблицы", isLabelCell: false });
          }
        }
      }
    } else if (block.text?.trim()) {
      const inline = parseDocxPassportInlineLabelValue(block.text);
      items.push({
        locator: block.locator,
        text: inline?.value ?? block.text,
        kind: block.kind,
        isLabelCell: false,
        ...(inline ? { context: inline.label, suggestion: inline.suggestion } : {}),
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
  unit?: string;
}

/** Applies an explicitly selected passport subject to unambiguous suggestions of the same scope. */
export function buildDocxPassportSuggestedMappings(
  items: readonly DocxPassportMappingItem[],
  target: { scope: DocxPassportFieldScope; subjectId: string },
): DocxPassportSuggestedMapping[] {
  if (!target.subjectId.trim()) return [];
  const suggestionCounts = new Map<string, number>();
  for (const item of items) {
    if (!item.suggestion || item.suggestion.scope !== target.scope) continue;
    const count = suggestionCounts.get(item.suggestion.fieldKey) ?? 0;
    suggestionCounts.set(item.suggestion.fieldKey, count + 1);
  }
  return items.flatMap((item) => item.suggestion && item.suggestion.scope === target.scope &&
      suggestionCounts.get(item.suggestion.fieldKey) === 1
    ? [{
        locator: item.locator,
        fieldKey: item.suggestion.fieldKey,
        scope: target.scope,
        subjectId: target.subjectId,
        ...(item.unit ? { unit: item.unit } : {}),
      }]
    : []);
}

/**
 * The passport has exactly one complex-level subject, so exact, unique
 * COMPLEX suggestions can be pre-mapped without asking the operator to pick
 * the same target repeatedly. BUILDING and LOT mappings remain explicit.
 */
export function buildDocxPassportComplexAutoMappings(
  items: readonly DocxPassportMappingItem[],
  complexSubjectId: string,
): DocxPassportSuggestedMapping[] {
  return buildDocxPassportSuggestedMappings(items, {
    scope: "COMPLEX",
    subjectId: complexSubjectId,
  });
}
