import * as mammoth from "mammoth";

export const PASSPORT_PARSER_VERSION = "passport-parser-v2";
const MAX_TEXT_LENGTH = 1_000_000;

export function normalizePassportText(value: string): string {
  // Mammoth separates DOCX table cells with tabs. Keep that delimiter intact:
  // collapsing it to spaces makes the label/value/status relationship ambiguous.
  const normalized = value
    .replace(/\u0000/g, "")
    .replace(/\r\n?/g, "\n")
    .replace(/\u00a0/g, " ")
    .replace(/[ ]{2,}/g, " ");
  const compact = normalized
    .split("\n")
    .map(line => line.trim())
    .filter((line, index, lines) => line.length > 0 || (index > 0 && lines[index - 1] !== ""))
    .join("\n")
    .trim();
  if (!compact) throw new Error("В документе не найден текст. Проверьте, что PDF содержит текстовый слой; сканированные документы без OCR не поддерживаются.");
  if (compact.length > MAX_TEXT_LENGTH) throw new Error("Извлечённый текст превышает допустимый размер 1 МБ.");
  return compact;
}

export async function extractPassportText(fileName: string, mimeType: string, bytes: Buffer): Promise<string> {
  const extension = fileName.toLowerCase().split(".").pop();
  if (!bytes.length || bytes.length > 10 * 1024 * 1024) throw new Error("Файл паспорта должен быть размером от 1 байта до 10 МБ.");
  if (extension === "docx") {
    if (bytes.subarray(0, 4).toString("binary") !== "PK\u0003\u0004") throw new Error("Файл не является корректным DOCX (неверная сигнатура ZIP).");
    if (mimeType && mimeType !== "application/octet-stream" && mimeType !== "application/vnd.openxmlformats-officedocument.wordprocessingml.document") throw new Error("Тип файла не соответствует DOCX.");
    const result = await mammoth.extractRawText({ buffer: bytes });
    return normalizePassportText(result.value);
  }
  if (extension === "pdf") {
    if (bytes.subarray(0, 5).toString("ascii") !== "%PDF-") throw new Error("Файл не является корректным PDF.");
    if (mimeType && mimeType !== "application/octet-stream" && mimeType !== "application/pdf") throw new Error("Тип файла не соответствует PDF.");
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const task = pdfjs.getDocument({ data: new Uint8Array(bytes), useSystemFonts: true });
    try {
      const document = await task.promise;
      if (document.numPages > 100) throw new Error("PDF содержит более 100 страниц; разделите паспорт на несколько файлов.");
      const pages: string[] = [];
      for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
        const page = await document.getPage(pageNumber);
        const content = await page.getTextContent();
        pages.push(content.items.flatMap(item => "str" in item ? [item.str] : []).join(" "));
      }
      return normalizePassportText(pages.join("\n"));
    } finally {
      await task.destroy();
    }
  }
  throw new Error("Поддерживаются только текстовые файлы DOCX и PDF.");
}

function capture(text: string, pattern: RegExp): string | undefined {
  const match = pattern.exec(text);
  return match?.[1]?.trim().replace(/\s+/g, " ");
}

type PassportField =
  | "city" | "district" | "complex" | "address" | "rooms" | "area"
  | "kitchenArea" | "price" | "floor" | "floorsTotal" | "features" | "transport" | "windowOrientation";

const TABLE_LABELS: Record<string, PassportField> = {
  "город": "city",
  "населенный пункт": "city",
  "район": "district",
  "микрорайон": "district",
  "жк": "complex",
  "жилой комплекс": "complex",
  "название комплекса": "complex",
  "название проекта": "complex",
  "адрес": "address",
  "местоположение": "address",
  "комнатность": "rooms",
  "количество комнат": "rooms",
  "комнат": "rooms",
  "общая площадь": "area",
  "площадь квартиры": "area",
  "площадь": "area",
  "площадь кухни": "kitchenArea",
  "площадь кухни / кухни-гостиной": "kitchenArea",
  "кухня": "kitchenArea",
  "цена": "price",
  "стоимость": "price",
  "этаж": "floor",
  "этажность": "floorsTotal",
  "этажей в доме": "floorsTotal",
  "особенности": "features",
  "преимущества": "features",
  "транспорт": "transport",
  "транспорт и инфраструктура": "transport",
  "инфраструктура": "transport",
  "ориентация окон": "windowOrientation",
  "окна": "windowOrientation",
};

function normalizeLabel(value: string): string {
  return value.toLocaleLowerCase("ru").replace(/\s+/g, " ").trim().replace(/[：:]$/, "");
}

function normalizeFieldValue(field: PassportField, rawValue: string): string | undefined {
  const value = rawValue.replace(/\s+/g, " ").trim();
  if (!value || /^(?:не указано|не указана|не указан|не указаны|нужен|нужна|нет данных|[-—])$/i.test(value)) {
    return undefined;
  }

  if (field === "rooms") {
    const match = /^(\d{1,2})$/.exec(value);
    return match?.[1];
  }
  if (field === "area" || field === "kitchenArea") {
    const match = /^(\d{1,3}(?:[.,]\d{1,2})?)(?:\s*(?:м²|м2|кв\.?\s*м))?$/i.exec(value);
    return match?.[1]?.replace(",", ".");
  }
  if (field === "price") {
    const match = /^([\d\s.,]+?)(?:\s*(?:руб\.?|₽))?$/i.exec(value);
    return match?.[1]?.replace(/[\s.,]/g, "") || undefined;
  }
  if (field === "floor") {
    const match = /^(\d{1,2})(?:\s*(?:из|\/)\s*\d{1,3})?$/.exec(value);
    return match?.[1];
  }
  if (field === "floorsTotal") {
    // A range or conflicting source summary is not a single confirmed floor count.
    return /^\d{1,3}$/.test(value) ? value : undefined;
  }
  return value;
}

function extractTableSuggestions(source: string): Record<string, string> {
  const result: Record<string, string> = {};
  const lines = source.split("\n").map(line => line.trim()).filter(Boolean);

  // Mammoth's extractRawText emits table cells as separate paragraphs (newlines),
  // not tabs. Support both the tab-delimited representation and this real output.
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index] ?? "";
    const cells = line.includes("\t") ? line.split("\t").map(cell => cell.trim()) : [line];
    if (cells.length >= 2) {
      const field = TABLE_LABELS[normalizeLabel(cells[0] ?? "")];
      if (field && !result[field]) {
        const value = normalizeFieldValue(field, cells[1] ?? "");
        if (value) result[field] = value;
      }
      continue;
    }

    const field = TABLE_LABELS[normalizeLabel(line)];
    if (!field || result[field]) continue;
    const next = lines[index + 1] ?? "";
    // A following label/header is not a value. The status/third cell is ignored.
    if (!next || TABLE_LABELS[normalizeLabel(next)] || /^(?:поле|значение|статус|комментарий)$/i.test(next)) continue;
    const value = normalizeFieldValue(field, next);
    if (value) result[field] = value;
  }
  return result;
}

export function extractPassportSuggestions(text: string): Record<string, string> {
  const source = text.replace(/\u00a0/g, " ");
  const result = extractTableSuggestions(source);
  // Some property passports include the city only as part of a fully written address.
  // Extract it only from an explicit Russian city prefix; never infer it from the complex name.
  if (!result.city && result.address) {
    const city = /^(?:г\.?|город)\s*([А-ЯЁ][А-ЯЁа-яё-]+(?:\s+[А-ЯЁа-яё-]+){0,2})\s*[,;]/i.exec(result.address);
    if (city?.[1]) result.city = city[1].trim();
  }
  const fields: Array<[PassportField, RegExp]> = [
    ["city", /(?:^|\n)\s*(?:город|насел[её]нный пункт)\s*[:—-]\s*([^\n;]+)/i],
    ["district", /(?:^|\n)\s*(?:район|микрорайон)\s*[:—-]\s*([^\n;]+)/i],
    ["complex", /(?:^|\n)\s*(?:жк|жилой комплекс|название комплекса|название проекта)\s*[:—-]\s*([^\n;]+)/i],
    ["address", /(?:^|\n)\s*(?:адрес|местоположение)\s*[:—-]\s*([^\n;]+)/i],
    ["rooms", /(?:^|\n)\s*(?:комнатность|количество комнат|комнат)\s*[:—-]\s*([^\n;]+)/i],
    ["area", /(?:^|\n)\s*(?:общая площадь|площадь квартиры|площадь)\s*[:—-]\s*([^\n;]+)/i],
    ["kitchenArea", /(?:^|\n)\s*(?:площадь кухни|кухня)\s*[:—-]\s*([^\n;]+)/i],
    ["price", /(?:^|\n)\s*(?:цена|стоимость)\s*[:—-]\s*([^\n;]+)/i],
    ["floor", /(?:^|\n)\s*этаж\s*[:—-]\s*([^\n;]+)/i],
    ["floorsTotal", /(?:^|\n)\s*(?:этажность|этажей в доме)\s*[:—-]\s*([^\n;]+)/i],
    ["features", /(?:^|\n)\s*(?:особенности|преимущества|характеристики)\s*[:—-]\s*([^\n]+)/i],
    ["transport", /(?:^|\n)\s*(?:транспорт и инфраструктура|транспорт|инфраструктура)\s*[:—-]\s*([^\n]+)/i],
    ["windowOrientation", /(?:^|\n)\s*(?:ориентация окон|окна)\s*[:—-]\s*([^\n;]+)/i],
  ];

  for (const [key, pattern] of fields) {
    if (result[key]) continue;
    const rawValue = capture(source, pattern);
    if (!rawValue) continue;
    const value = normalizeFieldValue(key, rawValue);
    if (value) result[key] = value;
  }
  return result;
}

/** Validate the exact values an employee reviewed against the passport suggestions. */
export function validateReviewedPassportFields(suggestions: Record<string, string>, submitted: unknown): Record<string, string> {
  if (!submitted || typeof submitted !== "object" || Array.isArray(submitted)) throw new Error("Не переданы подтверждённые поля паспорта.");
  const input = submitted as Record<string, unknown>;
  const reviewed: Record<string, string> = {};
  for (const key of Object.keys(suggestions)) {
    const value = input[key];
    if (typeof value !== "string" || !value.trim()) throw new Error(`Не подтверждено поле паспорта: ${key}.`);
    reviewed[key] = value.trim();
  }
  if (Object.keys(reviewed).length === 0) throw new Error("В паспорте нет распознанных полей для подтверждения.");
  return reviewed;
}

/** Prevent generation from using values that differ from the employee-reviewed snapshot. */
export function reviewedPassportFieldsMatch(reviewed: Record<string, string>, submitted: Record<string, unknown>): boolean {
  return Object.entries(reviewed).every(([key, value]) => typeof submitted[key] === "string" && submitted[key].trim() === value);
}


/**
 * Return every distinct parseable value for each known field.
 * Unlike the single-value suggestion API, this preserves contradictions for review.
 */
export function extractPassportFieldCandidates(text: string): Record<string, string[]> {
  const source = normalizePassportText(text);
  const candidates: Record<string, string[]> = {};
  const add = (field: PassportField, raw: string): void => {
    const value = normalizeFieldValue(field, raw);
    if (!value) return;
    const values = candidates[field] ?? (candidates[field] = []);
    if (!values.includes(value)) values.push(value);
  };

  const lines = source.split("\n").map(line => line.trim()).filter(Boolean);
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index] ?? "";
    if (line.includes("\t")) {
      const cells = line.split("\t").map(cell => cell.trim());
      const field = TABLE_LABELS[normalizeLabel(cells[0] ?? "")];
      if (field && cells[1]) add(field, cells[1]);
      continue;
    }
    const field = TABLE_LABELS[normalizeLabel(line)];
    if (field) {
      const next = lines[index + 1] ?? "";
      if (next && !TABLE_LABELS[normalizeLabel(next)] &&
          !/^(?:поле|значение|статус|комментарий)$/i.test(next)) {
        add(field, next);
      }
    }
  }

  const patterns: Array<[PassportField, RegExp]> = [
    ["city", /(?:^|\n)\s*(?:город|насел[её]нный пункт)\s*[:—-]\s*([^\n;]+)/gi],
    ["district", /(?:^|\n)\s*(?:район|микрорайон)\s*[:—-]\s*([^\n;]+)/gi],
    ["complex", /(?:^|\n)\s*(?:жк|жилой комплекс|название комплекса|название проекта)\s*[:—-]\s*([^\n;]+)/gi],
    ["address", /(?:^|\n)\s*(?:адрес|местоположение)\s*[:—-]\s*([^\n;]+)/gi],
    ["rooms", /(?:^|\n)\s*(?:комнатность|количество комнат|комнат)\s*[:—-]\s*([^\n;]+)/gi],
    ["area", /(?:^|\n)\s*(?:общая площадь|площадь квартиры|площадь)\s*[:—-]\s*([^\n;]+)/gi],
    ["kitchenArea", /(?:^|\n)\s*(?:площадь кухни|кухня)\s*[:—-]\s*([^\n;]+)/gi],
    ["price", /(?:^|\n)\s*(?:цена|стоимость)\s*[:—-]\s*([^\n;]+)/gi],
    ["floor", /(?:^|\n)\s*этаж\s*[:—-]\s*([^\n;]+)/gi],
    ["floorsTotal", /(?:^|\n)\s*(?:этажность|этажей в доме)\s*[:—-]\s*([^\n;]+)/gi],
    ["features", /(?:^|\n)\s*(?:особенности|преимущества|характеристики)\s*[:—-]\s*([^\n]+)/gi],
    ["transport", /(?:^|\n)\s*(?:транспорт и инфраструктура|транспорт|инфраструктура)\s*[:—-]\s*([^\n]+)/gi],
    ["windowOrientation", /(?:^|\n)\s*(?:ориентация окон|окна)\s*[:—-]\s*([^\n;]+)/gi],
  ];
  for (const [field, pattern] of patterns) {
    for (const match of source.matchAll(pattern)) {
      if (match[1]) add(field, match[1]);
    }
  }

  return candidates;
}
