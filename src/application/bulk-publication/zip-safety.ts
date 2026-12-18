import { stat } from "node:fs/promises";
import * as yauzl from "yauzl";

export interface SafeZipLimits {
  maxArchiveBytes: number;
  maxEntries: number;
  maxTotalUncompressedBytes: number;
  maxEntryUncompressedBytes: number;
  maxCompressionRatio: number;
}

export interface SafeZipEntry {
  fileName: string;
  compressedBytes: number;
  uncompressedBytes: number;
  isDirectory: boolean;
}

export const XLSX_ZIP_LIMITS: Readonly<SafeZipLimits> = {
  maxArchiveBytes: 32 * 1024 * 1024,
  maxEntries: 20_000,
  maxTotalUncompressedBytes: 256 * 1024 * 1024,
  maxEntryUncompressedBytes: 128 * 1024 * 1024,
  maxCompressionRatio: 250,
};

export const PASSPORT_ZIP_LIMITS: Readonly<SafeZipLimits> = {
  maxArchiveBytes: 128 * 1024 * 1024,
  maxEntries: 18_001,
  maxTotalUncompressedBytes: 512 * 1024 * 1024,
  maxEntryUncompressedBytes: 10 * 1024 * 1024,
  maxCompressionRatio: 200,
};

interface ZipEntryHandle {
  entry: yauzl.Entry;
  read(maxBytes: number): Promise<Buffer>;
}

class AsyncQueue<T> {
  private values: T[] = [];
  private waiters: Array<{ resolve: (result: IteratorResult<T>) => void; reject: (error: Error) => void }> = [];
  private ended = false;
  private failure?: Error;

  push(value: T): void {
    const waiter = this.waiters.shift();
    if (waiter) waiter.resolve({ value, done: false });
    else this.values.push(value);
  }

  finish(): void {
    this.ended = true;
    while (this.waiters.length > 0 && this.values.length === 0) {
      this.waiters.shift()!.resolve({ value: undefined, done: true });
    }
  }

  fail(error: Error): void {
    this.failure = error;
    this.ended = true;
    while (this.waiters.length > 0 && this.values.length === 0) {
      this.waiters.shift()!.reject(error);
    }
  }

  next(): Promise<IteratorResult<T>> {
    if (this.values.length > 0) return Promise.resolve({ value: this.values.shift()!, done: false });
    if (this.failure) return Promise.reject(this.failure);
    if (this.ended) return Promise.resolve({ value: undefined, done: true });
    return new Promise((resolve, reject) => this.waiters.push({ resolve, reject }));
  }
}

function openZipFile(filePath: string): Promise<yauzl.ZipFile> {
  return new Promise((resolve, reject) => {
    yauzl.open(filePath, {
      lazyEntries: true,
      autoClose: false,
      decodeStrings: true,
      strictFileNames: true,
      validateEntrySizes: true,
    }, (error, zipFile) => {
      if (error || !zipFile) reject(error ?? new Error("Unable to open ZIP archive"));
      else resolve(zipFile);
    });
  });
}

function readZipEntry(zipFile: yauzl.ZipFile, entry: yauzl.Entry, maxBytes: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    zipFile.openReadStream(entry, (error, stream) => {
      if (error || !stream) {
        reject(error ?? new Error("Unable to read ZIP entry"));
        return;
      }
      const chunks: Buffer[] = [];
      let totalBytes = 0;
      stream.on("data", (chunk: Buffer) => {
        totalBytes += chunk.length;
        if (totalBytes > maxBytes) {
          stream.destroy(new Error(`ZIP entry exceeds the read limit of ${maxBytes} bytes`));
          return;
        }
        chunks.push(chunk);
      });
      stream.on("error", reject);
      stream.on("end", () => resolve(Buffer.concat(chunks, totalBytes)));
    });
  });
}

async function* iterateZipEntries(filePath: string): AsyncGenerator<ZipEntryHandle> {
  const zipFile = await openZipFile(filePath);
  const queue = new AsyncQueue<yauzl.Entry>();
  zipFile.on("entry", (entry: yauzl.Entry) => queue.push(entry));
  zipFile.on("end", () => queue.finish());
  zipFile.on("error", (error: Error) => queue.fail(error));
  zipFile.readEntry();

  try {
    while (true) {
      const next = await queue.next();
      if (next.done) break;
      const entry = next.value;
      yield {
        entry,
        read: (maxBytes: number) => readZipEntry(zipFile, entry, maxBytes),
      };
      zipFile.readEntry();
    }
  } finally {
    zipFile.close();
  }
}

export function validateSafeZipEntryName(fileName: string): { normalizedPath: string; isDirectory: boolean } {
  if (!fileName || fileName.includes("\\") || fileName.includes("\u0000")
    || fileName.startsWith("/") || /^[A-Za-z]:/.test(fileName)) {
    throw new Error("ZIP contains an unsafe entry path");
  }
  const isDirectory = fileName.endsWith("/");
  const segments = fileName.split("/");
  if (isDirectory) segments.pop();
  if (segments.length === 0 || segments.some((segment) => !segment || segment === "." || segment === "..")) {
    throw new Error("ZIP contains an unsafe entry path");
  }
  return {
    normalizedPath: segments.join("/").normalize("NFC"),
    isDirectory,
  };
}

function validateZipEntryMetadata(entry: yauzl.Entry, limits: SafeZipLimits): SafeZipEntry {
  const { normalizedPath, isDirectory } = validateSafeZipEntryName(entry.fileName);
  if ((entry.generalPurposeBitFlag & 0x0001) !== 0) {
    throw new Error(`Encrypted ZIP entry is not supported: ${normalizedPath}`);
  }
  const unixMode = (entry.externalFileAttributes >>> 16) & 0xffff;
  const fileType = unixMode & 0o170000;
  if (fileType !== 0 && fileType !== 0o100000 && fileType !== 0o040000) {
    throw new Error(`ZIP contains a link or special file: ${normalizedPath}`);
  }
  if (entry.uncompressedSize > limits.maxEntryUncompressedBytes) {
    throw new Error(`ZIP entry exceeds the uncompressed size limit: ${normalizedPath}`);
  }
  if (entry.uncompressedSize > 0) {
    if (entry.compressedSize <= 0
      || entry.uncompressedSize / entry.compressedSize > limits.maxCompressionRatio) {
      throw new Error(`ZIP entry exceeds the compression-ratio limit: ${normalizedPath}`);
    }
  }
  return {
    fileName: normalizedPath,
    compressedBytes: entry.compressedSize,
    uncompressedBytes: entry.uncompressedSize,
    isDirectory,
  };
}

/**
 * Inspect a ZIP central directory without extracting paths to disk.
 * Optional capture paths are read with an explicit per-entry byte cap.
 */
export async function inspectSafeZipFile(
  filePath: string,
  limits: SafeZipLimits,
  capturePaths: readonly string[] = [],
  captureMaxBytes = 1_000_000,
): Promise<{ entries: readonly SafeZipEntry[]; captured: ReadonlyMap<string, Buffer> }> {
  const file = await stat(filePath);
  if (!file.isFile() || file.size < 22 || file.size > limits.maxArchiveBytes) {
    throw new Error(`ZIP archive must be between 22 and ${limits.maxArchiveBytes} bytes`);
  }
  const entries: SafeZipEntry[] = [];
  const captured = new Map<string, Buffer>();
  const names = new Set<string>();
  let totalUncompressedBytes = 0;

  for await (const handle of iterateZipEntries(filePath)) {
    if (entries.length >= limits.maxEntries) throw new Error("ZIP archive exceeds the entry-count limit");
    const safeEntry = validateZipEntryMetadata(handle.entry, limits);
    const key = safeEntry.fileName.normalize("NFC").toLocaleLowerCase("en-US");
    if (names.has(key)) throw new Error(`ZIP contains a duplicate path: ${safeEntry.fileName}`);
    names.add(key);
    totalUncompressedBytes += safeEntry.uncompressedBytes;
    if (totalUncompressedBytes > limits.maxTotalUncompressedBytes) {
      throw new Error("ZIP archive exceeds the total uncompressed size limit");
    }
    entries.push(safeEntry);
    if (capturePaths.includes(safeEntry.fileName)) {
      if (safeEntry.isDirectory) throw new Error("A ZIP capture path cannot be a directory");
      captured.set(safeEntry.fileName, await handle.read(Math.min(captureMaxBytes, safeEntry.uncompressedBytes + 1)));
    }
  }
  return { entries, captured };
}

/** Re-open and stream one referenced file at a time; no archive path is extracted to disk. */
export async function* streamSafeZipFiles(
  filePath: string,
  wantedPaths: ReadonlySet<string>,
  limits: SafeZipLimits,
): AsyncGenerator<{ entry: SafeZipEntry; bytes: Buffer }> {
  const file = await stat(filePath);
  if (!file.isFile() || file.size < 22 || file.size > limits.maxArchiveBytes) {
    throw new Error(`ZIP archive must be between 22 and ${limits.maxArchiveBytes} bytes`);
  }
  const seen = new Set<string>();
  const names = new Set<string>();
  let totalUncompressedBytes = 0;
  let entryCount = 0;
  for await (const handle of iterateZipEntries(filePath)) {
    entryCount += 1;
    if (entryCount > limits.maxEntries) throw new Error("ZIP archive exceeds the entry-count limit");
    const entry = validateZipEntryMetadata(handle.entry, limits);
    const key = entry.fileName.normalize("NFC").toLocaleLowerCase("en-US");
    if (names.has(key)) throw new Error(`ZIP contains a duplicate path: ${entry.fileName}`);
    names.add(key);
    totalUncompressedBytes += entry.uncompressedBytes;
    if (totalUncompressedBytes > limits.maxTotalUncompressedBytes) {
      throw new Error("ZIP archive exceeds the total uncompressed size limit");
    }
    if (wantedPaths.has(entry.fileName)) {
      if (entry.isDirectory) throw new Error("A requested ZIP file path is a directory");
      const bytes = await handle.read(limits.maxEntryUncompressedBytes);
      if (bytes.length !== entry.uncompressedBytes) {
        throw new Error(`ZIP entry size mismatch: ${entry.fileName}`);
      }
      seen.add(entry.fileName);
      yield { entry, bytes };
    }
  }
  for (const wanted of wantedPaths) {
    if (!seen.has(wanted)) throw new Error(`ZIP archive is missing a referenced file: ${wanted}`);
  }
}
