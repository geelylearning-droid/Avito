export type PassportFactKey =
  | "propertyType" | "rooms" | "areaM2" | "kitchenAreaM2"
  | "floor" | "floorsTotal" | "priceRubles" | "city" | "district"
  | "complex" | "address" | "renovation" | "layout" | "view"
  | "transport" | "infrastructure";

export type PassportFactStatus = "EXTRACTED_UNCONFIRMED" | "CONFLICTING";

export interface PassportFactSource {
  sourceName: string;
  lineNumber: number;
  quote: string;
  pageNumber?: number;
  extractionMethod?: "DOCX_TEXT" | "PDF_TEXT" | "PDF_OCR" | "TXT";
  confidence?: number;
}

export interface PassportFact {
  key: PassportFactKey;
  value: string | number;
  status: PassportFactStatus;
  sources: PassportFactSource[];
}

export interface PropertyPassportExtraction {
  status: "EXTRACTED" | "NEEDS_REVIEW" | "EMPTY";
  facts: PassportFact[];
  missingSuggestedFields: Array<"rooms" | "areaM2" | "priceRubles">;
  unsupportedLineCount: number;
  limitations: string[];
}

interface FieldDefinition {
  key: PassportFactKey;
  labels: readonly string[];
  kind: "text" | "number";
}

const FIELDS: readonly FieldDefinition[] = [
  { key: "propertyType", labels: ["тип объекта", "тип недвижимости", "объект"], kind: "text" },
  { key: "rooms", labels: ["комнат", "комнатность", "количество комнат"], kind: "number" },
  { key: "areaM2", labels: ["общая площадь", "площадь", "площадь объекта"], kind: "number" },
  { key: "kitchenAreaM2", labels: ["площадь кухни", "кухня"], kind: "number" },
  { key: "floor", labels: ["этаж"], kind: "number" },
  { key: "floorsTotal", labels: ["этажей в доме", "этажность", "всего этажей"], kind: "number" },
  { key: "priceRubles", labels: ["цена", "стоимость", "цена объекта"], kind: "number" },
  { key: "city", labels: ["город"], kind: "text" },
  { key: "district", labels: ["район"], kind: "text" },
  { key: "complex", labels: ["жилой комплекс", "жк"], kind: "text" },
  { key: "address", labels: ["адрес"], kind: "text" },
  { key: "renovation", labels: ["ремонт", "отделка"], kind: "text" },
  { key: "layout", labels: ["планировка"], kind: "text" },
  { key: "view", labels: ["вид из окна", "вид"], kind: "text" },
  { key: "transport", labels: ["транспорт", "транспортная доступность"], kind: "text" },
  { key: "infrastructure", labels: ["инфраструктура"], kind: "text" },
];

function normalizeLabel(value: string): string {
  return value.toLocaleLowerCase("ru-RU").replace(/ё/g, "е").replace(/\s+/g, " ").trim();
}

function normalizeValue(value: string, kind: FieldDefinition["kind"]): string | number | undefined {
  const trimmed = value.trim().replace(/[;,.]+$/, "").trim();
  if (!trimmed) return undefined;
  if (kind === "text") return trimmed;
  const numeric = trimmed.replace(/\s/g, "").replace(",", ".").match(/^\d+(?:\.\d+)?/);
  if (!numeric) return undefined;
  const parsed = Number(numeric[0]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

/**
 * Conservative first-pass parser for text already extracted from a property document.
 * It only accepts explicit "label: value" / "label — value" rows; narrative inference
 * and AI-generated facts are deliberately outside this trust boundary.
 */
export function extractPropertyPassportFacts(
  text: string,
  sourceName = "property-passport.txt",
  lineSources: Array<{ page?: number; extractionMethod?: "DOCX_TEXT" | "PDF_TEXT" | "PDF_OCR" | "TXT"; confidence?: number }> = [],
): PropertyPassportExtraction {
  if (typeof text !== "string" || text.trim().length === 0) {
    throw new Error("Текст паспорта объекта пуст");
  }
  if (text.length > 100_000) throw new Error("Текст паспорта объекта превышает 100 000 символов");
  if (sourceName.trim().length === 0 || sourceName.length > 180) {
    throw new Error("Некорректное имя исходного документа");
  }

  const byKey = new Map<PassportFactKey, PassportFact>();
  const labels = new Map<string, FieldDefinition>();
  for (const field of FIELDS) for (const label of field.labels) labels.set(normalizeLabel(label), field);

  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  let unsupportedLineCount = 0;
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]!.trim();
    if (!line) continue;
    const explicitMatch = /^([^:—–-]{1,70})\\s*[:—–-]\\s*(.+)$/.exec(line);
    let label: string;
    let rawValue: string;
    if (explicitMatch) {
      label = normalizeLabel(explicitMatch[1]!);
      rawValue = explicitMatch[2]!;
    } else {
      const normalizedLine = normalizeLabel(line);
      const matchedLabel = [...labels.keys()].sort((a, b) => b.length - a.length).find(candidate => normalizedLine.startsWith(candidate + " "));
      if (!matchedLabel) { unsupportedLineCount++; continue; }
      label = matchedLabel;
      rawValue = line.slice(matchedLabel.length).trim();
    }
    const definition = labels.get(label);
    if (!definition) { unsupportedLineCount++; continue; }
    const value = normalizeValue(rawValue, definition.kind);
    if (value === undefined) { unsupportedLineCount++; continue; }
    const source: PassportFactSource = { sourceName, lineNumber: index + 1, quote: line.slice(0, 300), ...(lineSources[index]?.page ? { pageNumber: lineSources[index]!.page } : {}), ...(lineSources[index]?.extractionMethod ? { extractionMethod: lineSources[index]!.extractionMethod } : {}), ...(lineSources[index]?.confidence !== undefined ? { confidence: lineSources[index]!.confidence } : {}) };
    const existing = byKey.get(definition.key);
    if (!existing) {
      byKey.set(definition.key, { key: definition.key, value, status: "EXTRACTED_UNCONFIRMED", sources: [source] });
    } else {
      existing.sources.push(source);
      if (String(existing.value).toLocaleLowerCase("ru-RU") !== String(value).toLocaleLowerCase("ru-RU")) {
        existing.status = "CONFLICTING";
      }
    }
  }

  const facts = [...byKey.values()].sort((a, b) => FIELDS.findIndex(x => x.key === a.key) - FIELDS.findIndex(x => x.key === b.key));
  const missingSuggestedFields = (["rooms", "areaM2", "priceRubles"] as const)
    .filter(key => !byKey.has(key));
  const hasConflicts = facts.some(fact => fact.status === "CONFLICTING");
  return {
    status: facts.length === 0 ? "EMPTY" : hasConflicts || missingSuggestedFields.length > 0 ? "NEEDS_REVIEW" : "EXTRACTED",
    facts,
    missingSuggestedFields,
    unsupportedLineCount,
    limitations: [
      "Извлечение основано только на явно подписанных строках; свободный текст не интерпретируется.",
      "Все извлечённые значения требуют подтверждения сотрудником и не считаются проверенными фактами.",
      "Для PDF сохраняется номер страницы исходного документа; для DOCX — номер абзаца.",
      "OCR-значения требуют обязательной ручной сверки; автоматическое извлечение сложных таблиц требует отдельной проверки.",
    ],
  };
}
