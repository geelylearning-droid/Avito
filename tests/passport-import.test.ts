import test from "node:test";
import assert from "node:assert/strict";
import { extractPassportSuggestions, extractPassportText, normalizePassportText } from "../src/application/content/passport-import.js";
import { deflateRawSync } from "node:zlib";

// Build a minimal valid OOXML package so the test exercises Mammoth against
// actual DOCX bytes without checking a private property passport into Git.
function createDocx(tableRows: string[][]): Buffer {
  const escapeXml = (value: string): string => value
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&apos;");
  const rows = tableRows.map(cells =>
    "<w:tr>" + cells.map(cell =>
      "<w:tc><w:p><w:r><w:t xml:space=\"preserve\">" + escapeXml(cell) + "</w:t></w:r></w:p></w:tc>"
    ).join("") + "</w:tr>"
  ).join("");
  const files: Array<[string, string]> = [
    ["[Content_Types].xml", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'],
    ["_rels/.rels", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'],
    ["word/document.xml", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:tbl><w:tblPr/><w:tblGrid/><w:tr><w:tc><w:p><w:r><w:t>Поле</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Значение</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Статус</w:t></w:r></w:p></w:tc></w:tr>' + rows + '</w:tbl><w:sectPr/></w:body></w:document>'],
  ];
  const crc32 = (data: Buffer): number => {
    let crc = 0xffffffff;
    for (const byte of data) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
    return (crc ^ 0xffffffff) >>> 0;
  };
  const local: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [name, content] of files) {
    const nameBytes = Buffer.from(name);
    const raw = Buffer.from(content);
    const compressed = deflateRawSync(raw);
    const crc = crc32(raw);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(0, 6);
    header.writeUInt16LE(8, 8);
    header.writeUInt32LE(crc, 14);
    header.writeUInt32LE(compressed.length, 18);
    header.writeUInt32LE(raw.length, 22);
    header.writeUInt16LE(nameBytes.length, 26);
    local.push(header, nameBytes, compressed);
    const directory = Buffer.alloc(46);
    directory.writeUInt32LE(0x02014b50, 0);
    directory.writeUInt16LE(20, 4);
    directory.writeUInt16LE(20, 6);
    directory.writeUInt16LE(0, 8);
    directory.writeUInt16LE(8, 10);
    directory.writeUInt32LE(crc, 16);
    directory.writeUInt32LE(compressed.length, 20);
    directory.writeUInt32LE(raw.length, 24);
    directory.writeUInt16LE(nameBytes.length, 28);
    directory.writeUInt32LE(offset, 42);
    central.push(directory, nameBytes);
    offset += header.length + nameBytes.length + compressed.length;
  }
  const centralBytes = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralBytes.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, centralBytes, end]);
}


test("passport text normalization rejects empty or scanned-document text", () => {
  assert.throws(() => normalizePassportText(" \n\t "), /не найден текст/);
  assert.equal(normalizePassportText(" Город: Казань\r\n\r\nПлощадь: 54,2 "), "Город: Казань\n\nПлощадь: 54,2");
});

test("passport text normalization preserves DOCX table cell delimiters", () => {
  assert.equal(normalizePassportText("Адрес\tг. Воронеж, ул. Кольцовская, д. 15\tПодтверждено"), "Адрес\tг. Воронеж, ул. Кольцовская, д. 15\tПодтверждено");
});

test("passport field extraction maps only explicitly labelled inline values", () => {
  const fields = extractPassportSuggestions([
    "Город: Казань",
    "Район: Советский",
    "ЖК: Солнечный город",
    "Адрес: улица Лесная, 4",
    "Комнатность: 2",
    "Общая площадь: 54,2",
    "Площадь кухни: 11",
    "Цена: 8 500 000 руб.",
    "Этаж: 7 из 17",
    "Особенности: гардеробная, лоджия",
  ].join("\n"));
  assert.equal(fields.city, "Казань");
  assert.equal(fields.district, "Советский");
  assert.equal(fields.complex, "Солнечный город");
  assert.equal(fields.address, "улица Лесная, 4");
  assert.equal(fields.rooms, "2");
  assert.equal(fields.area, "54.2");
  assert.equal(fields.kitchenArea, "11");
  assert.equal(fields.floor, "7");
  assert.equal(fields.price, "8500000");
  assert.equal(fields.features, "гардеробная, лоджия");
});

test("table-shaped K-15 passport excerpt extracts building identity but not apartment inventory as apartment facts", () => {
  const fields = extractPassportSuggestions([
    "Поле\tЗначение\tСтатус",
    "Название проекта\tКлубный дом «К-15» / ЖК «К15»\tПодтверждено сайтом застройщика",
    "Адрес\tг. Воронеж, ул. Кольцовская, д. 15\tПодтверждено",
    "Район\tЦентральный\tУказан застройщиком",
    "Характеристика\tЗначение\tСтатус / комментарий",
    "Количество квартир\t74\tПодтверждено сайтом застройщика",
    "Этажность\tВ источниках встречаются 7–9, 8–10 и 10 этажей\tРАСХОЖДЕНИЕ — сверить",
    "Подземный паркинг\t76 мест по сайту; 70 мест в каталогах\tРАСХОЖДЕНИЕ",
    "Тип по источнику\tПлощади из опубликованных планировок\tПримечание",
    "1-комнатные\t46,33; 47,15; 62,42; 78,94 м²\tПлощади отдельных планировок",
    "Поле\tЗначение",
    "Количество комнат\tНЕ УКАЗАНО",
    "Общая площадь\tНЕ УКАЗАНА",
    "Площадь кухни / кухни-гостиной\tНЕ УКАЗАНА",
    "Этаж\tНЕ УКАЗАН",
    "Цена\tНЕ УКАЗАНА",
  ].join("\n"));
  assert.equal(fields.complex, "Клубный дом «К-15» / ЖК «К15»");
  assert.equal(fields.address, "г. Воронеж, ул. Кольцовская, д. 15");
  assert.equal(fields.city, "Воронеж");
  assert.equal(fields.district, "Центральный");
  assert.equal(fields.floorsTotal, undefined);
  assert.equal(fields.rooms, undefined);
  assert.equal(fields.area, undefined);
  assert.equal(fields.kitchenArea, undefined);
  assert.equal(fields.floor, undefined);
  assert.equal(fields.price, undefined);
});


test("real DOCX bytes are extracted through Mammoth and table fields are parsed", async () => {
  const docx = createDocx([
    ["Название проекта", "Клубный дом «К-15» / ЖК «К15»", "Подтверждено"],
    ["Адрес", "г. Воронеж, ул. Кольцовская, д. 15", "Подтверждено"],
    ["Район", "Центральный", "Подтверждено"],
    ["Этажность", "7–9 / 8–10 / 10 этажей", "Расхождение"],
    ["Подземный паркинг", "70 или 76 мест", "Расхождение"],
    ["1-комнатные", "46,33; 47,15; 62,42 м²", "Планировки дома"],
    ["Количество комнат", "НЕ УКАЗАНО", ""],
    ["Общая площадь", "НЕ УКАЗАНА", ""],
    ["Площадь кухни / кухни-гостиной", "НЕ УКАЗАНА", ""],
    ["Этаж", "НЕ УКАЗАН", ""],
    ["Цена", "НЕ УКАЗАНА", ""],
  ]);
  const extracted = await extractPassportText(
    "anonymous-k15-fixture.docx",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    docx,
  );
  assert.match(extracted, /Название проекта\\s+Клубный дом/);
  const fields = extractPassportSuggestions(extracted);
  assert.equal(fields.complex, "Клубный дом «К-15» / ЖК «К15»");
  assert.equal(fields.address, "г. Воронеж, ул. Кольцовская, д. 15");
  assert.equal(fields.city, "Воронеж");
  assert.equal(fields.district, "Центральный");
  assert.equal(fields.floorsTotal, undefined);
  assert.equal(fields.rooms, undefined);
  assert.equal(fields.area, undefined);
  assert.equal(fields.kitchenArea, undefined);
  assert.equal(fields.floor, undefined);
  assert.equal(fields.price, undefined);
});

test("passport parser rejects unsupported formats and malformed signatures", async () => {
  await assert.rejects(extractPassportText("passport.doc", "application/msword", Buffer.from("DOC")), /только текстовые файлы DOCX и PDF/);
  await assert.rejects(extractPassportText("passport.pdf", "application/pdf", Buffer.from("not a pdf")), /сигнатура|корректным PDF/);
  await assert.rejects(extractPassportText("passport.docx", "application/octet-stream", Buffer.from("not a zip")), /корректным DOCX/);
});

test("passport review requires every extracted suggestion to be explicitly confirmed", async () => {
  const { validateReviewedPassportFields, reviewedPassportFieldsMatch } = await import("../src/application/content/passport-import.js");
  const suggestions = { city: "Казань", area: "54.2", price: "8500000" };
  assert.deepEqual(validateReviewedPassportFields(suggestions, { city: "Казань", area: "54.2", price: "9000000" }), { city: "Казань", area: "54.2", price: "9000000" });
  assert.throws(() => validateReviewedPassportFields(suggestions, { city: "Казань", area: "54.2" }), /Не подтверждено поле паспорта: price/);
  const reviewed = { city: "Казань", area: "54.2", price: "9000000" };
  assert.equal(reviewedPassportFieldsMatch(reviewed, { ...reviewed }), true);
  assert.equal(reviewedPassportFieldsMatch(reviewed, { ...reviewed, price: "8500000" }), false);
});
