import { inflateRawSync } from "node:zlib";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

export type PropertyPassportDocumentFormat = "DOCX" | "PDF" | "TXT";

export interface ExtractedDocumentParagraph {
  index: number;
  text: string;
  source: {
    documentName: string;
    paragraph: number;
    page?: number;
    extractionMethod?: "DOCX_TEXT" | "PDF_TEXT" | "TXT";
    confidence?: number;
  };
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
const MAX_PDF_PAGES = 200;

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

function extractWordFragmentText(fragment: string): string {
  const pieces: string[] = [];
  const tokenPattern = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>|<w:tab\b[^>]*\/>|<w:br\b[^>]*\/>/g;
  let token: RegExpExecArray | null;
  while ((token = tokenPattern.exec(fragment)) !== null) {
    if (token[1] !== undefined) pieces.push(decodeXml(token[1]));
    else pieces.push(token[0].startsWith("<w:tab") ? " " : " ");
  }
  return pieces.join("").replace(/\s+/g, " ").trim();
}

function parseDocx(bytes: Buffer, documentName: string): ExtractedDocumentParagraph[] {
  const xml = readZipEntry(bytes, "word/document.xml").toString("utf8");
  const body = /<w:body\b[^>]*>([\s\S]*?)<\/w:body>/.exec(xml)?.[1];
  if (!body) throw new Error("DOCX: document body not found");
  const paragraphs: ExtractedDocumentParagraph[] = [];
  const append = (text: string) => {
    if (!text) return;
    paragraphs.push({
      index: paragraphs.length + 1,
      text,
      source: { documentName, paragraph: paragraphs.length + 1, extractionMethod: "DOCX_TEXT" },
    });
  };
  const elementPattern = /<w:p\b[^>]*>[\s\S]*?<\/w:p>|<w:tbl\b[^>]*>[\s\S]*?<\/w:tbl>/g;
  let element: RegExpExecArray | null;
  while ((element = elementPattern.exec(body)) !== null) {
    const fragment = element[0];
    if (fragment.startsWith("<w:p")) {
      append(extractWordFragmentText(fragment));
      continue;
    }
    const rowPattern = /<w:tr\b[^>]*>([\s\S]*?)<\/w:tr>/g;
    let row: RegExpExecArray | null;
    while ((row = rowPattern.exec(fragment)) !== null) {
      const cells: string[] = [];
      const cellPattern = /<w:tc\b[^>]*>([\s\S]*?)<\/w:tc>/g;
      let cell: RegExpExecArray | null;
      while ((cell = cellPattern.exec(row[1]!)) !== null) {
        cells.push(extractWordFragmentText(cell[1]!));
      }
      if (cells.length === 1) {
        append(cells[0]!);
      } else {
        for (let index = 0; index + 1 < cells.length; index += 2) {
          const label = cells[index]!.replace(/[:：]$/, "").trim();
          const value = cells[index + 1]!.trim();
          if (label && value) append(label + ": " + value);
        }
      }
    }
  }
  return paragraphs;
}

function parsePdfLineItems(items: Array<{ str: string; transform: number[]; width: number; hasEOL: boolean }>): string[] {
  const lines: string[] = [];
  let line = "";
  let previousY: number | undefined;
  let previousEndX: number | undefined;
  let previousFontSize = 10;
  const flush = () => {
    const value = line.replace(/\s+/g, " ").trim();
    if (value) lines.push(value);
    line = "";
    previousEndX = undefined;
  };
  for (const item of items) {
    const value = item.str;
    if (!value) continue;
    const x = item.transform[4] ?? 0;
    const y = item.transform[5] ?? 0;
    const fontSize = Math.max(1, Math.hypot(item.transform[0] ?? 0, item.transform[1] ?? 0));
    if (previousY !== undefined && Math.abs(y - previousY) > Math.max(fontSize, previousFontSize) * 0.45) flush();
    else if (line && previousEndX !== undefined && x - previousEndX > fontSize * 0.18) line += " ";
    line += value;
    previousY = y;
    previousEndX = x + item.width;
    previousFontSize = fontSize;
    if (item.hasEOL) flush();
  }
  flush();
  return lines;
}

async function parsePdf(bytes: Buffer, documentName: string): Promise<ExtractedDocumentParagraph[]> {
  if (!bytes.subarray(0, 1024).includes(Buffer.from("%PDF-"))) {
    throw new Error("Файл с расширением PDF не имеет корректной сигнатуры PDF");
  }
  const loadingTask = getDocument({
    data: new Uint8Array(bytes),
    useSystemFonts: true,
    stopAtErrors: true,
  });
  try {
    const pdf = await loadingTask.promise;
    if (pdf.numPages > MAX_PDF_PAGES) throw new Error(`PDF содержит больше ${MAX_PDF_PAGES} страниц`);
    const paragraphs: ExtractedDocumentParagraph[] = [];
    const pagesWithoutText: number[] = [];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      try {
        const content = await page.getTextContent({ includeMarkedContent: false });
        const items = content.items.filter(item => "str" in item) as Array<{ str: string; transform: number[]; width: number; hasEOL: boolean }>;
        const lines = parsePdfLineItems(items);
        if (lines.length === 0) pagesWithoutText.push(pageNumber);
        for (const text of lines) {
          paragraphs.push({
            index: paragraphs.length + 1,
            text,
            source: { documentName, paragraph: paragraphs.length + 1, page: pageNumber, extractionMethod: "PDF_TEXT" },
          });
        }
      } finally {
        page.cleanup();
      }
    }
    if (pagesWithoutText.length > 0) {
      throw new Error(`На страницах PDF ${pagesWithoutText.join(", ")} нет выделяемого текстового слоя. Сохраните паспорт объекта как DOCX с обычным текстом.`);
    }
    if (paragraphs.length === 0) {
      throw new Error("В PDF нет текстового слоя. Для паспорта объекта используйте DOCX.");
    }
    return paragraphs;
  } catch (error) {
    if (error instanceof Error && (error.message.includes("OCR") || error.message.includes("страниц") || error.message.includes("сигнатур") || error.message.includes("текстового слоя"))) throw error;
    throw new Error(`Не удалось прочитать PDF: ${error instanceof Error ? error.message : "неизвестная ошибка"}`);
  } finally {
    await loadingTask.destroy();
  }
}

export async function extractPropertyPassportDocument(
  fileName: string,
  input: Uint8Array,
): Promise<PropertyPassportDocumentText> {
  const name = fileName.trim();
  if (!name || name.length > 180 || /[\\/]/.test(name)) throw new Error("Некорректное имя документа");
  const bytes = Buffer.from(input);
  if (bytes.length === 0) throw new Error("Документ пуст");
  if (bytes.length > MAX_DOCUMENT_BYTES) throw new Error("Документ превышает лимит 10 МБ");
  const extension = name.toLocaleLowerCase("en-US").split(".").pop();
  let format: PropertyPassportDocumentFormat;
  let paragraphs: ExtractedDocumentParagraph[];
  let limitations: string[] = [];
  if (extension === "docx") {
    format = "DOCX";
    paragraphs = parseDocx(bytes, name);
  } else if (extension === "pdf") {
    format = "PDF";
    paragraphs = await parsePdf(bytes, name);
    limitations.push("PDF принимается только с выделяемым текстом. Сканированные страницы не распознаются; для стабильной загрузки используйте DOCX.");
  } else if (extension === "txt") {
    format = "TXT";
    paragraphs = bytes.toString("utf8").replace(/^\uFEFF/, "").split(/\r?\n/).map((text, index) => ({
      index: index + 1, text: text.trim(), source: { documentName: name, paragraph: index + 1, extractionMethod: "TXT" as const },
    })).filter(item => item.text.length > 0);
  } else {
    throw new Error("Поддерживаются DOCX, PDF с выделяемым текстом и TXT. Сканированные PDF нужно пересохранить в DOCX.");
  }
  const text = paragraphs.map(item => item.text).join("\n");
  if (text.length > MAX_EXTRACTED_CHARS) throw new Error("Извлечённый текст превышает 100 000 символов");
  if (!text.trim()) throw new Error("В документе не найден текст");
  return {
    format, documentName: name, text, paragraphs,
    limitations: [
      ...limitations,
      "Извлечённые характеристики остаются неподтверждёнными до проверки сотрудником.",
      "Для DOCX источник привязан к номеру абзаца; для PDF — к странице и строке извлечённого текста.",
    ],
  };
}
