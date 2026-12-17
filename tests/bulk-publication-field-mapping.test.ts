import assert from "node:assert/strict";
import test from "node:test";
import {fingerprintBulkHeaders,mapBulkRows,validateBulkFieldMapping,type BulkFieldMappingDefinition} from "../src/application/bulk-publication/field-mapping.js";
function make(headers:string[]):BulkFieldMappingDefinition{return {
  templateId:"template-1",templateVersion:1,sourceNamespace:"agency-export",headerFingerprint:fingerprintBulkHeaders(headers),
  rules:[
    {targetField:"sourceId",sourceColumn:"external_id",transformation:{type:"trim"}},
    {targetField:"address",sourceColumn:"Адрес",transformation:{type:"normalize_whitespace"}},
    {targetField:"propertyType",sourceColumn:"Тип",transformation:{type:"trim"}},
    {targetField:"rooms",sourceColumn:"Комнат",transformation:{type:"integer"}},
    {targetField:"areaM2",sourceColumn:"Площадь",transformation:{type:"decimal",decimalSeparator:",",scale:2}},
    {targetField:"priceKopecks",sourceColumn:"Цена",transformation:{type:"money_kopecks",decimalSeparator:",",groupSeparator:" "}},
    {targetField:"status",sourceColumn:"Статус",transformation:{type:"enum_map",values:{"В продаже":"AVAILABLE","Продан":"SOLD"}}},
    {targetField:"available",sourceColumn:"Доступен",transformation:{type:"boolean_map",trueValues:["да","yes"],falseValues:["нет","no"]}},
    {targetField:"appearedAt",sourceColumn:"Дата",transformation:{type:"iso_datetime"}},
  ],requiredFields:["sourceId","address","propertyType","areaM2","priceKopecks","status"],
};}
test("maps typed values and preserves unverified field provenance",()=>{
 const h=["external_id","Адрес","Тип","Комнат","Площадь","Цена","Статус","Доступен","Дата"];
 const r=mapBulkRows([{rowNumber:2,values:{external_id:" flat-1 ",Адрес:"  Москва   , улица Ленина  1 ",Тип:"Квартира",Комнат:"2",Площадь:"54,25",Цена:"12 500 000,00",Статус:"В продаже",Доступен:"да",Дата:"2026-12-01T10:00:00+03:00"}}],h,make(h))[0]!;
 assert.equal(r.sourceId,"flat-1");assert.equal(r.fields.address,"Москва , улица Ленина 1");assert.equal(r.fields.areaM2,54.25);
 assert.equal(r.fields.priceKopecks,1_250_000_000);assert.equal(r.fields.status,"AVAILABLE");assert.equal(r.fields.available,true);
 assert.equal(r.fields.appearedAt,"2026-12-01T07:00:00.000Z");assert.equal(r.provenance.areaM2?.reviewStatus,"UNVERIFIED_SOURCE_VALUE");assert.equal(r.readiness,"NEEDS_REVIEW");
});
test("rejects stale header fingerprints, duplicate targets and missing source-ID rule",()=>{
 const h=["external_id","Адрес"],d=make(h);
 const issues=validateBulkFieldMapping({...d,headerFingerprint:"a".repeat(64),rules:[
  {targetField:"address",sourceColumn:"Адрес",transformation:{type:"trim"}},
  {targetField:"address",sourceColumn:"Адрес",transformation:{type:"trim"}},
 ]},h);
 assert.ok(issues.some(x=>x.code==="mapping_header_mismatch"));assert.ok(issues.some(x=>x.code==="mapping_duplicate_target"));assert.ok(issues.some(x=>x.code==="mapping_invalid_definition"));
});
test("blocks invalid numbers, unknown enums and dates without explicit timezone",()=>{
 const h=["external_id","Адрес","Тип","Комнат","Площадь","Цена","Статус","Доступен","Дата"];
 const r=mapBulkRows([{rowNumber:2,values:{external_id:"id",Адрес:"A",Тип:"Квартира",Комнат:"два",Площадь:"54,2.5",Цена:"12,50,00",Статус:"может быть",Доступен:"иногда",Дата:"2026-12-01T10:00:00"}}],h,make(h))[0]!;
 assert.equal(r.readiness,"BLOCKED");assert.equal(r.fields.rooms,undefined);assert.equal(r.fields.status,undefined);assert.ok(r.issues.length);
});
test("duplicate source IDs are blocked across the batch",()=>{
 const h=["external_id","Адрес","Тип","Комнат","Площадь","Цена","Статус","Доступен","Дата"];
 const d=make(h),rows=[
  {rowNumber:2,values:{external_id:"same",Адрес:"A",Тип:"Квартира",Комнат:"1",Площадь:"50,0",Цена:"5 000 000,00",Статус:"В продаже",Доступен:"да",Дата:"2026-12-01T10:00:00Z"}},
  {rowNumber:3,values:{external_id:"same",Адрес:"B",Тип:"Квартира",Комнат:"2",Площадь:"60,0",Цена:"6 000 000,00",Статус:"В продаже",Доступен:"да",Дата:"2026-12-01T10:00:00Z"}},
 ];
 assert.ok(mapBulkRows(rows,h,d).every(r=>r.readiness==="BLOCKED"));
});
test("hostile header labels remain plain data keys",()=>{
 const h=["external_id","<img src=x onerror=alert(1)>","__proto__"];
 const d:BulkFieldMappingDefinition={templateId:"safe",templateVersion:1,sourceNamespace:"test",headerFingerprint:fingerprintBulkHeaders(h),rules:[
  {targetField:"sourceId",sourceColumn:"external_id",transformation:{type:"trim"}},
  {targetField:"address",sourceColumn:"<img src=x onerror=alert(1)>",transformation:{type:"trim"}},
 ]};
 const values=Object.create(null) as Record<string,string>;values.external_id="safe-id";values["<img src=x onerror=alert(1)>"]="Safe address";values["__proto__"]="plain text";
 const r=mapBulkRows([{rowNumber:2,values}],h,d)[0]!;assert.equal(r.fields.address,"Safe address");assert.equal(r.readiness,"NEEDS_REVIEW");
});
test("rejects unknown transformation payloads",()=>{
 const h=["external_id"],d=make(h);
 const issues=validateBulkFieldMapping({...d,rules:[{targetField:"sourceId",sourceColumn:"external_id",transformation:{type:"eval",code:"process.env"} as never}]},h);
 assert.ok(issues.some(x=>x.code==="mapping_invalid_definition"));
});
