import assert from "node:assert/strict";
import test from "node:test";
import { buildAvitoAutoloadXmlFeed } from "../src/application/ingestion/avito-autoload-xml-feed.js";
import type { AvitoAutoloadField, AvitoAutoloadFieldContent } from "../src/integrations/avito/autoload-category-schema.js";

function rule(input:Partial<AvitoAutoloadFieldContent>={}):AvitoAutoloadFieldContent {
  return {values:[],dependencies:[],dependenciesText:[],warnings:[],raw:{},...input};
}
function field(tag:string,content:AvitoAutoloadFieldContent[]):AvitoAutoloadField {
  return {tag,feedFormats:["xml"],content,children:[],raw:{}};
}

test("Avito XML feed builder emits v3 root, CDATA description, images and checkbox options",()=>{
  const fields=[
    field("OperationType",[rule({fieldType:"select",dataType:"string",required:true,values:[{value:"Продам"}]})]),
    field("Title",[rule({fieldType:"input",dataType:"string",required:true})]),
    field("Description",[rule({fieldType:"input",dataType:"string",required:true})]),
    field("Price",[rule({fieldType:"input",dataType:"integer",required:true,valuesRange:{min:1}})]),
    field("Features",[rule({fieldType:"checkbox",dataType:"string",values:[{value:"Балкон"},{value:"Лифт"}]})]),
  ];
  const result=buildAvitoAutoloadXmlFeed(fields,[{
    id:"listing-101",category:"Квартиры",
    values:{
      OperationType:"Продам",
      Title:"Квартира 2-комнатная",
      Description:"Текст с <p>HTML</p> и разделителем ]]> внутри",
      Price:"12500000",
      Features:["Балкон","Лифт"],
    },
    images:["https://cdn.example.test/photo-1.jpg","https://cdn.example.test/photo-2.jpg"],
  }]);
  assert.equal(result.valid,true);
  assert.equal(result.complete,true);
  assert.match(result.xml??"",/<Ads formatVersion="3" target="Avito\.ru">/);
  assert.match(result.xml??"",/<Id>listing-101<\/Id>/);
  assert.match(result.xml??"",/<Category>Квартиры<\/Category>/);
  assert.match(result.xml??"",/<Description><!\[CDATA\[Текст с <p>HTML<\/p> и разделителем ]]]]><!\[CDATA\[> внутри\]\]><\/Description>/);
  assert.match(result.xml??"",/<Features><Option>Балкон<\/Option><Option>Лифт<\/Option><\/Features>/);
  assert.match(result.xml??"",/<Images><Image url="https:\/\/cdn\.example\.test\/photo-1\.jpg"\/><Image url="https:\/\/cdn\.example\.test\/photo-2\.jpg"\/><\/Images>/);
});

test("Avito XML feed builder blocks duplicate IDs, invalid image URLs and unresolved catalogs",()=>{
  const fields=[
    field("Developer",[rule({fieldType:"select",dataType:"string",isCatalog:true,valuesLinkJson:"https://example.test/catalog"})]),
  ];
  const result=buildAvitoAutoloadXmlFeed(fields,[
    {id:"same-id",category:"Квартиры",values:{Developer:"Застройщик"},images:["javascript:alert(1)"]},
    {id:"same-id",category:"Квартиры",values:{Developer:"Застройщик"},images:[]},
  ]);
  assert.equal(result.valid,false);
  assert.equal(result.complete,false);
  assert.equal(result.xml,undefined);
  assert.ok(result.errors.some(issue=>issue.code==="FEED_ID_DUPLICATE"));
  assert.ok(result.errors.some(issue=>issue.code==="IMAGE_URL_INVALID"));
  assert.ok(result.warnings.some(issue=>issue.code==="FIELD_CATALOG_NOT_RESOLVED"));
});

test("Avito XML feed builder does not invent defaults and fails closed on unknown tags",()=>{
  const fields=[field("Price",[rule({fieldType:"input",dataType:"integer",required:true})])];
  const result=buildAvitoAutoloadXmlFeed(fields,[{
    id:"listing-202",category:"Квартиры",values:{Price:"10000000",InventedField:"invented"},
  }]);
  assert.equal(result.valid,true);
  assert.equal(result.complete,false);
  assert.equal(result.xml,undefined);
  assert.equal(result.warnings[0]?.code,"UNKNOWN_FIELD_IGNORED");
});


test("Avito XML feed rejects XML 1.0 control characters instead of silently omitting required fields",()=>{
  const fields=[
    field("Title",[rule({fieldType:"input",dataType:"string",required:true})]),
    field("Description",[rule({fieldType:"input",dataType:"string",required:true})]),
  ];
  const result=buildAvitoAutoloadXmlFeed(fields,[{
    id:"listing-unsafe",
    category:"Квартиры",
    values:{
      Title:"Квартира 48 м²",
      Description:"Текст объявления\u0001 с недопустимым управляющим символом",
    },
  }]);
  assert.equal(result.valid,false);
  assert.equal(result.complete,false);
  assert.equal(result.xml,undefined);
  assert.ok(result.errors.some(issue=>issue.code==="XML_VALUE_UNSAFE"&&issue.tag==="Description"));
});


test("Avito XML feed rejects XML 1.0-invalid Unicode code points and lone surrogates",()=> {
  const fields=[field("Title",[rule({fieldType:"input",dataType:"string",required:true})])];
  const invalidTitles = [
    "Invalid BMP character " + String.fromCharCode(0xfffe),
    "Invalid terminal character " + String.fromCharCode(0xffff),
    "Lone high surrogate " + String.fromCharCode(0xd800),
  ];
  for (const title of invalidTitles) {
    const result=buildAvitoAutoloadXmlFeed(fields,[{
      id:"listing-invalid-unicode",category:"Квартиры",values:{Title:title},
    }]);
    assert.equal(result.valid,false,JSON.stringify(result.errors));
    assert.equal(result.xml,undefined);
    assert.ok(result.errors.some(issue=>issue.code==="XML_VALUE_UNSAFE"&&issue.tag==="Title"));
  }
});

test("Avito XML feed preserves valid supplementary-plane Unicode characters",()=> {
  const fields=[field("Title",[rule({fieldType:"input",dataType:"string",required:true})])];
  const result=buildAvitoAutoloadXmlFeed(fields,[{
    id:"listing-valid-unicode",category:"Квартиры",values:{Title:"Квартира 🏡"},
  }]);
  assert.equal(result.valid,true,JSON.stringify(result.errors));
  assert.equal(result.complete,true,JSON.stringify(result.warnings));
  assert.match(result.xml??"",/Квартира 🏡/);
});
