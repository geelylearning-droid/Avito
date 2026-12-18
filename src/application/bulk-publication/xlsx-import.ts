import { open, stat } from "node:fs/promises";
import { createRequire } from "node:module";
import type * as ExcelJSTypes from "exceljs";

const ExcelJS = createRequire(import.meta.url)("exceljs") as typeof import("exceljs");
import type { CsvImportLimits, ParsedCsv, ParsedCsvRow } from "./csv-import.js";
import { DEFAULT_CSV_IMPORT_LIMITS } from "./csv-import.js";
import { inspectSafeZipFile, XLSX_ZIP_LIMITS } from "./zip-safety.js";

export interface XlsxImportOptions {
  sheetName?: string;
  limits?: CsvImportLimits;
}

function isFormulaOrError(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return "formula" in record || "sharedFormula" in record || "error" in record;
}

function cellText(cell: ExcelJSTypes.Cell): string {
  if (isFormulaOrError(cell.value)) {
    throw new Error(`XLSX formulas and error cells are not accepted (${cell.address})`);
  }
  if (cell.isMerged) {
    throw new Error(`Merged cells are not supported in the import range (${cell.address})`);
  }
  return cell.text ?? "";
}

/**
 * Read one explicitly selected worksheet (or the only non-empty worksheet).
 * Formulas are rejected; cached formula results are never treated as property facts.
 */
export async function parseBulkXlsx(
  filePath: string,
  options: XlsxImportOptions = {},
): Promise<ParsedCsv> {
  const limits = options.limits ?? DEFAULT_CSV_IMPORT_LIMITS;
  if (!Number.isInteger(limits.maxRows) || limits.maxRows < 1
    || !Number.isInteger(limits.maxColumns) || limits.maxColumns < 1
    || !Number.isInteger(limits.maxCellCharacters) || limits.maxCellCharacters < 1
    || !Number.isInteger(limits.maxBytes) || limits.maxBytes < 1) {
    throw new Error("XLSX import limits must be positive integers");
  }

  const file = await stat(filePath);
  if (!file.isFile() || file.size < 4 || file.size > limits.maxBytes) {
    throw new Error(`XLSX file must be between 4 and ${limits.maxBytes} bytes`);
  }
  const signature = Buffer.alloc(4);
  const handle = await open(filePath, "r");
  try {
    await handle.read(signature, 0, 4, 0);
  } finally {
    await handle.close();
  }
  if (signature[0] !== 0x50 || signature[1] !== 0x4b) {
    throw new Error("File is not a valid XLSX ZIP container");
  }

  const archive = await inspectSafeZipFile(filePath, XLSX_ZIP_LIMITS);
  const names = new Set(archive.entries.map((entry) => entry.fileName));
  if (!names.has("[Content_Types].xml") || !names.has("xl/workbook.xml")
    || !archive.entries.some((entry) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(entry.fileName))) {
    throw new Error("ZIP container does not have the required XLSX workbook structure");
  }

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(filePath);
  const nonEmptyWorksheets = workbook.worksheets.filter((sheet) => sheet.rowCount > 0);
  let worksheet: ExcelJSTypes.Worksheet | undefined;
  if (options.sheetName) {
    worksheet = workbook.getWorksheet(options.sheetName);
    if (!worksheet) throw new Error(`XLSX worksheet not found: ${options.sheetName}`);
    if (worksheet.rowCount === 0) throw new Error("Selected XLSX worksheet is empty");
  } else {
    if (nonEmptyWorksheets.length !== 1) {
      throw new Error("XLSX must contain exactly one non-empty worksheet or a sheetName must be selected");
    }
    worksheet = nonEmptyWorksheets[0]!;
  }

  if (worksheet.rowCount > limits.maxRows + 1) {
    throw new Error(`XLSX exceeds the configured row limit of ${limits.maxRows}`);
  }
  if (worksheet.columnCount > limits.maxColumns) {
    throw new Error(`XLSX exceeds the configured column limit of ${limits.maxColumns}`);
  }

  const headerRow = worksheet.getRow(1);
  const headers: string[] = [];
  for (let column = 1; column <= worksheet.columnCount; column += 1) {
    const header = cellText(headerRow.getCell(column)).trim();
    if (!header) throw new Error(`XLSX contains an empty header in column ${column}`);
    headers.push(header);
  }
  const seenHeaders = new Set<string>();
  for (const header of headers) {
    const normalized = header.toLocaleLowerCase("en-US");
    if (seenHeaders.has(normalized)) throw new Error(`XLSX contains duplicate column: ${header}`);
    seenHeaders.add(normalized);
  }

  const rows: ParsedCsvRow[] = [];
  for (let rowNumber = 2; rowNumber <= worksheet.rowCount; rowNumber += 1) {
    const row = worksheet.getRow(rowNumber);
    const values: Record<string, string> = {};
    let hasValue = false;
    const issues: ParsedCsvRow["issues"][number][] = [];
    if (row.cellCount > headers.length) {
      issues.push({
        code: "row_column_count_mismatch",
        message: `Expected ${headers.length} columns, received ${row.cellCount}`,
      });
    }
    for (let column = 1; column <= headers.length; column += 1) {
      const value = cellText(row.getCell(column));
      if (value.length > limits.maxCellCharacters) {
        issues.push({
          code: "cell_too_long",
          message: `Column "${headers[column - 1]}" exceeds the configured character limit`,
        });
      }
      if (value.trim()) hasValue = true;
      values[headers[column - 1]!] = value;
    }
    if (!hasValue && issues.length === 0) continue;
    rows.push({ rowNumber, values, issues });
  }

  if (rows.length > limits.maxRows) {
    throw new Error(`XLSX exceeds the configured row limit of ${limits.maxRows}`);
  }
  return { headers, rows };
}
