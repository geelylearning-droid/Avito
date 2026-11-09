import { inflateRawSync } from "node:zlib";

export type PropertyPassportDocumentFormat = "DOCX" | "TXT";

export interface ExtractedDocumentParagraph {
  index: number;
  text: string;
  source: { documentName: string; paragraph: number };
}

export interface PropertyPassportDocumentText {
  format: PropertyPassportDocumentFormat;
  documentName: string;
  text: string;
  paragraphs: ExtractedDocumentParagraph[];
  limitations: string[];
}

const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
const MAX_EXTRACTED_CHARS = 100_000;

function decodeXml(value: string): string {
  return value
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&#(\d+);/g, (_match, decimal: string) => String.fromCodePoint(Number(decimal)))
    .replace(/&#x([0-9a-f]+);/gi, (_match, hex: string) => String.fromCodePoint(parseInt(hex, 16)));
}

function readZipEntry(bytes: Buffer, entryName: string): Buffer {
  const eocdSignature = 0x06054b50;
  const localSignature = 0x04034b50;
  const centralSignature = 0x02014b50;
  const minEocd = Math.max(0, bytes.length - 65_557);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= minEocd; i--) {
    if (bytes.readUInt32LE(i) === eocdSignature) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("DOCX: ZIP directory not found");
  const count = bytes.readUInt16LE(eocd + 10);
  let offset = bytes.readUInt32LE(eocd + 16);
  for (let i = 0; i < count; i++) {
    if (offset + 46 > bytes.length || bytes.readUInt32LE(offset) !== centralSignature) {
      throw new Error("DOCX: invalid ZIP directory");
    }
    const method = bytes.readUInt16LE(offset + 10);
    const compressedSize = bytes.readUInt32LE(offset + 20);
    const nameLength = bytes.readUInt16LE(offset + 28);
    const extraLength = bytes.readUInt16LE(offset + 30);
    const commentLength = bytes.readUInt16LE(offset + 32);
    const localOffset = bytes.readUInt32LE(offset + 42);
    const name = bytes.toString("utf8", offset + 46, offset + 46 + nameLength);
    if (name === entryName) {
      if (localOffset + 30 > bytes.length || bytes.readUInt32LE(localOffset) !== localSignature) {
        throw new Error("DOCX: invalid local ZIP entry");
      }
      const localNameLength = bytes.readUInt16LE(localOffset + 26);
      const localExtraLength = bytes.readUInt16LE(localOffset + 28);
      const dataStart = localOffset + 30 + localNameLength + localExtraLength;
      const dataEnd = dataStart + compressedSize;
      if (dataEnd > bytes.length) throw new Error("DOCX: truncated document XML");
      const compressed = bytes.subarray(dataStart, dataEnd);
      if (method === 0) return Buffer.from(compressed);
      if (method === 8) return inflateRawSync(compressed, { maxOutputLength: MAX_EXTRACTED_CHARS * 8 });
      throw new Error("DOCX: unsupported ZIP compression method");
    }
    offset += 46 + nameLength + extraLength + commentLength;
  }
  throw new Error("DOCX: word/document.xml not found");
}

function parseDocx(bytes: Buffer, documentName: string): ExtractedDocumentParagraph[] {
  const xml = readZipEntry(bytes, "word/document.xml").toString("utf8");
  const body = /<w:body\b[^>]*>([\s\S]*?)<\/w:body>/.exec(xml)?.[1];
  if (!body) throw new Error("DOCX: document body not found");
  const paragraphs: ExtractedDocumentParagraph[] = [];
  const paragraphPattern = /<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g;
  let match: RegExpExecArray | null;
  while ((match = paragraphPattern.exec(body)) !== null) {
    const pieces: string[] = [];
    const tokenPattern = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>|<w:tab\b[^>]*\/>|<w:br\b[^>]*\/>/g;
    let token: RegExpExecArray | null;
    while ((token = tokenPattern.exec(match[1]!)) !== null) {
      if (token[1] !== undefined) pieces.push(decodeXml(token[1]));
      else pieces.push(token[0].startsWith("<w:tab") ? "\t" : "\n");
    }
    const text = pieces.join("").trim();
    if (text) paragraphs.push({ index: paragraphs.length + 1, text, source: { documentName, paragraph: paragraphs.length + 1 } });
  }
  return paragraphs;
}

/**
 * Extracts text from a property-information document. DOCX is parsed from its
 * OOXML document body without executing macros or external relationships.
 * Scanned PDFs/OCR are intentionally not guessed or silently accepted.
 */
export function extractPropertyPassportDocument(
  fileName: string,
  input: Uint8Array,
): PropertyPassportDocumentText {
  const name = fileName.trim();
  if (!name || name.length > 180 || /[\\/]/.test(name)) throw new Error("Некорректное имя документа");
  const bytes = Buffer.from(input);
  if (bytes.length === 0) throw new Error("Документ пуст");
  if (bytes.length > MAX_DOCUMENT_BYTES) throw new Error("Документ превышает лимит 10 МБ");
  const extension = name.toLocaleLowerCase("en-US").split(".").pop();
  let format: PropertyPassportDocumentFormat;
  let paragraphs: ExtractedDocumentParagraph[];
  if (extension === "docx") {
    format = "DOCX";
    paragraphs = parseDocx(bytes, name);
  } else if (extension === "txt") {
    format = "TXT";
    paragraphs = bytes.toString("utf8").replace(/^\uFEFF/, "").split(/\r?\n/).map((text, index) => ({
      index: index + 1, text: text.trim(), source: { documentName: name, paragraph: index + 1 },
    })).filter(item => item.text.length > 0);
  } else if (extension === "pdf") {
    throw new Error("PDF пока не поддерживается: нужен полноценный PDF text extractor; сканированные документы потребуют OCR");
  } else {
    throw new Error("Поддерживаются DOCX и TXT. PDF будет подключён отдельным проверенным адаптером");
  }
  const text = paragraphs.map(item => item.text).join("\n");
  if (text.length > MAX_EXTRACTED_CHARS) throw new Error("Извлечённый текст превышает 100 000 символов");
  if (!text.trim()) throw new Error("В документе не найден текст");
  return {
    format, documentName: name, text, paragraphs,
    limitations: [
      "Извлекается только текстовый слой документа; изображения и сканы не распознаются.",
      "Для DOCX источник привязан к номеру абзаца, а не к визуальной странице.",
      "Извлечённые характеристики остаются неподтверждёнными до проверки сотрудником.",
    ],
  };
}
