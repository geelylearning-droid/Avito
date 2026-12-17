import { createHash } from "node:crypto";

export type BulkImportIssueCode =
  | "row_column_count_mismatch"
  | "source_id_missing"
  | "duplicate_source_id"
  | "cell_too_long"
  | "property_mapping_required"
  | "passport_link_required"
  | "inventory_reconciliation_required";

export interface BulkImportIssue {
  code: BulkImportIssueCode;
  message: string;
}

export interface ParsedCsvRow {
  /** Logical CSV record number, including the header as row 1. */
  rowNumber: number;
  values: Readonly<Record<string, string>>;
  issues: readonly BulkImportIssue[];
}

export interface ParsedCsv {
  headers: readonly string[];
  rows: readonly ParsedCsvRow[];
}

export interface CsvImportLimits {
  /** Internal application safety limit; not an Avito feed limit. */
  maxBytes: number;
  /** Internal acceptance ceiling for one managed batch. */
  maxRows: number;
  maxColumns: number;
  maxCellCharacters: number;
}

export const DEFAULT_CSV_IMPORT_LIMITS: Readonly<CsvImportLimits> = {
  maxBytes: 32 * 1024 * 1024,
  maxRows: 9_000,
  maxColumns: 128,
  maxCellCharacters: 100_000,
};

interface CsvRecord {
  cells: string[];
  logicalRowNumber: number;
}

function parseCsvRecords(input: string, maxRecords: number): CsvRecord[] {
  const records: CsvRecord[] = [];
  let cells: string[] = [];
  let cell = "";
  let inQuotes = false;
  let quoteClosed = false;
  let logicalRowNumber = 1;

  const pushCell = (): void => {
    cells.push(cell);
    cell = "";
    quoteClosed = false;
  };

  const pushRecord = (): void => {
    pushCell();
    if (cells.some((value) => value.trim().length > 0)) {
      if (records.length >= maxRecords) {
        throw new Error(`CSV exceeds the configured row limit of ${maxRecords - 1}`);
      }
      records.push({ cells, logicalRowNumber });
      logicalRowNumber += 1;
    }
    cells = [];
  };

  for (let index = 0; index < input.length; index += 1) {
    const character = input[index]!;

    if (inQuotes) {
      if (character === '"') {
        if (input[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          inQuotes = false;
          quoteClosed = true;
        }
      } else {
        cell += character;
      }
      continue;
    }

    if (quoteClosed) {
      if (character === ",") {
        pushCell();
        continue;
      }
      if (character === "\n" || character === "\r") {
        if (character === "\r" && input[index + 1] === "\n") index += 1;
        pushRecord();
        continue;
      }
      throw new Error(`CSV syntax error: unexpected character after closing quote at offset ${index}`);
    }

    if (character === '"') {
      if (cell.length !== 0) {
        throw new Error(`CSV syntax error: quote inside an unquoted field at offset ${index}`);
      }
      inQuotes = true;
      continue;
    }
    if (character === ",") {
      pushCell();
      continue;
    }
    if (character === "\n" || character === "\r") {
      if (character === "\r" && input[index + 1] === "\n") index += 1;
      pushRecord();
      continue;
    }
    cell += character;
  }

  if (inQuotes) throw new Error("CSV syntax error: unterminated quoted field");
  if (cell.length > 0 || cells.length > 0 || quoteClosed) pushRecord();
  return records;
}

/**
 * Parse a UTF-8 CSV document without external dependencies.
 * Values are retained as text: this function does not coerce prices, dates or facts.
 */
export function parseBulkCsv(
  input: string,
  limits: CsvImportLimits = DEFAULT_CSV_IMPORT_LIMITS,
): ParsedCsv {
  if (!Number.isInteger(limits.maxBytes) || limits.maxBytes < 1) {
    throw new Error("CSV byte limit must be a positive integer");
  }
  if (Buffer.byteLength(input, "utf8") > limits.maxBytes) {
    throw new Error(`CSV exceeds the configured byte limit of ${limits.maxBytes}`);
  }
  if (!Number.isInteger(limits.maxRows) || limits.maxRows < 1
    || !Number.isInteger(limits.maxColumns) || limits.maxColumns < 1
    || !Number.isInteger(limits.maxCellCharacters) || limits.maxCellCharacters < 1) {
    throw new Error("CSV import limits must be positive integers");
  }

  const normalized = input.replace(/^\uFEFF/, "");
  const records = parseCsvRecords(normalized, limits.maxRows + 1);
  if (records.length === 0) throw new Error("CSV is empty");
  const headerRecord = records[0]!;
  const headers = headerRecord.cells.map((header) => header.trim());
  if (headers.length > limits.maxColumns) throw new Error("CSV exceeds the configured column limit");
  if (headers.some((header) => !header)) throw new Error("CSV contains an empty column name");

  const normalizedHeaders = new Set<string>();
  for (const header of headers) {
    const key = header.toLocaleLowerCase("en-US");
    if (normalizedHeaders.has(key)) throw new Error(`CSV contains duplicate column: ${header}`);
    normalizedHeaders.add(key);
  }

  const dataRecords = records.slice(1);
  if (dataRecords.length > limits.maxRows) {
    throw new Error(`CSV exceeds the configured row limit of ${limits.maxRows}`);
  }

  const rows = dataRecords.map((record): ParsedCsvRow => {
    const issues: BulkImportIssue[] = [];
    if (record.cells.length !== headers.length) {
      issues.push({
        code: "row_column_count_mismatch",
        message: `Expected ${headers.length} columns, received ${record.cells.length}`,
      });
    }
    const values = Object.create(null) as Record<string, string>;
    for (let index = 0; index < headers.length; index += 1) {
      const value = record.cells[index] ?? "";
      if (value.length > limits.maxCellCharacters) {
        issues.push({
          code: "cell_too_long",
          message: `Column "${headers[index]}" exceeds the configured character limit`,
        });
      }
      values[headers[index]!] = value;
    }
    return { rowNumber: record.logicalRowNumber, values, issues };
  });

  return { headers, rows };
}

export type BulkImportAction = "CREATE" | "UPDATE_CANDIDATE" | "NOOP" | "CONFLICT";

export interface ExistingBulkImportRecord {
  sourceId: string;
  contentHash: string;
}

export interface BulkImportPlanItem {
  rowNumber: number;
  sourceId?: string;
  contentHash?: string;
  action: BulkImportAction;
  issues: readonly BulkImportIssue[];
  values: Readonly<Record<string, string>>;
}

export interface BulkImportPlan {
  batchFingerprint: string;
  items: readonly BulkImportPlanItem[];
  counts: Readonly<Record<BulkImportAction, number>>;
}

/** Hashes a row deterministically without interpreting or normalizing its property facts. */
export function hashBulkImportValues(values: Readonly<Record<string, string>>): string {
  const canonical = Object.fromEntries(
    Object.entries(values).sort(([left], [right]) => left.localeCompare(right, "en")),
  );
  return createHash("sha256").update(JSON.stringify(canonical), "utf8").digest("hex");
}

/**
 * Build a preview-only import plan. UPDATE_CANDIDATE never mutates an existing record.
 * Duplicate IDs in the incoming file are all conflicts; no "first row wins" behavior.
 */
export function buildBulkImportPlan(
  parsed: ParsedCsv,
  sourceIdColumn: string,
  existing: readonly ExistingBulkImportRecord[] = [],
): BulkImportPlan {
  if (!parsed.headers.includes(sourceIdColumn)) {
    throw new Error(`CSV is missing the configured source ID column: ${sourceIdColumn}`);
  }

  const existingById = new Map<string, string>();
  for (const record of existing) {
    const sourceId = record.sourceId.trim();
    if (!sourceId) throw new Error("Existing source ID cannot be empty");
    if (existingById.has(sourceId)) {
      throw new Error(`Existing inventory contains duplicate source ID: ${sourceId}`);
    }
    existingById.set(sourceId, record.contentHash);
  }

  const sourceIds = parsed.rows.map((row) => row.values[sourceIdColumn]?.trim() ?? "");
  const occurrences = new Map<string, number>();
  for (const sourceId of sourceIds) {
    if (sourceId) occurrences.set(sourceId, (occurrences.get(sourceId) ?? 0) + 1);
  }

  const items = parsed.rows.map((row): BulkImportPlanItem => {
    const sourceId = row.values[sourceIdColumn]?.trim() ?? "";
    const contentHash = hashBulkImportValues(row.values);
    const issues = [...row.issues];
    if (!sourceId) {
      issues.push({ code: "source_id_missing", message: `Column "${sourceIdColumn}" is required` });
      return { rowNumber: row.rowNumber, contentHash, action: "CONFLICT", issues, values: row.values };
    }
    if ((occurrences.get(sourceId) ?? 0) > 1) {
      issues.push({ code: "duplicate_source_id", message: `Source ID "${sourceId}" appears more than once in this file` });
      return { rowNumber: row.rowNumber, sourceId, contentHash, action: "CONFLICT", issues, values: row.values };
    }
    if (issues.length > 0) {
      return { rowNumber: row.rowNumber, sourceId, contentHash, action: "CONFLICT", issues, values: row.values };
    }
    const previousHash = existingById.get(sourceId);
    const action: BulkImportAction = previousHash === undefined
      ? "CREATE"
      : previousHash === contentHash ? "NOOP" : "UPDATE_CANDIDATE";
    return { rowNumber: row.rowNumber, sourceId, contentHash, action, issues, values: row.values };
  });

  const counts: Record<BulkImportAction, number> = {
    CREATE: 0, UPDATE_CANDIDATE: 0, NOOP: 0, CONFLICT: 0,
  };
  for (const item of items) counts[item.action] += 1;

  const fingerprintInput = items
    .map((item) => `${item.sourceId ?? "!"}:${item.contentHash ?? "!"}:${item.action}`)
    .sort()
    .join("\n");
  const headerFingerprint = [...parsed.headers].sort((left, right) => left.localeCompare(right, "en")).join("\\n");
  const batchFingerprint = createHash("sha256")
    .update(`${sourceIdColumn}\n${headerFingerprint}\n${fingerprintInput}`, "utf8")
    .digest("hex");

  return { batchFingerprint, items, counts };
}

/** Yield bounded work slices; callers must persist a cursor before advancing a batch. */
export function* chunkBulkImportItems<T>(
  items: readonly T[],
  chunkSize: number,
): Generator<readonly T[]> {
  if (!Number.isInteger(chunkSize) || chunkSize < 1) {
    throw new Error("Chunk size must be a positive integer");
  }
  for (let offset = 0; offset < items.length; offset += chunkSize) {
    yield items.slice(offset, offset + chunkSize);
  }
}
