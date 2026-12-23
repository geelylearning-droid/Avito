import { parentPort, workerData } from "node:worker_threads";
import { inflateRawSync } from "node:zlib";
import { Parser } from "saxen";

const LIMITS = {
  maxInputBytes: 5 * 1024 * 1024,
  maxEntries: 400,
  maxEntryBytes: 8 * 1024 * 1024,
  maxTotalBytes: 25 * 1024 * 1024,
  maxRatio: 100,
  maxSheets: 10,
  maxRows: 1000,
  maxColumns: 40,
  maxCells: 20_000,
  maxSharedStrings: 20_000,
  maxSharedStringLength: 4_000,
  maxXmlBytes: 8 * 1024 * 1024,
};

function fail(message) { throw new Error("XLSX rejected: " + message); }

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function safePartName(name) {
  const normalized = name;
  if (!name || name.includes("\\") || name.includes("\0") || normalized.startsWith("/") || /^[a-zA-Z]:/.test(normalized) ||
      normalized.split("/").some((part) => part === "..") || normalized.includes("//")) {
    fail("unsafe or non-canonical archive path");
  }
  return normalized;
}

function allowedPart(name) {
  return name === "[Content_Types].xml" || name === "_rels/.rels" ||
    name === "docProps/app.xml" || name === "docProps/core.xml" ||
    name === "xl/workbook.xml" || name === "xl/_rels/workbook.xml.rels" ||
    name === "xl/sharedStrings.xml" || name === "xl/styles.xml" ||
    /^xl\/theme\/theme[0-9]+\.xml$/.test(name) ||
    /^xl\/worksheets\/sheet[0-9]+\.xml$/.test(name);
}

function unzipAllowedParts(input) {
  const bytes = Buffer.from(input);
  if (bytes.length < 22 || bytes.length > LIMITS.maxInputBytes) fail("file must be between 22 bytes and 5 MiB");
  const min = Math.max(0, bytes.length - 22 - 65_535);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= min; i -= 1) {
    if (bytes.readUInt32LE(i) === 0x06054b50 && i + 22 + bytes.readUInt16LE(i + 20) === bytes.length) {
      eocd = i; break;
    }
  }
  if (eocd < 0) fail("ZIP end-of-central-directory record is missing");
  const disk = bytes.readUInt16LE(eocd + 4);
  const cdDisk = bytes.readUInt16LE(eocd + 6);
  const diskCount = bytes.readUInt16LE(eocd + 8);
  const count = bytes.readUInt16LE(eocd + 10);
  const cdSize = bytes.readUInt32LE(eocd + 12);
  const cdOffset = bytes.readUInt32LE(eocd + 16);
  if (disk || cdDisk || diskCount !== count) fail("multi-disk ZIP is not supported");
  if (count === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) fail("ZIP64 is not supported");
  if (count < 1 || count > LIMITS.maxEntries) fail("archive entry count exceeds limit");
  if (cdOffset + cdSize !== eocd) fail("central directory bounds are invalid");

  const entries = [];
  const names = new Set();
  let cursor = cdOffset;
  let total = 0;
  const ranges = [];
  for (let i = 0; i < count; i += 1) {
    if (cursor + 46 > cdOffset + cdSize || bytes.readUInt32LE(cursor) !== 0x02014b50) fail("malformed central directory");
    const flags = bytes.readUInt16LE(cursor + 8);
    const method = bytes.readUInt16LE(cursor + 10);
    const crc = bytes.readUInt32LE(cursor + 16);
    const compressed = bytes.readUInt32LE(cursor + 20);
    const uncompressed = bytes.readUInt32LE(cursor + 24);
    const nameLength = bytes.readUInt16LE(cursor + 28);
    const extraLength = bytes.readUInt16LE(cursor + 30);
    const commentLength = bytes.readUInt16LE(cursor + 32);
    const diskStart = bytes.readUInt16LE(cursor + 34);
    const localOffset = bytes.readUInt32LE(cursor + 42);
    const end = cursor + 46 + nameLength + extraLength + commentLength;
    if (end > cdOffset + cdSize) fail("central directory entry exceeds its bounds");
    if ((flags & 0x0001) !== 0 || (flags & 0x0008) !== 0 || (flags & ~0x0806) !== 0) fail("encrypted, data-descriptor or unsupported ZIP flags");
    if (diskStart !== 0) fail("multi-disk entry is not supported");
    if (compressed === 0xffffffff || uncompressed === 0xffffffff || localOffset === 0xffffffff) fail("ZIP64 entry is not supported");
    if (method !== 0 && method !== 8) fail("only stored and deflate ZIP entries are supported");
    const name = safePartName(bytes.subarray(cursor + 46, cursor + 46 + nameLength).toString("utf8"));
    if (names.has(name)) fail("duplicate ZIP entry name");
    names.add(name);
    if (!allowedPart(name)) fail("unsupported workbook part: " + name);
    if (uncompressed > LIMITS.maxEntryBytes) fail("entry exceeds per-file decompression limit: " + name);
    if (uncompressed > 0 && (compressed === 0 || uncompressed / compressed > LIMITS.maxRatio)) fail("entry exceeds compression-ratio limit: " + name);
    total += uncompressed;
    if (total > LIMITS.maxTotalBytes) fail("archive exceeds total decompressed-size limit");

    if (localOffset + 30 > cdOffset || bytes.readUInt32LE(localOffset) !== 0x04034b50) fail("invalid local file header");
    const localFlags = bytes.readUInt16LE(localOffset + 6);
    const localMethod = bytes.readUInt16LE(localOffset + 8);
    const localNameLength = bytes.readUInt16LE(localOffset + 26);
    const localExtraLength = bytes.readUInt16LE(localOffset + 28);
    const localName = bytes.subarray(localOffset + 30, localOffset + 30 + localNameLength).toString("utf8");
    if (localFlags !== flags || localMethod !== method || localName !== name) fail("local and central ZIP headers disagree");
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const dataEnd = dataStart + compressed;
    if (dataStart > cdOffset || dataEnd > cdOffset) fail("compressed entry data is outside archive bounds");
    if (bytes.readUInt32LE(localOffset + 14) !== crc ||
        bytes.readUInt32LE(localOffset + 18) !== compressed ||
        bytes.readUInt32LE(localOffset + 22) !== uncompressed) fail("local ZIP size or CRC metadata disagrees");
    let rangeEnd = dataEnd;
    if ((flags & 0x0008) !== 0) {
      let descriptorOffset = dataEnd;
      if (descriptorOffset + 16 <= cdOffset && bytes.readUInt32LE(descriptorOffset) === 0x08074b50) descriptorOffset += 4;
      if (descriptorOffset + 12 > cdOffset ||
          bytes.readUInt32LE(descriptorOffset) !== crc ||
          bytes.readUInt32LE(descriptorOffset + 4) !== compressed ||
          bytes.readUInt32LE(descriptorOffset + 8) !== uncompressed) {
        fail("data descriptor does not match central directory metadata");
      }
      rangeEnd = descriptorOffset + 12;
    }
    ranges.push([localOffset, rangeEnd]);
    entries.push({ name, method, crc, compressed, uncompressed, dataStart, dataEnd });
    cursor = end;
  }
  if (cursor !== cdOffset + cdSize) fail("central directory entry count or size mismatch");
  ranges.sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < ranges.length; i += 1) if (ranges[i][0] < ranges[i - 1][1]) fail("overlapping ZIP entries");

  const parts = new Map();
  for (const entry of entries) {
    const compressed = bytes.subarray(entry.dataStart, entry.dataEnd);
    let data;
    try {
      data = entry.method === 0
        ? Buffer.from(compressed)
        : inflateRawSync(compressed, { maxOutputLength: entry.uncompressed + 1 });
    } catch { fail("unable to safely decompress " + entry.name); }
    if (data.length !== entry.uncompressed || crc32(data) !== entry.crc) fail("decompressed size or CRC mismatch for " + entry.name);
    parts.set(entry.name, data);
  }
  for (const required of ["[Content_Types].xml", "_rels/.rels", "xl/workbook.xml", "xl/_rels/workbook.xml.rels"]) {
    if (!parts.has(required)) fail("required OOXML part is missing: " + required);
  }
  return parts;
}

function xmlText(bytes, partName) {
  if (!bytes) return "";
  if (bytes.length > LIMITS.maxXmlBytes) fail("XML part exceeds size limit: " + partName);
  const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) fail("DTD and custom entities are forbidden: " + partName);
  return text;
}

function parseXml(xml, partName, handlers) {
  const parser = new Parser();
  let firstError;
  let depth = 0;
  let elementCount = 0;
  parser.on("error", (error) => { firstError ??= error; });
  parser.on("warn", (warning) => { firstError ??= new Error(String(warning)); });
  parser.on("openTag", (name, getAttributes) => {
    depth += 1;
    elementCount += 1;
    if (depth > 64) fail("XML nesting exceeds 64 levels in " + partName);
    if (elementCount > 100_000) fail("XML element count exceeds 100000 in " + partName);
    handlers.open?.(name, getAttributes?.() ?? {});
  });
  parser.on("closeTag", (name) => {
    handlers.close?.(name);
    depth -= 1;
    if (depth < 0) fail("XML element nesting is invalid in " + partName);
  });
  parser.on("text", (value, decode) => handlers.text?.(typeof decode === "function" ? decode(value) : value));
  const result = parser.parse(xml);
  if (firstError || result || depth !== 0) fail("malformed XML in " + partName + ": " + String(firstError ?? result ?? "unbalanced element nesting"));
}

function parseRelationships(xml, partName) {
  const relationships = [];
  const ids = new Set();
  parseXml(xml, partName, {
    open(name, attrs) {
      if (name !== "Relationship") return;
      if (String(attrs.TargetMode ?? "").toLowerCase() === "external") fail("external relationships are not supported");
      const id = String(attrs.Id ?? "");
      const type = String(attrs.Type ?? "");
      const target = String(attrs.Target ?? "");
      if (!id || !type || !target || ids.has(id)) fail("relationship ID, type or target is invalid");
      ids.add(id);
      relationships.push({ id, type, target });
    },
  });
  return relationships;
}

function resolveTarget(baseDir, target) {
  if (!target || target.includes("\\") || target.includes(":") || target.includes("\0")) fail("invalid relationship target");
  const raw = target.startsWith("/") ? target.slice(1) : baseDir + "/" + target;
  const parts = [];
  for (const part of raw.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") fail("relationship target escapes workbook package");
    parts.push(part);
  }
  const resolved = parts.join("/");
  if (!allowedPart(resolved)) fail("relationship references unsupported part: " + resolved);
  return resolved;
}

function parseSharedStrings(xml) {
  const strings = [];
  let current = null;
  let inText = false;
  parseXml(xml, "xl/sharedStrings.xml", {
    open(name) {
      if (name === "si") current = "";
      if (name === "t" && current !== null) inText = true;
    },
    text(value) { if (current !== null && inText) current += value; },
    close(name) {
      if (name === "t") inText = false;
      if (name === "si") {
        if (current.length > LIMITS.maxSharedStringLength) fail("shared string exceeds length limit");
        strings.push(current);
        if (strings.length > LIMITS.maxSharedStrings) fail("shared string count exceeds limit");
        current = null;
      }
    },
  });
  return strings;
}

function parseStyles(xml) {
  const customFormats = new Map();
  const cellFormats = [];
  let inCellXfs = false;
  parseXml(xml, "xl/styles.xml", {
    open(name, attrs) {
      if (name === "cellXfs") inCellXfs = true;
      if (name === "numFmt") {
        const id = Number(attrs.numFmtId);
        if (Number.isInteger(id) && typeof attrs.formatCode === "string") customFormats.set(id, String(attrs.formatCode).slice(0, 200));
      }
      if (name === "xf" && inCellXfs) cellFormats.push(Number(attrs.numFmtId ?? 0));
    },
    close(name) { if (name === "cellXfs") inCellXfs = false; },
  });
  return cellFormats.map((id) => customFormats.get(id) ?? ({ 0: "General", 1: "0", 2: "0.00", 3: "#,##0", 4: "#,##0.00", 9: "0%", 10: "0.00%" }[id] ?? "built-in:" + id));
}

function parseColumn(ref) {
  const match = /^([A-Z]{1,3})([1-9][0-9]*)$/.exec(ref);
  if (!match) fail("invalid worksheet cell reference");
  let column = 0;
  for (const char of match[1]) column = column * 26 + char.charCodeAt(0) - 64;
  const row = Number(match[2]);
  if (column < 1 || column > LIMITS.maxColumns || row > LIMITS.maxRows) fail("worksheet cell is outside configured row/column limits");
  return { column: column - 1, row };
}

function parseWorksheet(xml, partName, sharedStrings, styles) {
  const rows = new Map();
  let currentRow = 0;
  let currentCell = null;
  let activeText = null;
  let totalCells = 0;
  parseXml(xml, partName, {
    open(name, attrs) {
      if (name === "row") {
        currentRow = Number(attrs.r ?? 0);
        if (!Number.isInteger(currentRow) || currentRow < 1 || currentRow > LIMITS.maxRows) fail("worksheet row is outside configured limits");
        if (!rows.has(currentRow)) rows.set(currentRow, []);
      } else if (name === "c") {
        const ref = String(attrs.r ?? "");
        const position = parseColumn(ref);
        if (position.row !== currentRow) fail("cell reference does not match containing row");
        currentCell = { ref, column: position.column, type: String(attrs.t ?? "n"), styleIndex: Number(attrs.s ?? 0), formula: "", cached: "", inline: "" };
        totalCells += 1;
        if (totalCells > LIMITS.maxCells) fail("worksheet cell count exceeds limit");
      } else if (currentCell && name === "f") activeText = "formula";
      else if (currentCell && name === "v") activeText = "cached";
      else if (currentCell && name === "t" && currentCell.type === "inlineStr") activeText = "inline";
    },
    text(value) {
      if (!currentCell || !activeText) return;
      if (activeText === "formula") currentCell.formula += value;
      else if (activeText === "cached") currentCell.cached += value;
      else currentCell.inline += value;
    },
    close(name) {
      if (name === "f" || name === "v" || name === "t") activeText = null;
      if (name === "c" && currentCell) {
        let value = currentCell.cached;
        if (currentCell.type === "s" && value !== "") {
          const index = Number(value);
          if (!Number.isInteger(index) || index < 0 || index >= sharedStrings.length) fail("shared string index is invalid");
          value = sharedStrings[index];
        } else if (currentCell.type === "inlineStr") value = currentCell.inline;
        else if (currentCell.type === "b") value = value === "1" ? "TRUE" : value === "0" ? "FALSE" : value;
        const style = styles[currentCell.styleIndex] ?? "unknown-style:" + currentCell.styleIndex;
        const row = rows.get(currentRow);
        if (row[currentCell.column]) fail("duplicate worksheet cell coordinate");
        row[currentCell.column] = {
          value: value ?? "",
          formula: currentCell.formula || undefined,
          cachedValue: currentCell.formula ? (currentCell.cached || undefined) : undefined,
          styleIndex: currentCell.styleIndex,
          numberFormat: style,
          coordinate: currentCell.ref,
        };
        currentCell = null;
      }
      if (name === "row") currentRow = 0;
    },
  });
  return [...rows.entries()].sort((a, b) => a[0] - b[0]).map(([rowNumber, cells]) => ({ rowNumber, cells }));
}

function extractWorkbook(bytes) {
  const parts = unzipAllowedParts(bytes);
  const contentTypes = xmlText(parts.get("[Content_Types].xml"), "[Content_Types].xml");
  if (/macroEnabled|vbaProject|externalLink/i.test(contentTypes)) fail("macro-enabled workbooks and external links are not supported");
  const rootRels = parseRelationships(xmlText(parts.get("_rels/.rels"), "_rels/.rels"), "_rels/.rels");
  let hasWorkbookRelationship = false;
  for (const rel of rootRels) {
    const target = resolveTarget("", rel.target);
    if (rel.type.endsWith("/officeDocument")) {
      if (target !== "xl/workbook.xml") fail("root officeDocument relationship points to an unsupported part");
      hasWorkbookRelationship = true;
    } else if (rel.type.endsWith("/core-properties")) {
      if (target !== "docProps/core.xml") fail("core properties relationship target is invalid");
    } else if (rel.type.endsWith("/extended-properties")) {
      if (target !== "docProps/app.xml") fail("extended properties relationship target is invalid");
    } else fail("unsupported root relationship type");
  }
  if (!hasWorkbookRelationship) fail("root relationship does not identify xl/workbook.xml");
  const workbookRels = parseRelationships(xmlText(parts.get("xl/_rels/workbook.xml.rels"), "xl/_rels/workbook.xml.rels"), "xl/_rels/workbook.xml.rels");
  const byId = new Map();
  for (const rel of workbookRels) {
    const target = resolveTarget("xl", rel.target);
    if (rel.type.endsWith("/worksheet")) {
      if (!/^xl\/worksheets\/sheet[0-9]+\.xml$/.test(target)) fail("worksheet relationship target is invalid");
    } else if (rel.type.endsWith("/styles")) {
      if (target !== "xl/styles.xml") fail("styles relationship target is invalid");
    } else if (rel.type.endsWith("/sharedStrings")) {
      if (target !== "xl/sharedStrings.xml") fail("shared strings relationship target is invalid");
    } else if (rel.type.endsWith("/theme")) {
      if (!/^xl\/theme\/theme[0-9]+\.xml$/.test(target)) fail("theme relationship target is invalid");
    } else fail("unsupported workbook relationship type");
    byId.set(rel.id, { ...rel, resolvedTarget: target });
  }
  const sheets = [];
  parseXml(xmlText(parts.get("xl/workbook.xml"), "xl/workbook.xml"), "xl/workbook.xml", {
    open(name, attrs) {
      if (name !== "sheet") return;
      if (sheets.length >= LIMITS.maxSheets) fail("workbook contains too many sheets");
      sheets.push({ name: String(attrs.name ?? ""), relationshipId: String(attrs["r:id"] ?? ""), state: String(attrs.state ?? "visible") });
    },
  });
  const names = new Set();
  for (const sheet of sheets) {
    if (!sheet.name || names.has(sheet.name)) fail("worksheet names must be non-empty and unique");
    names.add(sheet.name);
  }
  const visible = sheets.filter((sheet) => sheet.state === "visible");
  if (!visible.length) fail("workbook has no visible worksheets");
  const sharedStrings = parts.has("xl/sharedStrings.xml")
    ? parseSharedStrings(xmlText(parts.get("xl/sharedStrings.xml"), "xl/sharedStrings.xml")) : [];
  const styles = parts.has("xl/styles.xml")
    ? parseStyles(xmlText(parts.get("xl/styles.xml"), "xl/styles.xml")) : [];
  const extracted = [];
  for (const sheet of visible) {
    const relationship = byId.get(sheet.relationshipId);
    if (!relationship || !relationship.type.endsWith("/worksheet")) fail("worksheet relationship is missing or invalid");
    const path = relationship.resolvedTarget;
    if (!/^xl\/worksheets\/sheet[0-9]+\.xml$/.test(path)) fail("worksheet target is outside the supported path");
    const xml = parts.get(path);
    if (!xml) fail("worksheet XML part is missing: " + path);
    extracted.push({ name: sheet.name.slice(0, 100), rows: parseWorksheet(xmlText(xml, path), path, sharedStrings, styles) });
  }
  return {
    sheets: extracted,
    warnings: sheets.filter((sheet) => sheet.state !== "visible").map((sheet) => "Скрытый лист «" + sheet.name + "» не импортирован."),
  };
}

try {
  const result = extractWorkbook(workerData.bytes);
  parentPort?.postMessage({ ok: true, result });
} catch (error) {
  parentPort?.postMessage({ ok: false, error: error instanceof Error ? error.message.slice(0, 500) : "XLSX parsing failed." });
} finally {
  parentPort?.close();
}
