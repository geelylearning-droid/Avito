import { Worker } from "node:worker_threads";

export interface XlsxExtractedCell {
  value: string;
  formula?: string;
  cachedValue?: string;
  styleIndex: number;
  numberFormat: string;
  coordinate: string;
}

export interface XlsxExtractedRow {
  rowNumber: number;
  cells: Array<XlsxExtractedCell | undefined>;
}

export interface XlsxExtractedSheet {
  name: string;
  rows: XlsxExtractedRow[];
}

export interface XlsxWorkbookExtraction {
  sheets: XlsxExtractedSheet[];
  warnings: string[];
}

interface XlsxWorkerResult {
  ok: boolean;
  result?: XlsxWorkbookExtraction;
  error?: string;
}

export interface XlsxExtractionOptions {
  maxBytes?: number;
  timeoutMs?: number;
}

const DEFAULT_MAX_BYTES = 5 * 1024 * 1024;
const DEFAULT_TIMEOUT_MS = 10_000;

/** Parses a bounded OOXML workbook in an isolated worker; formulas are never executed. */
export async function extractXlsxWorkbook(
  input: Uint8Array,
  options: XlsxExtractionOptions = {},
): Promise<XlsxWorkbookExtraction> {
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > 25 * 1024 * 1024) {
    throw new Error("maxBytes must be an integer from 1 byte to 25 MiB.");
  }
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60_000) {
    throw new Error("timeoutMs must be an integer from 1 to 60000.");
  }
  if (input.byteLength < 22 || input.byteLength > maxBytes) {
    throw new Error("XLSX input is empty or exceeds the configured byte limit.");
  }
  if (input[0] !== 0x50 || input[1] !== 0x4b) {
    throw new Error("Файл должен быть книгой Excel .xlsx. Форматы .xls и .xlsm не поддерживаются.");
  }

  const worker = new Worker(new URL("./xlsx-extraction-worker.js", import.meta.url), {
    workerData: { bytes: Buffer.from(input) },
    resourceLimits: { maxOldGenerationSizeMb: 128, maxYoungGenerationSizeMb: 32, stackSizeMb: 4 },
  });
  const result = await new Promise<XlsxWorkerResult>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      void worker.terminate().finally(() => reject(new Error("XLSX_PARSE_TIMEOUT")));
    }, timeoutMs);
    const finish = (callback: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      callback();
    };
    worker.once("message", (message: XlsxWorkerResult) => finish(() => resolve(message)));
    worker.once("error", (error) => finish(() => reject(error)));
    worker.once("exit", (code) => {
      if (code !== 0) finish(() => reject(new Error("XLSX parser worker exited with code " + code + ".")));
      else finish(() => reject(new Error("XLSX parser worker exited without a result.")));
    });
  });
  if (!result.ok || !result.result) throw new Error(result.error ?? "XLSX parsing failed.");
  return result.result;
}
