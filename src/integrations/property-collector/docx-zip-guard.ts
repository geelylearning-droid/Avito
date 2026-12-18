export interface DocxZipLimits {
  maxInputBytes?: number;
  maxEntries?: number;
  maxEntryUncompressedBytes?: number;
  maxTotalUncompressedBytes?: number;
  maxCompressionRatio?: number;
}

export interface DocxZipInspection {
  entryCount: number;
  compressedBytes: number;
  uncompressedBytes: number;
}

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_DIRECTORY_SIGNATURE = 0x02014b50;
const LOCAL_FILE_SIGNATURE = 0x04034b50;
const DEFAULT_LIMITS = {
  maxInputBytes: 5 * 1024 * 1024,
  maxEntries: 400,
  maxEntryUncompressedBytes: 8 * 1024 * 1024,
  maxTotalUncompressedBytes: 25 * 1024 * 1024,
  maxCompressionRatio: 200,
};

function fail(message: string): never {
  throw new Error(`DOCX archive rejected: ${message}`);
}

/**
 * Reads ZIP central-directory metadata without inflating entries. This prevents
 * Mammoth/JSZip from receiving oversized, encrypted, path-traversing or ZIP64
 * containers before the configured archive limits have been checked.
 */
export function inspectDocxZip(
  input: Uint8Array,
  overrides: DocxZipLimits = {},
): DocxZipInspection {
  const limits = { ...DEFAULT_LIMITS, ...overrides };
  for (const [key, value] of Object.entries(limits)) {
    if (!Number.isSafeInteger(value) || value < 1) fail(`invalid ${key} limit`);
  }

  const bytes = Buffer.from(input);
  if (bytes.byteLength < 22 || bytes.byteLength > limits.maxInputBytes) {
    fail(`input must be between 22 and ${limits.maxInputBytes} bytes`);
  }

  const minEocdOffset = Math.max(0, bytes.byteLength - 22 - 65_535);
  let eocdOffset = -1;
  for (let offset = bytes.byteLength - 22; offset >= minEocdOffset; offset -= 1) {
    if (bytes.readUInt32LE(offset) === EOCD_SIGNATURE) {
      const commentLength = bytes.readUInt16LE(offset + 20);
      if (offset + 22 + commentLength === bytes.byteLength) {
        eocdOffset = offset;
        break;
      }
    }
  }
  if (eocdOffset < 0) fail("end-of-central-directory record is missing");

  const diskNumber = bytes.readUInt16LE(eocdOffset + 4);
  const centralDirectoryDisk = bytes.readUInt16LE(eocdOffset + 6);
  const entriesOnDisk = bytes.readUInt16LE(eocdOffset + 8);
  const entryCount = bytes.readUInt16LE(eocdOffset + 10);
  const centralDirectorySize = bytes.readUInt32LE(eocdOffset + 12);
  const centralDirectoryOffset = bytes.readUInt32LE(eocdOffset + 16);

  if (diskNumber !== 0 || centralDirectoryDisk !== 0 || entriesOnDisk !== entryCount) {
    fail("multi-disk ZIP archives are not supported");
  }
  if (entryCount === 0xffff || centralDirectorySize === 0xffffffff ||
      centralDirectoryOffset === 0xffffffff) {
    fail("ZIP64 archives are not supported by this bounded adapter");
  }
  if (entryCount < 1 || entryCount > limits.maxEntries) {
    fail(`entry count exceeds the ${limits.maxEntries}-entry limit`);
  }
  if (centralDirectoryOffset + centralDirectorySize > eocdOffset) {
    fail("central directory points outside the archive");
  }

  const names = new Set<string>();
  let cursor = centralDirectoryOffset;
  let compressedBytes = 0;
  let uncompressedBytes = 0;
  let hasContentTypes = false;
  let hasRootRelationships = false;
  let hasMainDocument = false;

  for (let index = 0; index < entryCount; index += 1) {
    if (cursor + 46 > centralDirectoryOffset + centralDirectorySize ||
        bytes.readUInt32LE(cursor) !== CENTRAL_DIRECTORY_SIGNATURE) {
      fail("central directory entry is malformed");
    }

    const flags = bytes.readUInt16LE(cursor + 8);
    const method = bytes.readUInt16LE(cursor + 10);
    const compressedSize = bytes.readUInt32LE(cursor + 20);
    const uncompressedSize = bytes.readUInt32LE(cursor + 24);
    const fileNameLength = bytes.readUInt16LE(cursor + 28);
    const extraLength = bytes.readUInt16LE(cursor + 30);
    const commentLength = bytes.readUInt16LE(cursor + 32);
    const diskStart = bytes.readUInt16LE(cursor + 34);
    const externalAttributes = bytes.readUInt32LE(cursor + 38);
    const localHeaderOffset = bytes.readUInt32LE(cursor + 42);
    const entryEnd = cursor + 46 + fileNameLength + extraLength + commentLength;

    if (entryEnd > centralDirectoryOffset + centralDirectorySize) {
      fail("central directory entry exceeds its declared bounds");
    }
    if ((flags & 0x0001) !== 0) fail("encrypted entries are not supported");
    if (diskStart !== 0) fail("multi-disk entry is not supported");
    if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff ||
        localHeaderOffset === 0xffffffff) {
      fail("ZIP64 entries are not supported");
    }
    if (method !== 0 && method !== 8) fail("only stored and deflate compression are supported");

    const nameBytes = bytes.subarray(cursor + 46, cursor + 46 + fileNameLength);
    const name = nameBytes.toString("utf8");
    const normalizedName = name.replaceAll("\\", "/");
    if (!name || name.includes("\0") || normalizedName.startsWith("/") ||
        /^[a-zA-Z]:/.test(normalizedName) ||
        normalizedName.split("/").some((part) => part === "..")) {
      fail("entry contains an unsafe entry path");
    }
    if (names.has(normalizedName)) fail("duplicate archive entry name");
    names.add(normalizedName);

    const unixMode = externalAttributes >>> 16;
    if ((unixMode & 0xf000) === 0xa000) fail("symbolic-link entries are not supported");
    if (uncompressedSize > limits.maxEntryUncompressedBytes) {
      fail(`entry ${normalizedName} exceeds the per-entry uncompressed-size limit`);
    }
    if (uncompressedSize > 0 && (compressedSize === 0 ||
        uncompressedSize / compressedSize > limits.maxCompressionRatio)) {
      fail(`entry ${normalizedName} exceeds the decompression safety compression-ratio limit`);
    }

    const localHeaderEnd = localHeaderOffset + 30;
    if (localHeaderEnd > centralDirectoryOffset ||
        bytes.readUInt32LE(localHeaderOffset) !== LOCAL_FILE_SIGNATURE) {
      fail(`entry ${normalizedName} has an invalid local-file header`);
    }
    const localNameLength = bytes.readUInt16LE(localHeaderOffset + 26);
    const localExtraLength = bytes.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderEnd + localNameLength + localExtraLength;
    if (dataStart + compressedSize > centralDirectoryOffset) {
      fail(`entry ${normalizedName} data exceeds the archive bounds`);
    }

    compressedBytes += compressedSize;
    uncompressedBytes += uncompressedSize;
    if (uncompressedBytes > limits.maxTotalUncompressedBytes) {
      fail(`archive exceeds the ${limits.maxTotalUncompressedBytes}-byte uncompressed-size limit`);
    }

    if (normalizedName === "[Content_Types].xml") hasContentTypes = true;
    if (normalizedName === "_rels/.rels") hasRootRelationships = true;
    if (normalizedName === "word/document.xml") hasMainDocument = true;
    cursor = entryEnd;
  }

  if (cursor !== centralDirectoryOffset + centralDirectorySize) {
    fail("central directory size does not match its entries");
  }
  if (!hasContentTypes || !hasRootRelationships || !hasMainDocument) {
    fail("required DOCX package parts are missing");
  }

  return { entryCount, compressedBytes, uncompressedBytes };
}
