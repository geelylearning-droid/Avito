import { createHash } from "node:crypto";
import type { PropertyStatus } from "../../domain/model.js";

export const BULK_CANONICAL_FIELDS = ["sourceId","sourceNamespaceCheck","address","complex","propertyType","rooms","areaM2","kitchenAreaM2","floor","floorsTotal","priceKopecks","status","available","appearedAt","city","district","verifiedPropertyId","verifiedPassportId","operatorReviewStatus","identityStatus","sourceRevision","reviewedSourceRevision","operatorReviewedAt","operatorReviewer","agencyRelationship"] as const;
export type BulkCanonicalField = typeof BULK_CANONICAL_FIELDS[number];
export type BulkFieldTransformation =
  | { type:"trim" } | { type:"normalize_whitespace" } | { type:"integer" }
  | { type:"decimal"; decimalSeparator:"."|","; groupSeparator?:string; scale?:0|1|2|3 }
  | { type:"money_kopecks"; decimalSeparator:"."|","; groupSeparator?:string }
  | { type:"enum_map"; values:Readonly<Record<string,string>> }
  | { type:"boolean_map"; trueValues:readonly string[]; falseValues:readonly string[] }
  | { type:"iso_datetime" };
export interface BulkFieldMappingRule { targetField:BulkCanonicalField; sourceColumn:string; transformation:BulkFieldTransformation }
export interface BulkFieldMappingDefinition {
  templateId:string; templateVersion:number; sourceNamespace:string; headerFingerprint:string;
  rules:readonly BulkFieldMappingRule[]; requiredFields?:readonly BulkCanonicalField[];
}
export interface BulkFieldMappingIssue {
  code:"mapping_header_mismatch"|"mapping_invalid_definition"|"mapping_source_column_missing"|"mapping_duplicate_target"|"mapping_required_value_missing"|"mapping_invalid_value"|"mapping_duplicate_source_id";
  message:string; sourceColumn?:string; targetField?:BulkCanonicalField;
}
export interface BulkMappedRow {
  rowNumber:number; sourceId?:string; fields:Partial<Record<BulkCanonicalField,string|number|boolean>>;
  provenance:Partial<Record<BulkCanonicalField,{sourceColumn:string;rawValue:string;transformation:string;templateId:string;templateVersion:number;reviewStatus:"UNVERIFIED_SOURCE_VALUE"}>>;
  issues:readonly BulkFieldMappingIssue[]; readiness:"NEEDS_REVIEW"|"BLOCKED";
}
const statuses:readonly PropertyStatus[]=["AVAILABLE","RESERVED","SOLD","UNAVAILABLE","UNKNOWN"];
const isField=(x:unknown):x is BulkCanonicalField=>typeof x==="string"&&(BULK_CANONICAL_FIELDS as readonly string[]).includes(x);
const norm=(x:string)=>x.trim().normalize("NFKC").toLocaleLowerCase("en-US");
export function fingerprintBulkHeaders(headers:readonly string[]):string {
  return createHash("sha256").update(JSON.stringify(headers.map(norm).sort((a,b)=>a.localeCompare(b,"en"))),"utf8").digest("hex");
}
function validTransform(x:unknown):x is BulkFieldTransformation {
  if(!x||typeof x!=="object"||!("type" in x))return false;
  const t=x as Record<string,unknown>;
  if(["trim","normalize_whitespace","integer","iso_datetime"].includes(String(t.type)))return true;
  if(t.type==="decimal"||t.type==="money_kopecks")return (t.decimalSeparator==="."||t.decimalSeparator===",")
    &&(t.groupSeparator===undefined||(typeof t.groupSeparator==="string"&&!!t.groupSeparator&&t.groupSeparator!==t.decimalSeparator))
    &&(t.type!=="decimal"||t.scale===undefined||[0,1,2,3].includes(t.scale as number));
  if(t.type==="enum_map")return !!t.values&&typeof t.values==="object"&&!Array.isArray(t.values)&&Object.values(t.values as object).every(v=>typeof v==="string");
  if(t.type==="boolean_map")return Array.isArray(t.trueValues)&&t.trueValues.length>0&&t.trueValues.every(v=>typeof v==="string")
    &&Array.isArray(t.falseValues)&&t.falseValues.length>0&&t.falseValues.every(v=>typeof v==="string");
  return false;
}
function scaled(raw:string,decimal:"."|",",group:string|undefined,scale:number):number|undefined {
  const s=raw.trim();if(!s||(group!==undefined&&(!group||group===decimal)))return;
  const i=s.indexOf(decimal);if(i!==s.lastIndexOf(decimal))return;
  const whole=i<0?s:s.slice(0,i),fraction=i<0?"":s.slice(i+1);
  if(!whole||(i>=0&&!fraction)||fraction.length>scale)return;
  const sign=whole.startsWith("-")?"-":"",unsigned=sign?whole.slice(1):whole;if(!unsigned)return;
  let digits=unsigned;
  if(group&&unsigned.includes(group)){const parts=unsigned.split(group);if(!/^[0-9]{1,3}$/.test(parts[0]??"")||parts.slice(1).some(p=>!/^[0-9]{3}$/.test(p)))return;digits=parts.join("");}
  else if(!/^\d+$/.test(unsigned))return;
  if(!/^\d+$/.test(digits)||(fraction&&!/^\d+$/.test(fraction)))return;
  const n=BigInt(digits)*(10n**BigInt(scale))+BigInt((fraction+"0".repeat(scale)).slice(0,scale)||"0");
  const out=Number(sign?-n:n);return Number.isSafeInteger(out)?out:undefined;
}
function transform(raw:string,t:BulkFieldTransformation):string|number|boolean|undefined {
  switch(t.type){
    case "trim":return raw.trim();
    case "normalize_whitespace":return raw.trim().replace(/\s+/gu," ");
    case "integer":{const s=raw.trim();if(!/^-?\d+$/.test(s))return;const n=Number(s);return Number.isSafeInteger(n)?n:undefined;}
    case "decimal":{const n=scaled(raw,t.decimalSeparator,t.groupSeparator,t.scale??2);return n===undefined?undefined:n/(10**(t.scale??2));}
    case "money_kopecks":return scaled(raw,t.decimalSeparator,t.groupSeparator,2);
    case "enum_map":{const key=norm(raw);return Object.entries(t.values).find(([k])=>norm(k)===key)?.[1];}
    case "boolean_map":{const key=norm(raw),yes=t.trueValues.some(v=>norm(v)===key),no=t.falseValues.some(v=>norm(v)===key);return yes===no?undefined:yes;}
    case "iso_datetime":{const s=raw.trim();if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(s))return;const n=Date.parse(s);return Number.isFinite(n)?new Date(n).toISOString():undefined;}
  }
}
function validValue(field:BulkCanonicalField,v:string|number|boolean):boolean {
  switch(field){
    case "sourceId":case "sourceNamespaceCheck":case "address":case "complex":case "propertyType":case "city":case "district":
    case "operatorReviewStatus":case "identityStatus":case "sourceRevision":case "reviewedSourceRevision":
    case "operatorReviewedAt":case "operatorReviewer":case "agencyRelationship":
      return typeof v==="string"&&!!v.trim();
    case "verifiedPropertyId":case "verifiedPassportId":
      return typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v.trim());
    case "rooms":return typeof v==="number"&&Number.isInteger(v)&&v>=0;
    case "areaM2":case "kitchenAreaM2":return typeof v==="number"&&Number.isFinite(v)&&v>0;
    case "floor":case "floorsTotal":return typeof v==="number"&&Number.isInteger(v)&&v>0;
    case "priceKopecks":return typeof v==="number"&&Number.isSafeInteger(v)&&v>0;
    case "status":return typeof v==="string"&&statuses.includes(v as PropertyStatus);
    case "available":return typeof v==="boolean";
    case "appearedAt":return typeof v==="string"&&Number.isFinite(Date.parse(v));
  }
}
export function validateBulkFieldMapping(d:BulkFieldMappingDefinition,headers:readonly string[]):readonly BulkFieldMappingIssue[] {
  const issues:BulkFieldMappingIssue[]=[];
  if(!d||typeof d!=="object"||typeof d.templateId!=="string"||!d.templateId.trim()||d.templateId.length>120
    ||!Number.isInteger(d.templateVersion)||d.templateVersion<1||typeof d.sourceNamespace!=="string"||!d.sourceNamespace.trim()
    ||d.sourceNamespace.length>160||!Array.isArray(d.rules)||!d.rules.length||!/^[0-9a-f]{64}$/.test(d.headerFingerprint)
    ||(d.requiredFields!==undefined&&!Array.isArray(d.requiredFields)))return [{code:"mapping_invalid_definition",message:"Mapping definition is incomplete or invalid."}];
  if(d.headerFingerprint!==fingerprintBulkHeaders(headers))issues.push({code:"mapping_header_mismatch",message:"Uploaded headers do not match this mapping template version."});
  const headerSet=new Set(headers.map(norm)),targets=new Set<string>();let sourceIds=0;
  for(const candidate of d.rules as readonly unknown[]){
    if(!candidate||typeof candidate!=="object"){issues.push({code:"mapping_invalid_definition",message:"Malformed mapping rule."});continue;}
    const r=candidate as Record<string,unknown>;
    if(!isField(r.targetField)||typeof r.sourceColumn!=="string"||!r.sourceColumn.trim()||r.sourceColumn.length>200||!validTransform(r.transformation)){
      issues.push({code:"mapping_invalid_definition",message:"Unsupported target field or transformation."});continue;
    }
    if(!headerSet.has(norm(r.sourceColumn)))issues.push({code:"mapping_source_column_missing",message:"Mapped source column is absent.",sourceColumn:r.sourceColumn,targetField:r.targetField});
    if(targets.has(r.targetField))issues.push({code:"mapping_duplicate_target",message:"A canonical field may be mapped only once.",targetField:r.targetField});
    targets.add(r.targetField);if(r.targetField==="sourceId")sourceIds++;
  }
  if(sourceIds!==1)issues.push({code:"mapping_invalid_definition",message:"Exactly one stable source ID mapping is required."});
  for(const f of d.requiredFields??[])if(!isField(f)||!targets.has(f))issues.push({code:"mapping_required_value_missing",message:"A required canonical field has no mapping.",targetField:isField(f)?f:undefined});
  return issues;
}
/** Maps source rows only. It never creates or updates Property/Listing records or approves facts. */
export function mapBulkRows(rows:readonly {rowNumber:number;values:Readonly<Record<string,string>>;issues?:readonly {code:string;message:string}[]}[],headers:readonly string[],d:BulkFieldMappingDefinition):readonly BulkMappedRow[] {
  const definitionIssues=validateBulkFieldMapping(d,headers),fatal=definitionIssues.length>0;
  const lookup=new Map(headers.map(h=>[norm(h),h]));
  const mapped=rows.map(row=>{
    const fields:BulkMappedRow["fields"]={},provenance:BulkMappedRow["provenance"]={},issues=[...definitionIssues];
    for(const sourceIssue of row.issues??[])issues.push({code:"mapping_invalid_value",message:sourceIssue.message});
    if(!fatal)for(const rule of d.rules){
      const header=lookup.get(norm(rule.sourceColumn));if(!header||!Object.hasOwn(row.values,header))continue;
      const raw=row.values[header]??"";
      if(!raw.trim()){if(d.requiredFields?.includes(rule.targetField)||rule.targetField==="sourceId")issues.push({code:"mapping_required_value_missing",message:"Required source value is empty.",sourceColumn:header,targetField:rule.targetField});continue;}
      const value=transform(raw,rule.transformation);
      if(value===undefined||!validValue(rule.targetField,value)){issues.push({code:"mapping_invalid_value",message:"Source value cannot be safely converted.",sourceColumn:header,targetField:rule.targetField});continue;}
      fields[rule.targetField]=value;
      provenance[rule.targetField]={sourceColumn:header,rawValue:raw,transformation:rule.transformation.type,templateId:d.templateId,templateVersion:d.templateVersion,reviewStatus:"UNVERIFIED_SOURCE_VALUE"};
    }
    const sourceId=typeof fields.sourceId==="string"?fields.sourceId.trim():undefined;
    return {rowNumber:row.rowNumber,...(sourceId?{sourceId}:{}),fields,provenance,issues,readiness:issues.length?"BLOCKED" as const:"NEEDS_REVIEW" as const};
  });
  const counts=new Map<string,number>();for(const row of mapped)if(row.sourceId)counts.set(row.sourceId,(counts.get(row.sourceId)??0)+1);
  return mapped.map(row=>!row.sourceId||(counts.get(row.sourceId)??0)<2?row:{...row,issues:[...row.issues,{code:"mapping_duplicate_source_id",message:"Stable source ID repeats in this batch.",targetField:"sourceId"}],readiness:"BLOCKED" as const});
}
