export type MetricCsvField = "listingId" | "views" | "contacts" | "qualifiedLeads" | "capturedAt" | "windowFrom" | "windowTo";
export type MetricCsvMapping = Partial<Record<MetricCsvField, string>>;

export interface ParsedMetricCsvRow {
  rowNumber: number;
  values: Record<string, string>;
}
export interface ParsedMetricCsv {
  headers: string[];
  rows: ParsedMetricCsvRow[];
  delimiter: "," | ";" | "\t";
}
export interface MetricCsvRowIssue {
  rowNumber: number;
  code: string;
  message: string;
}
export interface MappedMetricCsvRow {
  rowNumber: number;
  recordLocator: string;
  listingId: string;
  views: number;
  contacts: number;
  qualifiedLeads: number | null;
  capturedAt: string;
  windowFrom: string;
  windowTo: string;
}
export interface MetricCsvMappingResult {
  ready: boolean;
  rows: MappedMetricCsvRow[];
  issues: MetricCsvRowIssue[];
  duplicateListingIds: string[];
  sensitiveHeaders: string[];
}

const MAX_ROWS = 50_000;
const MAX_CELL_LENGTH = 20_000;
const SENSITIVE_HEADER = /(^|[_\s-])(name|phone|email|e-mail|message|chat|contact_person|client|customer|адрес|телефон|почта|имя|сообщение|переписк)([_\s-]|$)/i;

function decodeUtf8(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^\uFEFF/, "");
  } catch {
    throw new Error("CSV должен быть в кодировке UTF-8.");
  }
}

/** RFC-4180-style parser with quoted commas, escaped quotes and embedded newlines. */
export function parseMetricSourceCsv(bytes: Uint8Array): ParsedMetricCsv {
  if (!bytes.length || bytes.length > 10 * 1024 * 1024) throw new Error("Размер CSV должен быть от 1 байта до 10 МБ.");
  const input = decodeUtf8(bytes);
  if (input.includes("\u0000")) throw new Error("CSV содержит недопустимый нулевой символ.");
  const candidates: Array<"," | ";" | "\t"> = [",", ";", "\t"];
  const firstLine = input.split(/\r?\n/, 1)[0] ?? "";
  const delimiter = candidates
    .map((value) => ({ value, count: firstLine.split(value).length - 1 }))
    .sort((a, b) => b.count - a.count)[0]?.value ?? ",";
  const records: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < input.length; i++) {
    const char = input[i]!;
    if (quoted) {
      if (char === '"') {
        if (input[i + 1] === '"') { cell += '"'; i++; }
        else quoted = false;
      } else cell += char;
      continue;
    }
    if (char === '"' && cell.length === 0) { quoted = true; continue; }
    if (char === delimiter) { row.push(cell); cell = ""; continue; }
    if (char === "\n" || char === "\r") {
      if (char === "\r" && input[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((value) => value.trim() !== "")) records.push(row);
      row = [];
      if (records.length > MAX_ROWS + 1) throw new Error("CSV содержит больше 50 000 строк данных.");
      continue;
    }
    cell += char;
    if (cell.length > MAX_CELL_LENGTH) throw new Error("Одна из ячеек CSV превышает допустимую длину.");
  }
  if (quoted) throw new Error("CSV содержит незакрытую кавычку.");
  row.push(cell);
  if (row.some((value) => value.trim() !== "")) records.push(row);
  if (records.length < 2) throw new Error("CSV должен содержать строку заголовков и хотя бы одну строку данных.");

  const headers = records[0]!.map((value) => value.trim());
  if (headers.some((value) => !value)) throw new Error("В CSV обнаружен пустой заголовок колонки.");
  const normalized = headers.map((value) => value.toLocaleLowerCase("ru-RU"));
  if (new Set(normalized).size !== normalized.length) throw new Error("В CSV обнаружены повторяющиеся заголовки колонок.");
  const rows = records.slice(1).map((values, index) => {
    if (values.length !== headers.length) throw new Error("Строка " + (index + 2) + " содержит другое количество колонок, чем заголовок.");
    return { rowNumber: index + 2, values: Object.fromEntries(headers.map((header, column) => [header, values[column] ?? ""])) };
  });
  return { headers, rows, delimiter };
}

function parseCount(raw: string, field: string, rowNumber: number, issues: MetricCsvRowIssue[], optional = false): number | null {
  const value = raw.trim();
  if (optional && value === "") return null;
  if (!/^\d+$/.test(value)) {
    issues.push({ rowNumber, code: "INVALID_COUNT", message: "Колонка «" + field + "»: ожидается целое неотрицательное число." });
    return null;
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed)) {
    issues.push({ rowNumber, code: "INVALID_COUNT", message: "Колонка «" + field + "»: число выходит за безопасный диапазон." });
    return null;
  }
  return parsed;
}

function validIsoDate(raw: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:?\d{2})$/.test(raw)) return false;
  return Number.isFinite(Date.parse(raw));
}

/** Maps operator-selected columns and validates all rows before any metric snapshot is created. */
export function mapMetricCsvRows(parsed: ParsedMetricCsv, mapping: MetricCsvMapping): MetricCsvMappingResult {
  const issues: MetricCsvRowIssue[] = [];
  const required: MetricCsvField[] = ["listingId", "views", "contacts", "capturedAt", "windowFrom", "windowTo"];
  for (const field of required) {
    const column = mapping[field];
    if (!column || !parsed.headers.includes(column)) throw new Error("Не сопоставлена обязательная колонка: " + field + ".");
  }
  if (mapping.qualifiedLeads && !parsed.headers.includes(mapping.qualifiedLeads)) throw new Error("Колонка квалифицированных лидов отсутствует в CSV.");
  const usedColumns = Object.values(mapping).filter((value): value is string => typeof value === "string" && value.length > 0);
  if (new Set(usedColumns).size !== usedColumns.length) throw new Error("Одна колонка CSV не может быть назначена нескольким полям.");
  const sensitiveHeaders = parsed.headers.filter((header) => SENSITIVE_HEADER.test(header));
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  const rows: MappedMetricCsvRow[] = [];
  for (const source of parsed.rows) {
    const value = (field: MetricCsvField) => {
      const column = mapping[field];
      return column ? (source.values[column] ?? "").trim() : "";
    };
    const listingId = value("listingId");
    if (!listingId || listingId.length > 200) {
      issues.push({ rowNumber: source.rowNumber, code: "INVALID_LISTING_ID", message: "Не указан корректный ID объявления." });
      continue;
    }
    if (seen.has(listingId)) duplicates.add(listingId);
    seen.add(listingId);
    const views = parseCount(value("views"), "просмотры", source.rowNumber, issues);
    const contacts = parseCount(value("contacts"), "контакты", source.rowNumber, issues);
    const qualifiedLeads = mapping.qualifiedLeads
      ? parseCount(value("qualifiedLeads"), "квалифицированные лиды", source.rowNumber, issues, true)
      : null;
    const capturedAt = value("capturedAt"), windowFrom = value("windowFrom"), windowTo = value("windowTo");
    for (const [field, date] of [["capturedAt", capturedAt], ["windowFrom", windowFrom], ["windowTo", windowTo]] as const) {
      if (!validIsoDate(date)) issues.push({ rowNumber: source.rowNumber, code: "INVALID_DATE", message: "Поле " + field + " должно содержать дату ISO 8601 с часовым поясом." });
    }
    if (views !== null && contacts !== null && contacts > views) issues.push({ rowNumber: source.rowNumber, code: "CONTACTS_EXCEED_VIEWS", message: "Контактов больше, чем просмотров." });
    if (contacts !== null && qualifiedLeads !== null && qualifiedLeads > contacts) issues.push({ rowNumber: source.rowNumber, code: "LEADS_EXCEED_CONTACTS", message: "Квалифицированных лидов больше, чем контактов." });
    if (validIsoDate(windowFrom) && validIsoDate(windowTo) && Date.parse(windowTo) <= Date.parse(windowFrom))
      issues.push({ rowNumber: source.rowNumber, code: "INVALID_WINDOW", message: "Конец окна наблюдения должен быть позже его начала." });
    if (validIsoDate(capturedAt) && validIsoDate(windowTo) && Date.parse(capturedAt) < Date.parse(windowTo))
      issues.push({ rowNumber: source.rowNumber, code: "CAPTURE_BEFORE_WINDOW_END", message: "Дата сбора метрик не может быть раньше конца окна наблюдения." });
    if (views !== null && contacts !== null && validIsoDate(capturedAt) && validIsoDate(windowFrom) && validIsoDate(windowTo) &&
      contacts <= views && Date.parse(windowTo) > Date.parse(windowFrom) && Date.parse(capturedAt) >= Date.parse(windowTo) &&
      (qualifiedLeads === null || qualifiedLeads <= contacts)) {
      rows.push({ rowNumber: source.rowNumber, recordLocator: "row:" + source.rowNumber, listingId, views, contacts, qualifiedLeads, capturedAt, windowFrom, windowTo });
    }
  }
  for (const listingId of duplicates) issues.push({ rowNumber: 0, code: "DUPLICATE_LISTING_ID", message: "Повторяется ID объявления: " + listingId + "." });
  return { ready: issues.length === 0 && rows.length === parsed.rows.length, rows: issues.length === 0 ? rows : [], issues, duplicateListingIds: [...duplicates], sensitiveHeaders };
}
