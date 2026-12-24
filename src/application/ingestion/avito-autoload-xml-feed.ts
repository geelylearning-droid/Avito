import {
  flattenAvitoAutoloadXmlFields,
  resolveAvitoAutoloadXmlFieldRule,
  validateAvitoAutoloadXmlRecord,
  type AvitoAutoloadValidationIssue,
} from "./avito-autoload-validation.js";
import type { AvitoAutoloadField } from "../../integrations/avito/autoload-category-schema.js";

export interface AvitoAutoloadXmlFeedRecord {
  id: string;
  category: string;
  values: Readonly<Record<string, unknown>>;
  images?: readonly string[];
}

export interface AvitoAutoloadXmlFeedIssue extends AvitoAutoloadValidationIssue {
  recordIndex?: number;
}

export interface AvitoAutoloadXmlFeedResult {
  valid: boolean;
  complete: boolean;
  recordsValidated: number;
  xml?: string;
  errors: AvitoAutoloadXmlFeedIssue[];
  warnings: AvitoAutoloadXmlFeedIssue[];
}

function isEmpty(value: unknown): boolean {
  return value===undefined||value===null||value===""||(Array.isArray(value)&&value.length===0);
}

function xmlSafe(value: string): boolean {
  // XML 1.0 (Fifth Edition) Char production. Iterate by code point so valid
  // supplementary-plane characters survive while lone surrogates are rejected.
  for (const character of value) {
    const codePoint = character.codePointAt(0)!;
    if (
      codePoint !== 0x09 &&
      codePoint !== 0x0a &&
      codePoint !== 0x0d &&
      !(codePoint >= 0x20 && codePoint <= 0xd7ff) &&
      !(codePoint >= 0xe000 && codePoint <= 0xfffd) &&
      !(codePoint >= 0x10000 && codePoint <= 0x10ffff)
    ) return false;
  }
  return true;
}

function escapeXml(value: string): string {
  return value.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
}

function cdata(value: string): string {
  return "<![CDATA["+value.replace(/]]>/g,"]]]]><![CDATA[>")+"]]>";
}

function validHttpUrl(value: string): boolean {
  try {
    const url=new URL(value);
    return (url.protocol==="http:"||url.protocol==="https:")&&!!url.hostname&&!url.username&&!url.password;
  } catch {
    return false;
  }
}

function issue(code:string,tag:string,message:string,recordIndex?:number):AvitoAutoloadXmlFeedIssue {
  return {code,tag,message,...(recordIndex!==undefined?{recordIndex}:{})};
}

function renderImages(images:readonly string[]):string {
  if(!images.length)return "";
  return "<Images>"+images.map(url=>"<Image url=\""+escapeXml(url)+"\"/>").join("")+"</Images>";
}

function renderField(field:AvitoAutoloadField,values:Readonly<Record<string,unknown>>):string|undefined {
  const value=values[field.tag];
  if(isEmpty(value))return undefined;
  if(!/^[A-Za-z_][A-Za-z0-9_.-]*$/.test(field.tag))return undefined;
  if(field.tag==="Images") {
    const images=Array.isArray(value)?value.filter((item):item is string=>typeof item==="string"):[];
    return renderImages(images);
  }
  if(typeof value==="object"&&value!==null&&!Array.isArray(value))return undefined;
  const state=resolveAvitoAutoloadXmlFieldRule(field,values);
  if(!state.rule||state.rule.hidden)return undefined;
  if(field.tag==="Description") {
    if(typeof value!=="string"||!xmlSafe(value))return undefined;
    return "<Description>"+cdata(value)+"</Description>";
  }
  if(state.rule.content.fieldType==="checkbox") {
    const selected=Array.isArray(value)?value:[value];
    if(selected.some(item=>(typeof item!=="string"&&typeof item!=="number")||!xmlSafe(String(item))))return undefined;
    return "<"+field.tag+">"+selected.map(item=>"<Option>"+escapeXml(String(item))+"</Option>").join("")+"</"+field.tag+">";
  }
  if(Array.isArray(value)||!xmlSafe(String(value)))return undefined;
  return "<"+field.tag+">"+escapeXml(String(value))+"</"+field.tag+">";
}

/**
 * Builds an Avito XML v3 preview only when every record is fully validated
 * against the exact category schema. It never uploads or publishes the feed.
 */
export function buildAvitoAutoloadXmlFeed(
  fields:readonly AvitoAutoloadField[],
  records:readonly AvitoAutoloadXmlFeedRecord[],
):AvitoAutoloadXmlFeedResult {
  const errors:AvitoAutoloadXmlFeedIssue[]=[];
  const warnings:AvitoAutoloadXmlFeedIssue[]=[];
  if(!records.length) {
    errors.push(issue("EMPTY_FEED","","At least one Avito listing is required"));
    return {valid:false,complete:false,recordsValidated:0,errors,warnings};
  }
  const xmlFields=flattenAvitoAutoloadXmlFields(fields);
  const schemaTags=new Set(xmlFields.map(field=>field.tag));
  for(const field of xmlFields) {
    if(!/^[A-Za-z_][A-Za-z0-9_.-]*$/.test(field.tag)) {
      errors.push(issue("XML_TAG_INVALID",field.tag,"Avito schema contains an invalid XML element name"));
    }
  }
  const seenIds=new Set<string>();
  const renderedAds:string[]=[];

  records.forEach((record,index)=>{
    const recordIndex=index+1;
    const id=typeof record.id==="string"?record.id.trim():"";
    const category=typeof record.category==="string"?record.category.trim():"";
    if(!id||id.length>100||!xmlSafe(id))errors.push(issue("FEED_ID_INVALID","Id","Each listing needs a stable Avito feed ID of 1–100 characters",recordIndex));
    else if(seenIds.has(id))errors.push(issue("FEED_ID_DUPLICATE","Id","Avito feed IDs must be unique within the file",recordIndex));
    else seenIds.add(id);
    if(!category||!xmlSafe(category))errors.push(issue("FEED_CATEGORY_INVALID","Category","The selected Avito category name is required",recordIndex));

    const rawImages=record.images??record.values.Images;
    const images:unknown[]=rawImages===undefined?[]:(Array.isArray(rawImages)?rawImages:[rawImages]);
    const imageUrls=images.filter((url):url is string=>typeof url==="string");
    images.forEach(url=>{
      if(typeof url!=="string"||!validHttpUrl(url)||!xmlSafe(url)) {
        errors.push(issue("IMAGE_URL_INVALID","Images","Images must contain direct HTTP(S) URLs without embedded credentials",recordIndex));
      }
    });
    const values:Record<string,unknown>={...record.values,Id:id,Category:category,Images:images};
    const validation=validateAvitoAutoloadXmlRecord(fields,values);
    errors.push(...validation.errors.map(item=>({...item,recordIndex})));
    warnings.push(...validation.warnings.map(item=>({...item,recordIndex})));
    // A value can pass the schema's type/range checks but still be impossible
    // to serialize as XML 1.0. Never silently omit such a field and emit a
    // seemingly complete feed (especially a required Description).
    for (const field of xmlFields) {
      const value = values[field.tag];
      const unsafe = (typeof value === "string" && !xmlSafe(value)) ||
        (Array.isArray(value) && value.some((item) => typeof item === "string" && !xmlSafe(item)));
      if (unsafe) errors.push(issue(
        "XML_VALUE_UNSAFE",
        field.tag,
        "Field contains characters that cannot be represented safely in XML 1.0",
        recordIndex,
      ));
    }


    const elements:string[]=[];
    const emitted=new Set<string>();
    const emitBuiltin=(tag:"Id"|"Category")=>{
      if(schemaTags.has(tag)||emitted.has(tag))return;
      const value=tag==="Id"?id:category;
      elements.push("<"+tag+">"+escapeXml(value)+"</"+tag+">");
      emitted.add(tag);
    };
    emitBuiltin("Id");
    emitBuiltin("Category");
    for(const field of xmlFields) {
      if(emitted.has(field.tag))continue;
      const element=renderField(field,values);
      if(element) {
        elements.push(element);
        emitted.add(field.tag);
      }
    }
    if(!schemaTags.has("Images")&&!emitted.has("Images")&&imageUrls.length) {
      elements.push(renderImages(imageUrls));
      emitted.add("Images");
    }
    renderedAds.push("  <Ad>\n"+elements.map(element=>"    "+element).join("\n")+"\n  </Ad>");
  });

  const valid=errors.length===0;
  const complete=valid&&warnings.length===0;
  const xml=complete
    ? "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<Ads formatVersion=\"3\" target=\"Avito.ru\">\n"+renderedAds.join("\n")+"\n</Ads>\n"
    : undefined;
  return {valid,complete,recordsValidated:records.length,...(xml?{xml}:{}),errors,warnings};
}