import { validateLotAvailability, validateLotPriceFreshness, type NewBuildFact, type NewBuildIntakeProfile } from "../content/newbuild-intake.js";
import type { AvitoAutoloadField } from "../../integrations/avito/autoload-category-schema.js";
import { flattenAvitoAutoloadXmlFields } from "./avito-autoload-validation.js";
import type { AvitoAutoloadXmlFeedRecord, AvitoAutoloadXmlFeedIssue } from "./avito-autoload-xml-feed.js";

export interface MapNewBuildLotToAvitoInput {
  profile: NewBuildIntakeProfile;
  lotId: string;
  category: string;
  title: string;
  description: string;
  images?: readonly string[];
  fields: readonly AvitoAutoloadField[];
  configuredValues?: Readonly<Record<string,unknown>>;
  asOf?: string;
}

export interface MapNewBuildLotToAvitoResult {
  valid: boolean;
  complete: boolean;
  record?: AvitoAutoloadXmlFeedRecord;
  factKeysUsed: string[];
  errors: AvitoAutoloadXmlFeedIssue[];
  warnings: AvitoAutoloadXmlFeedIssue[];
}

const FACT_TAGS:Readonly<Record<string,string>>={
  "lot.property_type":"PropertyType",
  "lot.rooms":"Rooms",
  "lot.total_area":"Square",
  "lot.kitchen_area":"KitchenSpace",
  "lot.floor":"Floor",
  "lot.floors_total":"Floors",
  "lot.price":"Price",
};

function issue(code:string,tag:string,message:string):AvitoAutoloadXmlFeedIssue {
  return {code,tag,message};
}

function isValidApplicability(fact:NewBuildFact,lotId:string,scope:"BUILDING"|"COMPLEX"):boolean {
  const relation=fact.appliesTo;
  return fact.scope===scope&&relation?.targetScope==="LOT"&&relation.targetSubjectId===lotId&&
    !!relation.relationId.trim()&&!!relation.rationale.trim()&&!!relation.evidenceReference.trim()&&
    !!relation.reviewedBy.trim()&&Number.isFinite(Date.parse(relation.reviewedAt));
}

function isUsableValue(value:unknown):value is string|number {
  return (typeof value==="string"&&!!value.trim())||(typeof value==="number"&&Number.isFinite(value));
}

/** Maps only verified lot facts or facts with explicit, reviewed applicability to this exact lot. */
export function mapNewBuildLotToAvitoAutoloadRecord(input:MapNewBuildLotToAvitoInput):MapNewBuildLotToAvitoResult {
  const errors:AvitoAutoloadXmlFeedIssue[]=[];
  const warnings:AvitoAutoloadXmlFeedIssue[]=[];
  const lot=input.profile.lots.find(item=>item.id===input.lotId);
  if(input.profile.marketType!=="NEW_BUILD"||!lot||!input.lotId.trim()) {
    errors.push(issue("NEWBUILD_LOT_NOT_FOUND","Id","The requested lot does not exist in this new-build intake profile"));
  }
  if(input.profile.listingScope!=="LOT"&&input.profile.listingScope!=="MULTI_LOT_SERIES") {
    errors.push(issue("NEWBUILD_LISTING_SCOPE_UNSUPPORTED","Category","Only an explicit apartment lot can be mapped to an Avito listing"));
  }
  if(!input.category.trim())errors.push(issue("FEED_CATEGORY_INVALID","Category","The exact selected Avito category is required"));
  if(!input.title.trim())errors.push(issue("LISTING_TITLE_MISSING","Title","A generated listing title is required"));
  if(!input.description.trim())errors.push(issue("LISTING_DESCRIPTION_MISSING","Description","A generated listing description is required"));
  const availabilityIssues=validateLotAvailability(input.profile,input.asOf).filter(item=>item.lotId===input.lotId);
  for(const item of availabilityIssues)errors.push(issue(item.code,item.lotId??"Availability",item.message));
  const priceIssues=validateLotPriceFreshness(input.profile,input.asOf).filter(item=>item.lotId===input.lotId);
  for(const item of priceIssues)errors.push(issue(item.code,"Price",item.message));
  if(!lot)return {valid:false,complete:false,factKeysUsed:[],errors,warnings};

  const schemaTags=new Set(flattenAvitoAutoloadXmlFields(input.fields).map(field=>field.tag));
  const values:Record<string,unknown>={};
  const origins=new Map<string,{value:unknown;source:string}>();
  const factKeysUsed:string[]=[];
  const addValue=(tag:string,value:unknown,source:string):boolean=>{
    if(!schemaTags.has(tag)) {
      warnings.push(issue("FIELD_MAPPING_NOT_IN_CATEGORY",tag,"Mapped value has no matching XML field in the selected Avito category"));
      return false;
    }
    const prior=origins.get(tag);
    if(prior&&JSON.stringify(prior.value)!==JSON.stringify(value)) {
      errors.push(issue("FIELD_MAPPING_CONFLICT",tag,"Conflicting sources map different values to the same Avito field"));
      return false;
    }
    origins.set(tag,{value,source});
    values[tag]=value;
    return true;
  };

  addValue("Title",input.title,"generated_copy");
  addValue("Description",input.description,"generated_copy");
  if(schemaTags.has("City")&&input.profile.city.trim())addValue("City",input.profile.city,"passport_complex");
  if(schemaTags.has("NewDevelopmentName")&&input.profile.complexName.trim())addValue("NewDevelopmentName",input.profile.complexName,"passport_complex");
  for(const [tag,value] of Object.entries(input.configuredValues??{})) {
    if(["Id","Category","Images"].includes(tag)) {
      errors.push(issue("FIELD_MAPPING_RESERVED",tag,"Feed identity, category and images are supplied by listing context, not field configuration"));
    } else {
      addValue(tag,value,"owner_config");
    }
  }

  const facts:Array<{fact:NewBuildFact;sourceScope:"LOT"|"BUILDING"|"COMPLEX"}>=[];
  for(const fact of lot.facts) {
    if(fact.scope!=="LOT")continue;
    if(fact.subjectId!==undefined&&fact.subjectId!==lot.id) {
      warnings.push(issue("LOT_FACT_SUBJECT_MISMATCH",fact.key,"A lot fact whose subject ID does not match the selected lot was excluded"));
      continue;
    }
    if(fact.appliesTo===undefined)facts.push({fact,sourceScope:"LOT"});
    else warnings.push(issue("LOT_FACT_APPLICABILITY_INVALID",fact.key,"A lot fact with an applicability link is not treated as a direct lot fact"));
  }
  if(lot.buildingId) {
    for(const group of input.profile.buildingFacts??[]) {
      if(group.buildingId!==lot.buildingId)continue;
      for(const fact of group.facts) {
        if(fact.scope==="BUILDING"&&fact.buildingId===lot.buildingId&&fact.appliesTo?.targetScope==="LOT"&&fact.appliesTo.targetSubjectId===lot.id) {
          if(isValidApplicability(fact,lot.id,"BUILDING"))facts.push({fact,sourceScope:"BUILDING"});
          else warnings.push(issue("FACT_APPLICABILITY_NOT_CONFIRMED",fact.key,"Building fact applicability to this lot is not fully reviewed"));
        }
      }
    }
  }
  for(const fact of input.profile.complexFacts) {
    if(fact.scope==="COMPLEX"&&fact.appliesTo?.targetScope==="LOT"&&fact.appliesTo.targetSubjectId===lot.id) {
      if(isValidApplicability(fact,lot.id,"COMPLEX"))facts.push({fact,sourceScope:"COMPLEX"});
      else warnings.push(issue("FACT_APPLICABILITY_NOT_CONFIRMED",fact.key,"Complex fact applicability to this lot is not fully reviewed"));
    }
  }

  for(const {fact,sourceScope} of facts) {
    const tag=FACT_TAGS[fact.key]??(fact.key.startsWith("avito.")?fact.key.slice("avito.".length):undefined);
    if(!tag)continue;
    if(!fact.verified) {
      warnings.push(issue("FACT_NOT_VERIFIED",tag,"An unverified passport fact was excluded from the Avito feed"));
      continue;
    }
    if(!isUsableValue(fact.value)) {
      warnings.push(issue("FACT_VALUE_UNUSABLE",tag,"A passport fact without a usable value was excluded from the Avito feed"));
      continue;
    }
    if(addValue(tag,fact.value,sourceScope+":"+fact.key))factKeysUsed.push(fact.key);
  }

  const record:AvitoAutoloadXmlFeedRecord={
    id:lot.id,
    category:input.category,
    values,
    ...(input.images?{images:input.images}:{}),
  };
  const valid=errors.length===0;
  const complete=valid&&warnings.length===0;
  return {valid,complete,...(valid?{record}:{}),factKeysUsed,errors,warnings};
}