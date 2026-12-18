import { deflateRawSync } from "node:zlib";

// Synthetic OOXML fixture: no user or customer passport is stored in the repository.
export function createSyntheticPassportDocx(rows: string[][]): Buffer {
  const esc = (s: string) => s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&apos;");
  const body = rows.map(cells => "<w:tr>" + cells.map(cell => "<w:tc><w:p><w:r><w:t xml:space=\"preserve\">" + esc(cell) + "</w:t></w:r></w:p></w:tc>").join("") + "</w:tr>").join("");
  const files: Array<[string,string]> = [
    ["[Content_Types].xml",'<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'],
    ["_rels/.rels",'<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'],
    ["word/document.xml",'<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:tbl><w:tblPr/><w:tblGrid/><w:tr><w:tc><w:p><w:r><w:t>Поле</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Значение</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Статус</w:t></w:r></w:p></w:tc></w:tr>'+body+'</w:tbl><w:sectPr/></w:body></w:document>'],
  ];
  const crc32 = (data:Buffer) => { let crc=0xffffffff; for(const byte of data){crc^=byte;for(let bit=0;bit<8;bit++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);} return (crc^0xffffffff)>>>0; };
  const local:Buffer[]=[]; const central:Buffer[]=[]; let offset=0;
  for(const [name,value] of files){
    const nb=Buffer.from(name), raw=Buffer.from(value), zipped=deflateRawSync(raw), crc=crc32(raw);
    const h=Buffer.alloc(30);h.writeUInt32LE(0x04034b50,0);h.writeUInt16LE(20,4);h.writeUInt16LE(8,8);h.writeUInt32LE(crc,14);h.writeUInt32LE(zipped.length,18);h.writeUInt32LE(raw.length,22);h.writeUInt16LE(nb.length,26);
    local.push(h,nb,zipped);
    const d=Buffer.alloc(46);d.writeUInt32LE(0x02014b50,0);d.writeUInt16LE(20,4);d.writeUInt16LE(20,6);d.writeUInt16LE(8,10);d.writeUInt32LE(crc,16);d.writeUInt32LE(zipped.length,20);d.writeUInt32LE(raw.length,24);d.writeUInt16LE(nb.length,28);d.writeUInt32LE(offset,42);
    central.push(d,nb);offset+=h.length+nb.length+zipped.length;
  }
  const cd=Buffer.concat(central), end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(files.length,8);end.writeUInt16LE(files.length,10);end.writeUInt32LE(cd.length,12);end.writeUInt32LE(offset,16);
  return Buffer.concat([...local,cd,end]);
}
