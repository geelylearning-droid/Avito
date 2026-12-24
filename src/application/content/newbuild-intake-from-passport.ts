import {
  isPassportFactApplicabilityCurrent,
  validatePropertyPassportVersion,
  type PassportFactApplicability,
  type PassportFactObservation,
  type PropertyPassportVersion,
} from "../../domain/property-passport.js";
import type { NewBuildFact, NewBuildIntakeProfile, NewBuildMediaItem } from "./newbuild-intake.js";

export interface NewBuildPassportIntakeIssue {
  code:string;
  severity:"ERROR"|"WARNING";
  message:string;
  subjectId?:string;
}

export interface NewBuildPassportIntakeResult {
  valid:boolean;
  complete:boolean;
  profile?:NewBuildIntakeProfile;
  imageUrls:string[];
  issues:NewBuildPassportIntakeIssue[];
}

function mapSourceKind(kind:string):NewBuildMediaItem["source"] {
  if(kind==="OPERATOR")return "OPERATOR_UPLOAD";
  if(kind==="DEVELOPER_WEBSITE"||kind==="PROJECT_DOCUMENT")return "DEVELOPER";
  return "UNKNOWN";
}

function mapMediaKind(kind:string):NewBuildMediaItem["kind"] {
  switch(kind) {
    case "UNIT_PLAN":return "UNIT_PLAN";
    case "MASTER_PLAN":return "MASTER_PLAN";
    case "VISUALIZATION":return "VISUALIZATION";
    case "CONSTRUCTION_PROGRESS":return "CONSTRUCTION_PROGRESS";
    case "VIDEO":return "VIDEO";
    default:return "OTHER";
  }
}

function factValue(fact:PassportFactObservation):string|number|undefined {
  const value=fact.normalizedValue;
  return typeof value==="string"||typeof value==="number"?value:undefined;
}

function toNewBuildFact(
  fact:PassportFactObservation,
  sourceKind:NewBuildFact["sourceKind"]|undefined,
  sourceReference:string|undefined,
  evidenceReference:string|undefined,
  checkEvidenceReference:string|undefined,
  appliesTo?:NewBuildFact["appliesTo"],
):NewBuildFact|undefined {
  const value=factValue(fact);
  if(value===undefined)return undefined;
  return {
    key:fact.factKey,
    value,
    scope:fact.scope,
    verified:fact.status==="VERIFIED"||fact.status==="OPERATOR_CONFIRMED",
    passportFactId:fact.id,
    observedAt:fact.observedAt,
    ...(fact.reviewedAt?{reviewedAt:fact.reviewedAt}:{}),
    confidence:fact.confidence,
    ...(sourceKind?{sourceKind}:{}),
    ...(sourceReference?{sourceReference}:{}),
    ...(fact.subjectId?{subjectId:fact.subjectId}:{}),
    ...(evidenceReference?{evidenceReference}:{}),
    ...(fact.checkedAt?{checkedAt:fact.checkedAt}:{}),
    ...(fact.checkedBy?{checkedBy:fact.checkedBy}:{}),
    ...(checkEvidenceReference?{checkEvidenceReference}:{}),
    ...(fact.scope==="BUILDING"?{buildingId:fact.subjectId}:{}),
    ...(appliesTo?{appliesTo}:{}),
  };
}

function relationForLot(
  relation:PassportFactApplicability,
  lotId:string,
  asOf:string,
  evidenceReference:string|undefined,
):NewBuildFact["appliesTo"]|undefined {
  if(relation.targetScope!=="LOT"||!relation.targetSubjectIds.includes(lotId)||
    !isPassportFactApplicabilityCurrent(relation,asOf)||!evidenceReference)return undefined;
  return {
    relationId:relation.id,
    targetScope:"LOT",
    targetSubjectId:lotId,
    rationale:relation.rationale,
    evidenceReference,
    reviewedBy:relation.reviewedBy,
    reviewedAt:relation.reviewedAt,
  };
}

/** Converts one approved passport lot into the strict new-build intake DTO used by the Avito mapper. */
export function buildNewBuildIntakeFromApprovedPassport(
  version:PropertyPassportVersion,
  lotId:string,
  asOf=new Date().toISOString(),
):NewBuildPassportIntakeResult {
  const issues:NewBuildPassportIntakeIssue[]=[];
  const imageUrls:string[]=[];
  if(version.status!=="APPROVED") {
    issues.push({code:"PASSPORT_VERSION_NOT_APPROVED",severity:"ERROR",message:"Для подготовки объявления нужна утверждённая версия паспорта ЖК."});
    return {valid:false,complete:false,imageUrls,issues};
  }
  const validation=validatePropertyPassportVersion(version,asOf);
  for(const item of validation.issues)issues.push({
    code:item.code,
    severity:item.severity==="BLOCK"?"ERROR":"WARNING",
    message:item.message,
    ...(item.subjectId?{subjectId:item.subjectId}:{}),
  });
  // Review-level warnings remain visible while the intake profile is built, so
  // downstream publication gates can classify time-sensitive facts (such as lot
  // price) as explicit blockers. Only structural BLOCK issues stop intake here.
  if(validation.status==="BLOCKED") {
    return {valid:false,complete:false,imageUrls,issues};
  }
  const snapshot=version.snapshot;
  const lot=snapshot.lots.find(item=>item.id===lotId);
  if(!lot) {
    issues.push({code:"PASSPORT_LOT_NOT_FOUND",severity:"ERROR",message:"Выбранный лот отсутствует в утверждённом паспорте.",subjectId:lotId});
    return {valid:false,complete:false,imageUrls,issues};
  }
  const sources=new Map(snapshot.sources.map(item=>[item.id,item]));
  const artifacts=new Map(snapshot.artifacts.map(item=>[item.id,item]));
  const evidence=new Map(snapshot.evidence.map(item=>[item.id,item]));
  const applicability=(snapshot.applicability??[]).filter(item=>item.targetScope==="LOT"&&item.targetSubjectIds.includes(lotId));
  const relationsByFact=new Map<string,PassportFactApplicability[]>();
  for(const relation of applicability) {
    const list=relationsByFact.get(relation.factId)??[];
    list.push(relation);
    relationsByFact.set(relation.factId,list);
  }
  const directLotFacts:NewBuildFact[]=[];
  const buildingFacts:NewBuildFact[]=[];
  const complexFacts:NewBuildFact[]=[];
  for(const fact of snapshot.facts) {
    const value=factValue(fact);
    if(value===undefined) {
      const appliesToSelectedLot = fact.scope==="LOT" && fact.subjectId===lotId ||
        fact.scope==="BUILDING" && fact.subjectId===lot.buildingId &&
          (relationsByFact.get(fact.id)??[]).some(relation=>
            !!relationForLot(relation,lotId,asOf,evidence.get(relation.evidenceId)?.locator)) ||
        fact.scope==="COMPLEX" && fact.subjectId===snapshot.complex.id &&
          (relationsByFact.get(fact.id)??[]).some(relation=>
            !!relationForLot(relation,lotId,asOf,evidence.get(relation.evidenceId)?.locator));
      if(appliesToSelectedLot)issues.push({
        code:"PASSPORT_FACT_VALUE_UNSUPPORTED",severity:"WARNING",
        message:"Применимый к выбранной квартире факт без строкового или числового нормализованного значения не передан в объявление.",
        subjectId:lotId,
      });
      continue;
    }
    const evidenceReference=evidence.get(fact.evidenceId)?.locator;
    const checkEvidenceReference=fact.checkEvidenceId?evidence.get(fact.checkEvidenceId)?.locator:undefined;
    if(fact.scope==="LOT"&&fact.subjectId===lotId) {
      const source=sources.get(fact.sourceId);
      const mapped=toNewBuildFact(fact,source?.kind,source?.url,evidenceReference,checkEvidenceReference);
      if(mapped)directLotFacts.push(mapped);
      continue;
    }
    if(fact.scope==="BUILDING"&&fact.subjectId===lot.buildingId) {
      for(const relation of relationsByFact.get(fact.id)??[]) {
        const applies=relationForLot(relation,lotId,asOf,evidence.get(relation.evidenceId)?.locator);
        if(!applies)continue;
        const source=sources.get(fact.sourceId);
        const mapped=toNewBuildFact(fact,source?.kind,source?.url,evidenceReference,checkEvidenceReference,applies);
        if(mapped)buildingFacts.push(mapped);
      }
      continue;
    }
    if(fact.scope==="COMPLEX"&&fact.subjectId===snapshot.complex.id) {
      for(const relation of relationsByFact.get(fact.id)??[]) {
        const applies=relationForLot(relation,lotId,asOf,evidence.get(relation.evidenceId)?.locator);
        if(!applies)continue;
        const source=sources.get(fact.sourceId);
        const mapped=toNewBuildFact(fact,source?.kind,source?.url,evidenceReference,checkEvidenceReference,applies);
        if(mapped)complexFacts.push(mapped);
      }
    }
  }

  const building=snapshot.buildings.find(item=>item.id===lot.buildingId);
  const media:NewBuildMediaItem[]=[];
  for(const item of snapshot.media) {
    const belongsToLot=item.subjectScope==="LOT"&&item.subjectId===lot.id;
    const belongsToBuilding=item.subjectScope==="BUILDING"&&item.subjectId===lot.buildingId;
    const belongsToComplex=item.subjectScope==="COMPLEX"&&item.subjectId===snapshot.complex.id;
    if(!belongsToLot&&!belongsToBuilding&&!belongsToComplex)continue;
    const source=sources.get(item.sourceId);
    const artifact=item.artifactId?artifacts.get(item.artifactId):undefined;
    media.push({
      id:item.id,
      name:item.displayLabel??item.id,
      kind:mapMediaKind(item.kind),
      subjectScope:item.subjectScope,
      ...(belongsToLot?{lotId:lot.id}:{}),
      ...(belongsToBuilding?{buildingId:lot.buildingId}:{}),
      source:source?mapSourceKind(source.kind):"UNKNOWN",
      ...(artifact?.url?{sourceReference:artifact.url}:{}),
      rights:item.rightsStatus,
      ...(item.capturedAt?{capturedAt:item.capturedAt}:{}),
      isVisualization:item.kind==="VISUALIZATION",
      ...(item.displayLabel?{displayLabel:item.displayLabel}:{}),
    });
    if(belongsToLot&&item.rightsStatus==="CONFIRMED"&&item.rightsConfirmedBy?.trim()&&
      item.rightsConfirmedAt&&Number.isFinite(Date.parse(item.rightsConfirmedAt))&&
      (item.kind==="UNIT_PLAN"||item.kind==="REAL_PHOTO")&&artifact?.mediaType.startsWith("image/")&&artifact.url) {
      try {
        const url=new URL(artifact.url);
        if((url.protocol==="http:"||url.protocol==="https:")&&!url.username&&!url.password)imageUrls.push(artifact.url);
      } catch { /* Non-public image locators are not feed URLs. */ }
    }
  }

  const constructionFact=snapshot.facts.find(fact=>(fact.status==="VERIFIED"||fact.status==="OPERATOR_CONFIRMED")&&fact.scope==="COMPLEX"&&fact.subjectId===snapshot.complex.id&&
    (fact.factKey==="complex.construction_stage"||fact.factKey==="construction.stage"));
  const constructionValue=String(constructionFact?.normalizedValue??"UNKNOWN").toUpperCase();
  const constructionStage=constructionValue==="PLANNED"||constructionValue==="UNDER_CONSTRUCTION"||constructionValue==="COMMISSIONED"
    ? constructionValue
    : "UNKNOWN";
  const profile:NewBuildIntakeProfile={
    marketType:"NEW_BUILD",
    listingScope:"LOT",
    constructionStage,
    city:snapshot.complex.city,
    complexName:snapshot.complex.name,
    lots:[{id:lot.id,buildingId:lot.buildingId,facts:directLotFacts}],
    buildingFacts:building?[{buildingId:building.id,facts:buildingFacts}]:[],
    complexFacts:complexFacts,
    media,
  };
  return {valid:true,complete:issues.length===0,profile,imageUrls:[...new Set(imageUrls)],issues};
}