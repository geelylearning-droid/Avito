import { createHash } from "node:crypto";
import type {
  PassportEvidence,
  PassportFactObservation,
  PassportSource,
  PropertyPassportDraft,
  PropertyPassportVersion,
} from "../../domain/property-passport.js";
import { validatePropertyPassportDraft } from "../../domain/property-passport.js";
import { extractXlsxWorkbook } from "../../integrations/property-collector/xlsx-workbook-extractor.js";

export interface InventoryCsvColumnMap {
  building: number;
  unit: number;
  externalId?: number;
  propertyType?: number;
  rooms?: number;
  area?: number;
  kitchenArea?: number;
  floor?: number;
  floorsTotal?: number;
  price?: number;
  availability?: number;
}

export interface InventoryCsvRowError {
  row: number;
  code: string;
  message: string;
}

export interface InventoryCsvImportResult {
  passport: PropertyPassportDraft;
  version: PropertyPassportVersion;
  artifactId: string;
  sha256: string;
  importedRows: number;
  createdBuildings: number;
  createdLots: number;
  updatedLots: number;
  unchangedLots: number;
  changedLotIds: string[];
  unchangedLotIds: string[];
  skippedRows: number;
  warnings: string[];
  errors: InventoryCsvRowError[];
  duplicateFile: boolean;
}

export interface ImportInventoryCsvInput {
  passport: PropertyPassportDraft;
  versionNumber: number;
  fileName: string;
  uploadedBy: string;
  bytes: Uint8Array;
  capturedAt: string;
  createId: (kind: "source" | "artifact" | "evidence" | "fact" | "building" | "lot" | "version") => string;
}

interface ParsedCsv {
  delimiter?: string;
  rows: string[][];
  rowNumbers?: number[];
  cellLocators?: Record<string, string>;
  formulas?: Record<string, { formula: string; cachedValue?: string }>;
  warnings?: string[];
}

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_ROWS = 500;
const MAX_COLUMNS = 40;
const MAX_CELL_LENGTH = 1000;

function normalizeHeader(value: string): string {
  return value.trim().toLocaleLowerCase("ru-RU")
    .replace(/ё/g, "е")
    .replace(/[№#]/g, " номер ")
    .replace(/[^\p{L}\p{N}]+/gu, "_")
    .replace(/^_+|_+$/g, "");
}

const HEADER_ALIASES: Record<string, keyof InventoryCsvColumnMap> = {
  building: "building", building_name: "building", корпус: "building", корпус_название: "building", секция: "building",
  unit: "unit", unit_number: "unit", apartment: "unit", apartment_number: "unit", квартира: "unit", номер_квартиры: "unit", лот: "unit",
  external_id: "externalId", external_property_key: "externalId", id_объекта: "externalId", id_лота: "externalId", код_объекта: "externalId",
  property_type: "propertyType", type: "propertyType", тип: "propertyType", тип_недвижимости: "propertyType",
  rooms: "rooms", room_count: "rooms", комнаты: "rooms", количество_комнат: "rooms",
  area: "area", total_area: "area", площадь: "area", общая_площадь: "area",
  kitchen_area: "kitchenArea", площадь_кухни: "kitchenArea", кухня: "kitchenArea",
  floor: "floor", этаж: "floor",
  floors_total: "floorsTotal", total_floors: "floorsTotal", этажей_в_доме: "floorsTotal", всего_этажей: "floorsTotal",
  price: "price", price_rub: "price", price_rubles: "price", цена: "price", цена_руб: "price", стоимость: "price",
  availability: "availability", status: "availability", статус: "availability", наличие: "availability",
};

function parseRows(text: string): ParsedCsv {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const candidates = [",", ";", "\t"];
  const delimiter = candidates
    .map((candidate) => {
      let count = 0;
      let quoted = false;
      for (let i = 0; i < firstLine.length; i += 1) {
        if (firstLine[i] === '"') {
          if (quoted && firstLine[i + 1] === '"') i += 1;
          else quoted = !quoted;
        } else if (!quoted && firstLine[i] === candidate) count += 1;
      }
      return { candidate, count };
    })
    .sort((a, b) => b.count - a.count)[0]!;
  if (delimiter.count === 0) throw new Error("Не удалось определить разделитель CSV. Используйте запятые, точки с запятой или табуляцию.");

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  let afterQuote = false;
  const input = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < input.length; i += 1) {
    const char = input[i]!;
    if (quoted) {
      if (char === '"') {
        if (input[i + 1] === '"') { cell += '"'; i += 1; }
        else { quoted = false; afterQuote = true; }
      } else cell += char;
      if (cell.length > MAX_CELL_LENGTH) throw new Error("Ячейка CSV превышает 1000 символов.");
      continue;
    }
    if (afterQuote && char !== delimiter.candidate && char !== "\r" && char !== "\n" && char !== " " && char !== "\t") {
      throw new Error("CSV содержит символы после закрывающей кавычки.");
    }
    if (char === '"' && cell.length === 0 && !afterQuote) { quoted = true; continue; }
    if (char === delimiter.candidate) {
      row.push(cell); cell = ""; afterQuote = false;
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && input[i + 1] === "\n") i += 1;
      row.push(cell);
      if (row.some((value) => value.trim() !== "")) rows.push(row);
      row = []; cell = ""; afterQuote = false;
      if (rows.length > MAX_ROWS + 1) throw new Error("Файл содержит более 500 квартир. Разделите его на несколько импортов.");
    } else {
      if (afterQuote && (char === " " || char === "\t")) continue;
      cell += char;
    }
    if (cell.length > MAX_CELL_LENGTH) throw new Error("Ячейка CSV превышает 1000 символов.");
    if (row.length >= MAX_COLUMNS) throw new Error("CSV содержит более 40 колонок.");
  }
  if (quoted) throw new Error("CSV содержит незакрытую кавычку.");
  row.push(cell);
  if (row.some((value) => value.trim() !== "")) rows.push(row);
  if (rows.length > MAX_ROWS + 1) throw new Error("Файл содержит более 500 квартир. Разделите его на несколько импортов.");
  if (rows.length < 2) throw new Error("В CSV нет строк с квартирами.");
  return { delimiter: delimiter.candidate, rows };
}

function resolveColumns(headers: readonly string[]): { columns: InventoryCsvColumnMap; warnings: string[] } {
  const columns: Partial<InventoryCsvColumnMap> = {};
  const warnings: string[] = [];
  headers.forEach((header, index) => {
    const mapped = HEADER_ALIASES[normalizeHeader(header)];
    if (!mapped) { warnings.push(`Колонка «${header}» не используется.`); return; }
    if (columns[mapped] !== undefined) throw new Error(`Колонка «${header}» дублирует уже найденное поле «${mapped}».`);
    columns[mapped] = index;
  });
  if (columns.building === undefined || columns.unit === undefined) {
    throw new Error("Обязательные колонки: «Корпус» и «Квартира» (или building и unit).");
  }
  return { columns: columns as InventoryCsvColumnMap, warnings };
}

function readCell(row: readonly string[], index: number | undefined): string | undefined {
  if (index === undefined) return undefined;
  const value = row[index]?.trim();
  return value ? value : undefined;
}

function parseNumber(value: string | undefined, field: string, row: number, options: { integer?: boolean; positive?: boolean; max?: number } = {}): number | undefined {
  if (value === undefined) return undefined;
  const normalized = value.replace(/[\u00a0\s]/g, "").replace(",", ".");
  if (!/^-?\d+(?:\.\d+)?$/.test(normalized)) throw new Error(`Строка ${row}: поле «${field}» должно быть числом.`);
  const number = Number(normalized);
  if (!Number.isFinite(number) || (options.integer && !Number.isInteger(number)) ||
      (options.positive && number <= 0) || (options.max !== undefined && number > options.max)) {
    throw new Error(`Строка ${row}: значение поля «${field}» вне допустимого диапазона.`);
  }
  return number;
}

function safeId(input: ImportInventoryCsvInput, kind: Parameters<ImportInventoryCsvInput["createId"]>[0], used: Set<string>): string {
  const id = input.createId(kind).trim();
  if (!id || used.has(id)) throw new Error("Генератор ID вернул пустое или повторяющееся значение.");
  used.add(id);
  return id;
}

/**
 * An authenticated owner upload is an explicit operator confirmation of the
 * supplied inventory values. Original file and cell evidence remain immutable;
 * this does not assert agency ownership, exclusive mandate or portfolio completeness.
 */
function importApartmentInventoryParsed(
  input: ImportInventoryCsvInput,
  parsed: ParsedCsv,
  mediaType: string,
): InventoryCsvImportResult {
  const fileName = input.fileName.trim();
  if (!fileName || (!fileName.toLocaleLowerCase("ru-RU").endsWith(".csv") &&
      !fileName.toLocaleLowerCase("ru-RU").endsWith(".xlsx"))) {
    throw new Error("Поддерживаются только файлы CSV и XLSX.");
  }
  if (!input.uploadedBy.trim() || input.uploadedBy.length > 160) throw new Error("Не определён авторизованный пользователь загрузки.");
  if (!Number.isSafeInteger(input.versionNumber) || input.versionNumber < 1) throw new Error("Нужен корректный номер версии паспорта.");
  if (!Number.isFinite(Date.parse(input.capturedAt))) throw new Error("Некорректная дата загрузки.");
  if (input.bytes.byteLength < 1 || input.bytes.byteLength > MAX_BYTES) throw new Error("CSV/XLSX должен занимать от 1 байта до 5 МБ.");

  const sha256 = createHash("sha256").update(input.bytes).digest("hex");
  const duplicate = input.passport.artifacts.find((artifact) => artifact.sha256.toLowerCase() === sha256);
  if (duplicate) {
    return {
      passport: input.passport,
      version: {
        id: input.createId("version"), passportId: input.passport.passportId, version: input.versionNumber,
        status: "DRAFT", snapshot: input.passport, createdAt: input.capturedAt, createdBy: input.uploadedBy,
      },
      artifactId: duplicate.id, sha256, importedRows: 0, createdBuildings: 0, createdLots: 0,
      updatedLots: 0, unchangedLots: 0, changedLotIds: [], unchangedLotIds: [], skippedRows: 0, warnings: ["Этот файл уже импортирован в паспорт; повторная обработка не требуется."],
      errors: [], duplicateFile: true,
    };
  }

  if (parsed.rows.length < 2 || parsed.rows.length > MAX_ROWS + 1) {
    throw new Error("В файле должно быть от 1 до 500 строк с квартирами.");
  }
  const headers = parsed.rows[0]!.map((value) => value.trim());
  const { columns, warnings: headerWarnings } = resolveColumns(headers);
  const warnings = [...(parsed.warnings ?? []), ...headerWarnings];
  const usedIds = new Set([
    ...input.passport.sources.map((item) => item.id),
    ...input.passport.artifacts.map((item) => item.id),
    ...input.passport.evidence.map((item) => item.id),
    ...input.passport.facts.map((item) => item.id),
    ...input.passport.buildings.map((item) => item.id),
    ...input.passport.lots.map((item) => item.id),
  ]);
  const sourceId = safeId(input, "source", usedIds);
  const artifactId = safeId(input, "artifact", usedIds);
  const source: PassportSource = {
    id: sourceId, kind: "OPERATOR", authority: "OPERATOR_CONFIRMATION", evidenceClass: "C",
    title: `Загруженный файл квартир: ${fileName.slice(0, 180)}`, accessStatus: "ALLOWED", registeredAt: input.capturedAt,
  };
  const buildings = [...input.passport.buildings];
  const lots = [...input.passport.lots];
  const facts: PassportFactObservation[] = [...input.passport.facts];
  const evidence: PassportEvidence[] = [...input.passport.evidence];
  const errors: InventoryCsvRowError[] = [];
  const seenRows = new Set<string>();
  const seenExternalIds = new Set<string>();
  const importedLotIds = new Set<string>();
  const changedLotIds = new Set<string>();
  const unchangedLotIds = new Set<string>();
  let createdBuildings = 0;
  let createdLots = 0;
  let updatedLots = 0;

  const addFact = (lotId: string, key: string, value: string | number, rawValue: string | number, unit: string | undefined, rowNumber: number, columnIndex: number) => {
    // Supersede prior candidate or owner-confirmed observations for this exact lot/key; historical snapshots retain prior values.
    for (let i = 0; i < facts.length; i += 1) {
      const prior = facts[i]!;
      if (prior.scope === "LOT" && prior.subjectId === lotId && prior.factKey === key &&
          (prior.status === "CANDIDATE" || prior.status === "OPERATOR_CONFIRMED")) {
        // Preserve the prior source/evidence as an explicit stale observation in this new snapshot.
        facts[i] = { ...prior, status: "STALE" };
      }
    }
    const evidenceId = safeId(input, "evidence", usedIds);
    const factId = safeId(input, "fact", usedIds);
    evidence.push({
      id: evidenceId, sourceId, artifactId, locatorKind: "TABLE_CELL",
      locator: parsed.cellLocators?.[`${rowNumber}:${columnIndex}`] ??
        `CSV row ${rowNumber}, column ${headers[columnIndex] ?? columnIndex + 1}`,
    });
    facts.push({
      id: factId, factKey: key, scope: "LOT", subjectId: lotId, rawValue, normalizedValue: value,
      ...(unit ? { unit } : {}), sourceId, evidenceId, status: "OPERATOR_CONFIRMED", extractionMethod: "FIELD_MAPPING",
      confidence: 1, observedAt: input.capturedAt,
      reviewedBy: input.uploadedBy, reviewedAt: input.capturedAt,
      ...(key === "lot.price" || key === "lot.availability"
        ? { checkedAt: input.capturedAt, checkedBy: input.uploadedBy, checkEvidenceId: evidenceId }
        : {}),
    });
  };

  for (let index = 1; index < parsed.rows.length; index += 1) {
    const row = parsed.rows[index]!;
    const rowNumber = parsed.rowNumbers?.[index] ?? index + 1;
    try {
      if (row.length > headers.length) throw new Error("В строке больше значений, чем колонок в заголовке.");
      const buildingName = readCell(row, columns.building);
      const unitReference = readCell(row, columns.unit);
      if (!buildingName || !unitReference) throw new Error("Не заполнены обязательные поля «Корпус» или «Квартира».");
      if (buildingName.length > 200 || unitReference.length > 80) throw new Error("Название корпуса или номер квартиры превышает допустимую длину.");
      const rowKey = `${normalizeHeader(buildingName)}::${normalizeHeader(unitReference)}`;
      if (seenRows.has(rowKey)) throw new Error("Повторяется сочетание корпуса и номера квартиры в файле.");

      const values: Array<{ key: string; value: string | number; rawValue: string | number; unit: string; columnIndex: number }> = [];
      const definitions: Array<[keyof InventoryCsvColumnMap, string, string, "number" | "integer" | "text"]> = [
        ["propertyType", "lot.property_type", "тип", "text"],
        ["rooms", "lot.rooms", "комнаты", "integer"],
        ["area", "lot.total_area", "м²", "number"],
        ["kitchenArea", "lot.kitchen_area", "м²", "number"],
        ["floor", "lot.floor", "этаж", "integer"],
        ["floorsTotal", "lot.floors_total", "этажей", "integer"],
        ["price", "lot.price", "RUB", "number"],
        ["availability", "lot.availability", "статус", "text"],
      ];
      for (const [column, key, unit, kind] of definitions) {
        const columnIndex = columns[column];
        const cell = readCell(row, columnIndex);
        const formula = columnIndex === undefined ? undefined : parsed.formulas?.[`${rowNumber}:${columnIndex}`];
        if (formula && !formula.cachedValue) {
          warnings.push(`Формула в ячейке ${parsed.cellLocators?.[`${rowNumber}:${columnIndex}`] ?? rowNumber + ":" + columnIndex} не содержит сохранённого результата; значение не импортировано.`);
          continue;
        }
        if (cell === undefined) continue;
        let value: string | number;
        if (kind === "text") {
          if (cell.length > 200) throw new Error(`Значение поля «${key}» слишком длинное.`);
          value = cell;
        } else {
          const number = parseNumber(cell, key, rowNumber, {
            integer: kind === "integer",
            positive: ["lot.total_area", "lot.kitchen_area", "lot.price"].includes(key),
            max: key === "lot.rooms" ? 10 : key === "lot.floor" || key === "lot.floors_total" ? 200 : key === "lot.price" ? 1_000_000_000 : 10000,
          });
          if (number === undefined) continue;
          if (key === "lot.floor" && number < 1) throw new Error(`Строка ${rowNumber}: этаж должен быть положительным.`);
          if (key === "lot.floors_total" && number < 1) throw new Error(`Строка ${rowNumber}: этажность должна быть положительной.`);
          value = number;
        }
        values.push({
          key, value, rawValue: formula ? `=${formula.formula}` : value,
          unit, columnIndex: columnIndex!,
        });
        if (formula) warnings.push(`В ячейке ${parsed.cellLocators?.[`${rowNumber}:${columnIndex}`] ?? rowNumber + ":" + columnIndex} использована сохранённая формулой величина; проверьте её актуальность.`);
      }

      const externalId = readCell(row, columns.externalId);
      if (externalId && seenExternalIds.has(externalId)) throw new Error("Повторяется внешний ID квартиры в файле.");
      const buildingNameKey = buildingName.trim().toLocaleLowerCase("ru-RU");
      const existingBuilding = buildings.find((item) => item.name.trim().toLocaleLowerCase("ru-RU") === buildingNameKey);
      const externalMatches = externalId ? lots.filter((item) => item.externalPropertyKey === externalId) : [];
      if (externalMatches.length > 1) throw new Error("В паспорте несколько квартир с одинаковым внешним ID; требуется ручное сопоставление.");
      const locationMatches = existingBuilding
        ? lots.filter((item) => item.buildingId === existingBuilding.id &&
            item.unitReference.trim().toLocaleLowerCase("ru-RU") === unitReference.toLocaleLowerCase("ru-RU"))
        : [];
      if (locationMatches.length > 1) throw new Error("В паспорте несколько квартир с таким корпусом и номером; требуется ручное сопоставление.");
      if (externalMatches.length === 1 && locationMatches.length === 1 &&
          externalMatches[0]!.id !== locationMatches[0]!.id) {
        throw new Error("Внешний ID и сочетание корпуса/квартиры указывают на разные объекты.");
      }
      const existing = externalMatches[0] ?? locationMatches[0];
      if (existing && externalMatches.length === 1 &&
          (!existingBuilding || existing.buildingId !== existingBuilding.id ||
            existing.unitReference.trim().toLocaleLowerCase("ru-RU") !== unitReference.toLocaleLowerCase("ru-RU"))) {
        throw new Error("Внешний ID уже связан с другой квартирой. Автоматическое перемещение квартиры запрещено.");
      }
      if (existing && externalId && existing.externalPropertyKey && existing.externalPropertyKey !== externalId) {
        throw new Error("Внешний ID квартиры не совпадает с ранее сохранённым ID.");
      }
      let building = existingBuilding;
      if (!building) {
        if (existing) throw new Error("Нельзя автоматически перенести существующую квартиру в новый корпус.");
        const id = safeId(input, "building", usedIds);
        building = { id, complexId: input.passport.complex.id, name: buildingName };
        buildings.push(building); createdBuildings += 1;
      }
      let lotId: string;
      let rowChanged = !existing;
      if (existing) {
        lotId = existing.id;
        if (externalId && !existing.externalPropertyKey) {
          const lotIndex = lots.findIndex((item) => item.id === existing.id);
          lots[lotIndex] = { ...existing, externalPropertyKey: externalId };
          rowChanged = true;
        }
      } else {
        lotId = safeId(input, "lot", usedIds);
        lots.push({ id: lotId, buildingId: building.id, unitReference, ...(externalId ? { externalPropertyKey: externalId } : {}) });
        createdLots += 1;
      }
      importedLotIds.add(lotId);
      seenRows.add(rowKey);
      if (externalId) seenExternalIds.add(externalId);
      for (const value of values) {
        const activeFacts = facts.filter((fact) =>
          fact.scope === "LOT" && fact.subjectId === lotId && fact.factKey === value.key &&
          (fact.status === "CANDIDATE" || fact.status === "OPERATOR_CONFIRMED"));
        const current = activeFacts.length === 1 ? activeFacts[0] : undefined;
        const unchanged = current?.status === "OPERATOR_CONFIRMED" &&
          current.normalizedValue === value.value && (current.unit ?? undefined) === value.unit;
        if (!unchanged) {
          addFact(lotId, value.key, value.value, value.rawValue, value.unit, rowNumber, value.columnIndex);
          rowChanged = true;
        }
      }
      if (rowChanged) {
        changedLotIds.add(lotId);
        if (existing) updatedLots += 1;
      } else {
        unchangedLotIds.add(lotId);
      }
    } catch (error) {
      errors.push({ row: rowNumber, code: "row_invalid", message: error instanceof Error ? error.message : "Не удалось обработать строку." });
    }
  }

  if (importedLotIds.size === 0) throw new Error("В файле нет ни одной корректной квартиры. Исправьте ошибки строк и повторите импорт.");
  const artifact = {
    id: artifactId, sourceId, storageRef: `artifact:${artifactId}`, mediaType,
    sha256, byteSize: input.bytes.byteLength, capturedAt: input.capturedAt,
  };
  const passport: PropertyPassportDraft = {
    ...input.passport, buildings, lots, sources: [...input.passport.sources, source],
    artifacts: [...input.passport.artifacts, artifact], evidence, facts,
  };
  const validation = validatePropertyPassportDraft(passport, input.capturedAt);
  if (validation.status === "BLOCKED") {
    const blockingIssues = validation.issues.filter((issue) => issue.severity === "BLOCK");
    const diagnostic = blockingIssues.slice(0, 8).map((issue) => `${issue.code}${issue.subjectId ? ` [${issue.subjectId}]` : ""}: ${issue.message}`).join("; ");
    throw new Error("Импорт создал паспорт с блокирующими ошибками структуры или происхождения данных: " + diagnostic);
  }
  const version: PropertyPassportVersion = {
    id: safeId(input, "version", usedIds), passportId: passport.passportId, version: input.versionNumber,
    status: "DRAFT", snapshot: passport, createdAt: input.capturedAt, createdBy: input.uploadedBy,
  };
  return {
    passport, version, artifactId, sha256, importedRows: importedLotIds.size, createdBuildings, createdLots,
    updatedLots, unchangedLots: unchangedLotIds.size, changedLotIds: [...changedLotIds], unchangedLotIds: [...unchangedLotIds],
    skippedRows: errors.length, warnings, errors, duplicateFile: false,
  };
}


/** Imports a UTF-8 CSV inventory using the existing passport/lot model. */
export function importApartmentInventoryCsv(input: ImportInventoryCsvInput): InventoryCsvImportResult {
  if (!input.fileName.toLowerCase().endsWith(".csv")) throw new Error("Для CSV-импорта требуется файл .csv.");
  const decoded = new TextDecoder("utf-8", { fatal: true }).decode(input.bytes);
  return importApartmentInventoryParsed(input, parseRows(decoded), "text/csv");
}

/**
 * Imports the first visible worksheet of an XLSX workbook. Formula cells use
 * only their cached value (never calculate); the formula is retained as rawValue.
 */
export async function importApartmentInventoryXlsx(
  input: ImportInventoryCsvInput,
): Promise<InventoryCsvImportResult> {
  if (!input.fileName.toLowerCase().endsWith(".xlsx")) throw new Error("Для XLSX-импорта требуется файл .xlsx.");
  const workbook = await extractXlsxWorkbook(input.bytes);
  const sheet = workbook.sheets[0];
  if (!sheet) throw new Error("В книге Excel нет доступного листа для импорта.");
  const rows: string[][] = [];
  const rowNumbers: number[] = [];
  const cellLocators: Record<string, string> = {};
  const formulas: Record<string, { formula: string; cachedValue?: string }> = {};
  const width = Math.max(2, ...sheet.rows.map((sourceRow) =>
    sourceRow.cells.reduce((last, cell, index) => cell && cell.value.trim() ? index + 1 : last, 0)));
  for (const sourceRow of sheet.rows) {
    const row = Array.from({ length: width }, () => "");
    for (let columnIndex = 0; columnIndex < sourceRow.cells.length; columnIndex += 1) {
      const cell = sourceRow.cells[columnIndex];
      if (!cell) continue;
      row[columnIndex] = cell.value;
      const key = `${sourceRow.rowNumber}:${columnIndex}`;
      cellLocators[key] = `XLSX sheet «${sheet.name}» row ${sourceRow.rowNumber} cell ${cell.coordinate} (format: ${cell.numberFormat})`;
      if (cell.formula) formulas[key] = { formula: cell.formula, cachedValue: cell.cachedValue };
    }
    rows.push(row);
    rowNumbers.push(sourceRow.rowNumber);
  }
  const warnings = [...workbook.warnings];
  if (workbook.sheets.length > 1) {
    warnings.push(`В книге ${workbook.sheets.length} видимых листов. Импортирован первый лист «${sheet.name}»; остальные листы не изменены и не импортированы.`);
  }
  return importApartmentInventoryParsed(input, { rows, rowNumbers, cellLocators, formulas, warnings },
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
}
