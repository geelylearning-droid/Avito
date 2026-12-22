import { deflateRawSync } from "node:zlib";

function crc32(data: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function makeStoredZip(entries: Array<{ name: string; content: string; compress?: boolean; dataDescriptor?: boolean; encrypted?: boolean }>): Uint8Array {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let localOffset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name, "utf8");
    const data = Buffer.from(entry.content, "utf8");
    const compressedData = entry.compress ? deflateRawSync(data) : data;
    const method = entry.compress ? 8 : 0;
    const crc = crc32(data);
    const flags = (entry.dataDescriptor ? 0x0008 : 0) | (entry.encrypted ? 0x0001 : 0);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(flags, 6); local.writeUInt16LE(method, 8);
    local.writeUInt32LE(entry.dataDescriptor ? 0 : crc, 14);
    local.writeUInt32LE(entry.dataDescriptor ? 0 : compressedData.length, 18); local.writeUInt32LE(entry.dataDescriptor ? 0 : data.length, 22); local.writeUInt16LE(name.length, 26);
    localParts.push(local, name, compressedData);
    if (entry.dataDescriptor) { const descriptor = Buffer.alloc(16); descriptor.writeUInt32LE(0x08074b50, 0); descriptor.writeUInt32LE(crc, 4); descriptor.writeUInt32LE(compressedData.length, 8); descriptor.writeUInt32LE(data.length, 12); localParts.push(descriptor); }
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(flags, 8); central.writeUInt16LE(method, 10);
    central.writeUInt32LE(crc, 16); central.writeUInt32LE(compressedData.length, 20); central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28); central.writeUInt32LE(localOffset, 42);
    centralParts.push(central, name);
    localOffset += local.length + name.length + compressedData.length + (entry.dataDescriptor ? 16 : 0);
  }
  const directory = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(entries.length, 8); eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(directory.length, 12); eocd.writeUInt32LE(localOffset, 16);
  return new Uint8Array(Buffer.concat([...localParts, directory, eocd]));
}

export function makeXlsxFixture(options: { externalRelationship?: boolean; macroContentType?: boolean; malformedWorksheet?: boolean; oversizedCell?: boolean; deeplyNestedWorksheet?: boolean; dataDescriptor?: boolean; extraEntries?: Array<{name:string;content:string;compress?:boolean;dataDescriptor?:boolean;encrypted?:boolean}> } = {}): Uint8Array {
  const rootRels = `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
  const workbookRels = `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/><Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>${options.externalRelationship ? '<Relationship Id="rId5" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/externalLink" Target="https://evil.example/book.xlsx" TargetMode="External"/>' : ""}</Relationships>`;
  const contentTypes = `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${options.macroContentType ? "application/vnd.ms-excel.sheet.macroEnabled.main+xml" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"}"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`;
  const workbook = `<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Квартиры" sheetId="1" r:id="rId1"/><sheet name="Архив" sheetId="2" r:id="rId2"/></sheets></workbook>`;
  const sharedStrings = `<?xml version="1.0"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="6" uniqueCount="6"><si><t>Корпус</t></si><si><t>Квартира</t></si><si><t>Площадь</t></si><si><r><t>Це</t></r><r><t>на</t></r></si><si><t>Корпус 1</t></si><si><t>101</t></si></sst>`;
  const styles = `<?xml version="1.0"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0 ₽"/></numFmts><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="164"/></cellXfs></styleSheet>`;
  let sheet1 = `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c><c r="D1" t="s"><v>3</v></c></row><row r="2"><c r="A2" t="s"><v>4</v></c><c r="B2" t="s"><v>5</v></c><c r="C2"><v>42.5</v></c><c r="D2" s="1"><f>SUM(10000000,500000)</f><v>10500000</v></c></row><row r="3"><c r="A3" t="s"><v>4</v></c><c r="B3"><v>102</v></c><c r="C3"><v>39.2</v></c><c r="D3"><f>10000000+500000</f></c></row></sheetData></worksheet>`;
  if (options.malformedWorksheet) sheet1 = `<worksheet><sheetData>`;
  if (options.deeplyNestedWorksheet) sheet1 = `<worksheet>${"<x>".repeat(70)}${"</x>".repeat(70)}</worksheet>`;
  if (options.oversizedCell) sheet1 = sheet1.replace(`r="D1"`, `r="AO1"`);
  const sheet2 = `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Другой лист</t></is></c></row></sheetData></worksheet>`;
  return makeStoredZip([
    { name: "[Content_Types].xml", content: contentTypes },
    { name: "_rels/.rels", content: rootRels },
    { name: "xl/workbook.xml", content: workbook },
    { name: "xl/_rels/workbook.xml.rels", content: workbookRels },
    { name: "xl/sharedStrings.xml", content: sharedStrings },
    { name: "xl/styles.xml", content: styles },
    { name: "xl/worksheets/sheet1.xml", content: sheet1, dataDescriptor: options.dataDescriptor },
    { name: "xl/worksheets/sheet2.xml", content: sheet2 },
    ...(options.extraEntries ?? []),
  ]);
}
