import * as mammoth from "mammoth";

export const PASSPORT_PARSER_VERSION = "passport-parser-v1";
const MAX_TEXT_LENGTH = 1_000_000;

export function normalizePassportText(value: string): string {
  const normalized = value.replace(/\u0000/g, "").replace(/\r\n?/g, "\n").replace(/[\t\u00a0]+/g, " ").replace(/[ ]{2,}/g, " ");
  const compact = normalized.split("\n").map(line => line.trim()).filter((line, index, lines) => line.length > 0 || (index > 0 && lines[index - 1] !== "")).join("\n").trim();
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

export function extractPassportSuggestions(text: string): Record<string, string> {
  const source = text.replace(/\u00a0/g, " ");
  const result: Record<string, string> = {};
  const fields: Array<[string, RegExp]> = [
    ["city", /(?:^|\n)\s*(?:город|насел[её]нный пункт)\s*[:—-]\s*([^\n;]+)/i],
    ["district", /(?:^|\n)\s*(?:район|микрорайон)\s*[:—-]\s*([^\n;]+)/i],
    ["complex", /(?:^|\n)\s*(?:жк|жилой комплекс|название комплекса)\s*[:—-]\s*([^\n;]+)/i],
    ["address", /(?:^|\n)\s*(?:адрес|местоположение)\s*[:—-]\s*([^\n;]+)/i],
    ["rooms", /(?:^|\n)\s*(?:комнатность|количество комнат|комнат)\s*[:—-]\s*(\d{1,2})/i],
    ["area", /(?:^|\n)\s*(?:общая площадь|площадь квартиры|площадь)\s*[:—-]\s*(\d{1,3}(?:[.,]\d{1,2})?)/i],
    ["kitchenArea", /(?:^|\n)\s*(?:площадь кухни|кухня)\s*[:—-]\s*(\d{1,3}(?:[.,]\d{1,2})?)/i],
    ["price", /(?:^|\n)\s*(?:цена|стоимость)\s*[:—-]\s*([\d\s.,]+)/i],
    ["floor", /(?:^|\n)\s*этаж\s*[:—-]\s*(\d{1,2})(?:\s*(?:из|\/)\s*\d{1,2})?/i],
    ["floorsTotal", /(?:^|\n)\s*(?:этажность|этажей в доме)\s*[:—-]\s*(\d{1,3})/i],
  ];
  for (const [key, pattern] of fields) {
    const value = capture(source, pattern);
    if (value) result[key] = key === "price" ? value.replace(/\s/g, "") : value.replace(",", ".");
  }
  const features = capture(source, /(?:^|\n)\s*(?:особенности|преимущества|характеристики)\s*[:—-]\s*([^\n]+)/i);
  if (features) result.features = features;
  const transport = capture(source, /(?:^|\n)\s*(?:транспорт и инфраструктура|транспорт|инфраструктура)\s*[:—-]\s*([^\n]+)/i);
  if (transport) result.transport = transport;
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
