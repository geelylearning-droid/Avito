import type { ContentVersion, LeadEvent, PlatformMetricWindow, Property } from "../../domain/model.js";
import type { VerifiedPropertyFact } from "./content-engine.js";
import { recommendCover, type ListingMediaCandidate } from "./cover-intelligence.js";

export type ConversionFeatureKey = "TITLE_HAS_NUMERIC_DETAIL" | "TITLE_HAS_LOCATION_SIGNAL" | "DESCRIPTION_HAS_CTA" | "DESCRIPTION_HAS_HOOK" | "DESCRIPTION_HAS_STRUCTURE" | "SEMANTIC_DIVERSITY_HIGH" | "VERIFIED_FACT_COVERAGE_HIGH" | "COVER_STRONG" | "PHOTO_COUNT_HIGH" | "FAST_RESPONSE";
export interface ListingConversionFeatures { listingId:string; contentVersionId:string; titleLength:number; titleTokenCount:number; descriptionLength:number; descriptionTokenCount:number; semanticTokenCount:number; descriptionParagraphs:number; hasCta:boolean; hasHook:boolean; hasStructure:boolean; hasNumericTitleDetail:boolean; hasLocationSignal:boolean; mediaCount:number; coverStrong:boolean; photoCountHigh:boolean; medianFirstResponseSeconds?:number; marketSegmentBaseKey?:string; propertyType?:string; complex?:string; rooms?:number; areaM2?:number; priceKopecks?:number; pricePerM2Kopecks?:number; featureFlags:Record<ConversionFeatureKey,boolean|undefined>; source:"observed"; }
export interface ListingConversionPerformance { impressions?:number; views?:number; contacts?:number; viewToContactRate?:number; firstResponseSecondsMedian?:number; source:"avito+crm"; }
export interface ListingConversionObservation { listingId:string; capturedAt:string; features:ListingConversionFeatures; performance:ListingConversionPerformance; evidence:"OBSERVATIONAL"|"INSUFFICIENT_DATA"; }
export interface ListingConversionFilters {
 propertyType?:string;
 complex?:string;
 rooms?:number|readonly number[];
 minAreaM2?:number;
 maxAreaM2?:number;
 minPricePerM2Kopecks?:number;
 maxPricePerM2Kopecks?:number;
 minPriceKopecks?:number;
 maxPriceKopecks?:number;
}

export interface ConversionFeatureSignal { feature:ConversionFeatureKey; listingsWithFeature:number; listingsWithoutFeature:number; withRate?:number; withoutRate?:number; delta?:number; rawDelta?:number; adjustedDelta?:number; matchedCohorts?:number; matchedListingsWithFeature?:number; matchedListingsWithoutFeature?:number; unmatchedListings?:number; missingPropertyDimensions?:number; matchingDimensions?:readonly ("propertyType"|"complex"|"rooms"|"areaM2"|"pricePerM2Kopecks"|"priceKopecks")[]; evidence:"OBSERVATIONAL"|"INSUFFICIENT_DATA"; causalClaimAllowed:false; }
export interface ConversionInteractionSignal { features:[ConversionFeatureKey,ConversionFeatureKey]; listingsWithInteraction:number; listingsWithoutInteraction:number; withRate?:number; withoutRate?:number; delta?:number; evidence:"OBSERVATIONAL"|"INSUFFICIENT_DATA"; causalClaimAllowed:false; }
const STOP_WORDS=new Set(["и","в","во","на","с","со","из","для","по","к","у","от","до","не","за","под","над","это","как","что","или","а","но","же","дом","квартира","квартиру","продается"]);
function tokens(text:string):string[]{return text.toLowerCase().replace(/[^a-zа-яё0-9]+/gi," ").split(/\s+/).map(x=>x.trim()).filter(x=>x.length>=3&&!STOP_WORDS.has(x));}
function median(values:readonly number[]):number|undefined{if(!values.length)return undefined;const sorted=[...values].sort((a,b)=>a-b);const m=Math.floor(sorted.length/2);return sorted.length%2?sorted[m]:((sorted[m-1]!+sorted[m]!)/2);}

export function listingConversionMarketSegmentBaseKey(property: Pick<Property,"propertyType"|"rooms"|"areaM2"|"complex">):string|undefined {
 const propertyType=String(property.propertyType??"").trim().toLowerCase();
 const complex=property.complex?.trim().toLowerCase();
 const rooms=property.rooms,area=Number(property.areaM2);
 // No cross-property inference when any primary segment dimension is unknown.
 if(!propertyType||propertyType==="unknown"||!complex||rooms===undefined||!Number.isFinite(rooms)||rooms<0||!Number.isFinite(area)||area<=0)return undefined;
 const areaBand=`area-${Math.floor(area/10)*10}-${Math.floor(area/10)*10+9}`;
 return [propertyType,`rooms-${rooms}`,areaBand,complex].join("|");
}

export function extractListingConversionFeatures(input:{listingId:string;content:ContentVersion;property?:Property;facts?:readonly VerifiedPropertyFact[];media?:readonly ListingMediaCandidate[];leads?:readonly LeadEvent[]}):ListingConversionFeatures{
 const titleTokens=tokens(input.content.title), descriptionTokens=tokens(input.content.description), uniqueSemantic=new Set([...titleTokens,...descriptionTokens]);
 const paragraphs=input.content.description.split(/\n{2,}|\n(?=[A-ZА-ЯЁ][^\n]{0,50}:)/u).map(x=>x.trim()).filter(Boolean);
 const normalized=input.content.description.toLowerCase();
 const hasCta=/(?:звон|пишите|напишите|свяж|узнайте|запишитесь|оставьте заявку|покажем|покажу)/i.test(normalized);
 const firstSentence=input.content.description.split(/[.!?\n]/).map(x=>x.trim()).find(Boolean)??"";
 const hasHook=firstSentence.length>=25&&/(?:идеал|редк|вид|террас|панорам|премиум|готов|сроч|выгод|инвест|простор|светл|центр|первая линия)/i.test(firstSentence);
 const hasStructure=paragraphs.length>=3||/(?:^|\n)(?:планировка|преимущества|инфраструктура|о доме|рядом|условия|важно)\s*:/im.test(input.content.description);
 const hasNumericTitleDetail=/\d+(?:[.,]\d+)?\s*(?:м²|м2|комн|комнат|этаж|млн|тыс)/i.test(input.content.title);
 const hasLocationSignal=/(?:район|центр|метро|улиц|просп|шоссе|мкр|микрорайон|жк\b|комплекс|набережн)/i.test(input.content.title+" "+input.content.description);
 const verifiedFacts=(input.facts??[]).filter(x=>x.provenance.source!=="ai" && (x.provenance.source!=="derived" || !!x.provenance.verifiedAt)), factTerms=verifiedFacts.map(x=>String(x.value).toLowerCase()).filter(x=>x.length>=3), factCoverage=factTerms.length?factTerms.filter(term=>normalized.includes(term)).length/factTerms.length:undefined;
 const media=input.media??[], cover=recommendCover(media), currentCover=media.slice().sort((a,b)=>a.position-b.position)[0], photoCount=media.filter(x=>x.kind==="PHOTO").length;
 const coverScore=currentCover?((currentCover.qualityScore??.5)*.4+(currentCover.attractivenessScore??.5)*.35+(currentCover.informationScore??.5)*.25):0;
 const response=median((input.leads??[]).filter(x=>x.listingId===input.listingId&&x.source==="crm"&&x.stage==="CONTACT"&&x.firstResponseSeconds!==undefined&&Number.isFinite(x.firstResponseSeconds)&&x.firstResponseSeconds>=0).map(x=>x.firstResponseSeconds!));
 const featureFlags:Record<ConversionFeatureKey,boolean|undefined>={TITLE_HAS_NUMERIC_DETAIL:hasNumericTitleDetail,TITLE_HAS_LOCATION_SIGNAL:/(?:район|центр|метро|улиц|просп|шоссе|мкр|жк\b|комплекс)/i.test(input.content.title),DESCRIPTION_HAS_CTA:hasCta,DESCRIPTION_HAS_HOOK:hasHook,DESCRIPTION_HAS_STRUCTURE:hasStructure,SEMANTIC_DIVERSITY_HIGH:uniqueSemantic.size>=18,VERIFIED_FACT_COVERAGE_HIGH:factCoverage===undefined?undefined:factCoverage>=0.6,COVER_STRONG:currentCover===undefined?undefined:currentCover.id===cover.currentCoverId&&!cover.shouldChange&&coverScore>=.65,PHOTO_COUNT_HIGH:photoCount>=8,FAST_RESPONSE:response===undefined?undefined:response<=300};
 const property=input.property;
 const area=property?.areaM2===undefined?undefined:Number(property.areaM2);
 const pricePerM2=property?.pricePerM2Kopecks!==undefined?Number(property.pricePerM2Kopecks):property?.priceKopecks!==undefined&&area!==undefined&&area>0?Number(property.priceKopecks)/area:undefined;
 const marketSegmentBaseKey=property?listingConversionMarketSegmentBaseKey(property):undefined;
 return {listingId:input.listingId,contentVersionId:input.content.id,titleLength:input.content.title.length,titleTokenCount:titleTokens.length,descriptionLength:input.content.description.length,descriptionTokenCount:descriptionTokens.length,semanticTokenCount:uniqueSemantic.size,descriptionParagraphs:paragraphs.length,hasCta,hasHook,hasStructure,hasNumericTitleDetail,hasLocationSignal,mediaCount:media.length,coverStrong:featureFlags.COVER_STRONG??false,photoCountHigh:featureFlags.PHOTO_COUNT_HIGH??false,...(response===undefined?{}:{medianFirstResponseSeconds:response}),...(marketSegmentBaseKey?{marketSegmentBaseKey}:{}),...(property?.propertyType?{propertyType:String(property.propertyType).trim().toLowerCase()}:{}),...(property?.complex?{complex:property.complex.trim().toLowerCase()}:{}),...(property?.rooms!==undefined?{rooms:property.rooms}:{}),...(area!==undefined&&Number.isFinite(area)&&area>0?{areaM2:area}:{}),...(property?.priceKopecks!==undefined&&Number.isFinite(Number(property.priceKopecks))&&Number(property.priceKopecks)>0?{priceKopecks:Number(property.priceKopecks)}:{}),...(pricePerM2!==undefined&&Number.isFinite(pricePerM2)&&pricePerM2>0?{pricePerM2Kopecks:pricePerM2}:{}),featureFlags,source:"observed"};
}

export function buildListingConversionObservation(input:{listingId:string;content:ContentVersion;property?:Property;facts?:readonly VerifiedPropertyFact[];media?:readonly ListingMediaCandidate[];leads?:readonly LeadEvent[];windows:readonly PlatformMetricWindow[];capturedAt:string}):ListingConversionObservation{
 const contentCreatedAt=Date.parse(input.content.createdAt),capturedAt=Date.parse(input.capturedAt);
 const candidateRows=input.windows.filter(x=>x.listingId===input.listingId&&x.source==="avito");
 const parsedRows=candidateRows
   .map(row=>({row,fromMs:Date.parse(row.from),toMs:Date.parse(row.to)}))
   .filter(item=>Number.isFinite(item.fromMs)&&Number.isFinite(item.toMs)&&item.fromMs<item.toMs);
 const hasInvalidCandidateRows=parsedRows.length!==candidateRows.length;
 // Ignore complete windows that predate the active content version; a window
 // crossing the content change is also excluded because its performance cannot
 // be attributed to either version with confidence.
 const rows=parsedRows.filter(item=>item.fromMs>=contentCreatedAt&&item.toMs<=capturedAt)
   .sort((a,b)=>a.fromMs-b.fromMs);
 let latestEnd=Number.NEGATIVE_INFINITY,hasOverlap=false;
 for(const item of rows){if(item.fromMs<latestEnd)hasOverlap=true;latestEnd=Math.max(latestEnd,item.toMs);}
 const validWindowSet=Number.isFinite(contentCreatedAt)&&Number.isFinite(capturedAt)&&rows.length>0
   &&!hasInvalidCandidateRows&&!hasOverlap;
 const alignedLeads=validWindowSet?(input.leads??[]).filter(lead=>{
   const occurredAt=Date.parse(lead.occurredAt);
   return lead.listingId===input.listingId&&lead.source==="crm"&&lead.stage==="CONTACT"
     &&Number.isFinite(occurredAt)&&rows.some(row=>occurredAt>=row.fromMs&&occurredAt<=row.toMs);
 }):[];
 const ordered=rows.map(item=>item.row);
 const features=extractListingConversionFeatures({...input,leads:alignedLeads});
 const impressions=ordered.reduce((sum,row)=>sum+(row.impressions??0),0);
 const views=ordered.reduce((sum,row)=>sum+(row.views??0),0);
 const contacts=ordered.reduce((sum,row)=>sum+(row.contacts??0),0);
 const hasImpressionEvidence=validWindowSet&&ordered.every(row=>row.impressions!==undefined);
 const hasViewEvidence=validWindowSet&&ordered.every(row=>row.views!==undefined);
 const hasContactEvidence=validWindowSet&&ordered.every(row=>row.contacts!==undefined);
 const performance:ListingConversionPerformance={
   ...(hasImpressionEvidence?{impressions}:{}),
   ...(hasViewEvidence?{views}:{}),
   ...(hasContactEvidence?{contacts}:{}),
   ...(hasViewEvidence&&hasContactEvidence&&views>0?{viewToContactRate:contacts/views}:{}),
   ...(features.medianFirstResponseSeconds===undefined?{}:{firstResponseSecondsMedian:features.medianFirstResponseSeconds}),
   source:"avito+crm",
 };
 return {listingId:input.listingId,capturedAt:input.capturedAt,features,performance,evidence:performance.viewToContactRate===undefined?"INSUFFICIENT_DATA":"OBSERVATIONAL"};
}

export function filterListingConversionObservations(
 observations:readonly ListingConversionObservation[],
 filters:ListingConversionFilters={},
):ListingConversionObservation[] {
 const roomValues=filters.rooms===undefined?undefined:typeof filters.rooms==="number"?[filters.rooms]:[...filters.rooms];
 const rooms=roomValues===undefined?undefined:new Set(roomValues);
 const propertyType=filters.propertyType?.trim().toLowerCase();
 const complex=filters.complex?.trim().toLowerCase();
 return observations.filter(({features:f})=>{
  if(propertyType&&f.propertyType?.trim().toLowerCase()!==propertyType)return false;
  if(complex&&f.complex?.trim().toLowerCase()!==complex)return false;
  if(rooms&&!rooms.has(f.rooms!))return false;
  if(filters.minAreaM2!==undefined&&(f.areaM2===undefined||f.areaM2<filters.minAreaM2))return false;
  if(filters.maxAreaM2!==undefined&&(f.areaM2===undefined||f.areaM2>filters.maxAreaM2))return false;
  if(filters.minPricePerM2Kopecks!==undefined&&(f.pricePerM2Kopecks===undefined||f.pricePerM2Kopecks<filters.minPricePerM2Kopecks))return false;
  if(filters.maxPricePerM2Kopecks!==undefined&&(f.pricePerM2Kopecks===undefined||f.pricePerM2Kopecks>filters.maxPricePerM2Kopecks))return false;
  if(filters.minPriceKopecks!==undefined&&(f.priceKopecks===undefined||f.priceKopecks<filters.minPriceKopecks))return false;
  if(filters.maxPriceKopecks!==undefined&&(f.priceKopecks===undefined||f.priceKopecks>filters.maxPriceKopecks))return false;
  return true;
 });
}

export function latestListingConversionObservations(observations:readonly ListingConversionObservation[]):ListingConversionObservation[]{
 const latestByListing=new Map<string,ListingConversionObservation>();
 for(const observation of observations){const previous=latestByListing.get(observation.listingId);if(!previous||observation.capturedAt>previous.capturedAt)latestByListing.set(observation.listingId,observation);}
 return [...latestByListing.values()];
}

export function compareConversionFeatures(observations:readonly ListingConversionObservation[],minListingsPerArm=10,filters:ListingConversionFilters={}):ConversionFeatureSignal[]{
 // Raw deltas are descriptive. Adjusted deltas require exact matches on all
 // property dimensions so a price/room/area/complex mix cannot masquerade as copy lift.
 const comparable=latestListingConversionObservations(filterListingConversionObservations(observations,filters));
 const sqmByBase=new Map<string,number[]>(),totalByBase=new Map<string,number[]>();
 for(const row of comparable){
  const base=row.features.marketSegmentBaseKey;
  if(!base)continue;
  const sqm=row.features.pricePerM2Kopecks,total=row.features.priceKopecks;
  if(sqm!==undefined&&Number.isFinite(sqm)&&sqm>0){const values=sqmByBase.get(base)??[];values.push(sqm);sqmByBase.set(base,values);}
  if(total!==undefined&&Number.isFinite(total)&&total>0){const values=totalByBase.get(base)??[];values.push(total);totalByBase.set(base,values);}
 }
 const medianSqm=new Map([...sqmByBase].map(([key,values])=>[key,median(values)!]));
 const medianTotal=new Map([...totalByBase].map(([key,values])=>[key,median(values)!]));
 const band=(value:number|undefined,center:number|undefined):string|undefined=>{
  if(value===undefined||center===undefined||center<=0)return undefined;
  const ratio=value/center;
  return ratio<0.85?"below-median":ratio>1.15?"above-median":"near-median";
 };
 const segmentOf=(row:ListingConversionObservation):string|undefined=>{
  const f=row.features,base=f.marketSegmentBaseKey;
  if(!base||f.propertyType===undefined||f.complex===undefined||f.rooms===undefined||f.areaM2===undefined||f.pricePerM2Kopecks===undefined||f.priceKopecks===undefined)return undefined;
  const sqmBand=band(f.pricePerM2Kopecks,medianSqm.get(base));
  const totalBand=band(f.priceKopecks,medianTotal.get(base));
  if(!sqmBand||!totalBand)return undefined;
  return [base,sqmBand,totalBand].join("|");
 };
 const signals:ConversionFeatureSignal[]=[],keys=Object.keys(comparable[0]?.features.featureFlags??{}) as ConversionFeatureKey[];
 for(const feature of keys){
  const known=comparable.filter(x=>x.features.featureFlags[feature]!==undefined&&x.performance.viewToContactRate!==undefined);
  const withFeature=known.filter(x=>x.features.featureFlags[feature]===true),withoutFeature=known.filter(x=>x.features.featureFlags[feature]===false);
  const enough=withFeature.length>=minListingsPerArm&&withoutFeature.length>=minListingsPerArm;
  const withRate=enough?withFeature.reduce((s,x)=>s+x.performance.viewToContactRate!,0)/withFeature.length:undefined;
  const withoutRate=enough?withoutFeature.reduce((s,x)=>s+x.performance.viewToContactRate!,0)/withoutFeature.length:undefined;
  const strata=new Map<string,{yes:ListingConversionObservation[];no:ListingConversionObservation[]}>();
  let missingPropertyDimensions=0;
  for(const row of known){const key=segmentOf(row);if(!key){missingPropertyDimensions++;continue;}const group=strata.get(key)??{yes:[],no:[]};(row.features.featureFlags[feature]===true?group.yes:group.no).push(row);strata.set(key,group);}
  let matchedCohorts=0,matchedListingsWithFeature=0,matchedListingsWithoutFeature=0,weightedDelta=0,totalWeight=0;
  for(const group of strata.values()){
   if(!group.yes.length||!group.no.length)continue;
   const yesRate=group.yes.reduce((s,x)=>s+x.performance.viewToContactRate!,0)/group.yes.length;
   const noRate=group.no.reduce((s,x)=>s+x.performance.viewToContactRate!,0)/group.no.length;
   const weight=(2*group.yes.length*group.no.length)/(group.yes.length+group.no.length);
   weightedDelta+=(yesRate-noRate)*weight;totalWeight+=weight;matchedCohorts++;
   matchedListingsWithFeature+=group.yes.length;matchedListingsWithoutFeature+=group.no.length;
  }
  const adjustedEnough=matchedCohorts>=2&&matchedListingsWithFeature>=minListingsPerArm&&matchedListingsWithoutFeature>=minListingsPerArm&&totalWeight>0;
  signals.push({
   feature,listingsWithFeature:withFeature.length,listingsWithoutFeature:withoutFeature.length,
   ...(withRate===undefined?{}:{withRate}),...(withoutRate===undefined?{}:{withoutRate}),
   ...(withRate!==undefined&&withoutRate!==undefined?{delta:withRate-withoutRate,rawDelta:withRate-withoutRate}:{}),
   ...(matchedCohorts>0?{matchedCohorts,matchedListingsWithFeature,matchedListingsWithoutFeature,unmatchedListings:known.length-matchedListingsWithFeature-matchedListingsWithoutFeature}:{}),
   ...(missingPropertyDimensions>0?{missingPropertyDimensions}:{}),
   ...(adjustedEnough?{adjustedDelta:weightedDelta/totalWeight,matchingDimensions:["propertyType","complex","rooms","areaM2","pricePerM2Kopecks","priceKopecks"] as const}:{}),
   evidence:enough?"OBSERVATIONAL":"INSUFFICIENT_DATA",causalClaimAllowed:false,
  });
 }
 return signals.sort((a,b)=>Number(b.adjustedDelta!==undefined)-Number(a.adjustedDelta!==undefined)||Math.abs(b.adjustedDelta??0)-Math.abs(a.adjustedDelta??0));
}

export interface ListingPerformanceDiagnostic {
 listingId:string;
 contentVersionId:string;
 capturedAt:string;
 evidence:"MATCHED_DESCRIPTIVE"|"INSUFFICIENT_DATA"|"UNMATCHED_SEGMENT";
 peerListings:number;
 impressions?:number;
 views?:number;
 contacts?:number;
 impressionToViewRate?:number;
 viewToContactRate?:number;
 peerMedianImpressionToViewRate?:number;
 peerMedianViewToContactRate?:number;
 weakestStage:"IMPRESSION_TO_VIEW"|"VIEW_TO_CONTACT"|"NO_CLEAR_GAP"|"INSUFFICIENT_DATA";
 gap?:number;
 interpretation:string;
 recommendation:string;
 causalClaimAllowed:false;
}
function listingDiagnosticSegment(row:ListingConversionObservation,medians:{sqm:Map<string,number>;total:Map<string,number>}):string|undefined{
 const f=row.features,base=f.marketSegmentBaseKey;
 if(!base||f.propertyType===undefined||f.complex===undefined||f.rooms===undefined||f.areaM2===undefined||f.pricePerM2Kopecks===undefined||f.priceKopecks===undefined)return undefined;
 const relativeBand=(value:number,center:number|undefined)=>center===undefined?undefined:value/center<.85?"below-median":value/center>1.15?"above-median":"near-median";
 const sqmBand=relativeBand(f.pricePerM2Kopecks,medians.sqm.get(base));
 const totalBand=relativeBand(f.priceKopecks,medians.total.get(base));
 if(!sqmBand||!totalBand)return undefined;
 return [base,sqmBand,totalBand].join("|");
}
export function buildListingPerformanceDiagnostics(observations:readonly ListingConversionObservation[],minimumPeers=4,minimumImpressions=100,minimumViews=30):ListingPerformanceDiagnostic[]{
 const latest=latestListingConversionObservations(observations);
 const sqmValues=new Map<string,number[]>(),totalValues=new Map<string,number[]>();
 for(const row of latest){const f=row.features,base=f.marketSegmentBaseKey;if(!base)continue;
  if(f.pricePerM2Kopecks!==undefined&&f.pricePerM2Kopecks>0){const v=sqmValues.get(base)??[];v.push(f.pricePerM2Kopecks);sqmValues.set(base,v);}
  if(f.priceKopecks!==undefined&&f.priceKopecks>0){const v=totalValues.get(base)??[];v.push(f.priceKopecks);totalValues.set(base,v);}
 }
 const medians={sqm:new Map([...sqmValues].map(([k,v])=>[k,median(v)!])),total:new Map([...totalValues].map(([k,v])=>[k,median(v)!]))};
 const groups=new Map<string,ListingConversionObservation[]>();
 for(const row of latest){const key=listingDiagnosticSegment(row,medians);if(!key)continue;const group=groups.get(key)??[];group.push(row);groups.set(key,group);}
 return latest.map(row=>{
  const f=row.features,p=row.performance,key=listingDiagnosticSegment(row,medians),peers=key?(groups.get(key)??[]).filter(x=>x.listingId!==row.listingId):[];
  const ctr=p.impressions!==undefined&&p.impressions>=minimumImpressions&&p.views!==undefined?p.views/p.impressions:undefined;
  const vtc=p.views!==undefined&&p.views>=minimumViews&&p.contacts!==undefined?p.contacts/p.views:undefined;
  const peerCtr=peers.map(x=>x.performance.impressions!==undefined&&x.performance.impressions>=minimumImpressions&&x.performance.views!==undefined?x.performance.views/x.performance.impressions:undefined).filter((x):x is number=>x!==undefined&&Number.isFinite(x));
  const peerVtc=peers.map(x=>x.performance.views!==undefined&&x.performance.views>=minimumViews&&x.performance.contacts!==undefined?x.performance.contacts/x.performance.views:undefined).filter((x):x is number=>x!==undefined&&Number.isFinite(x));
  const ctrMedian=peerCtr.length>=minimumPeers?median(peerCtr):undefined,vtcMedian=peerVtc.length>=minimumPeers?median(peerVtc):undefined;
  const ctrGap=ctr!==undefined&&ctrMedian!==undefined&&ctrMedian>0?(ctr-ctrMedian)/ctrMedian:undefined;
  const vtcGap=vtc!==undefined&&vtcMedian!==undefined&&vtcMedian>0?(vtc-vtcMedian)/vtcMedian:undefined;
  let weakestStage:ListingPerformanceDiagnostic["weakestStage"]="INSUFFICIENT_DATA";
  let interpretation="Недостаточно данных для надёжного сравнения с похожими объявлениями.";
  let recommendation="Накопить измерения и проверить полноту характеристик объекта и рекламной статистики.";
  let evidence:ListingPerformanceDiagnostic["evidence"]=!key?"UNMATCHED_SEGMENT":"INSUFFICIENT_DATA";
  if(ctrGap!==undefined||vtcGap!==undefined){
   evidence="MATCHED_DESCRIPTIVE";
   if(ctrGap!==undefined&&ctrGap<0&&(vtcGap===undefined||ctrGap<vtcGap)){
    weakestStage="IMPRESSION_TO_VIEW";interpretation="Доля просмотров от показов ниже медианы сопоставимых объявлений.";
    recommendation="Проверить первое фото, заголовок, цену относительно аналогов, видимость и условия продвижения. Эти факторы пока не разделены экспериментально.";
   }else if(vtcGap!==undefined&&vtcGap<0){
    weakestStage="VIEW_TO_CONTACT";interpretation="Доля контактов от просмотров ниже медианы сопоставимых объявлений.";
    recommendation="Проверить соответствие предложения спросу, конкурентность цены, ясность условий, полноту описания и конкретность следующего шага для покупателя.";
   }else{
    weakestStage="NO_CLEAR_GAP";interpretation="Измеренные конверсии не ниже медианы сопоставимой группы.";
    recommendation="Не менять объявление только ради изменения. Продолжить наблюдение и проверить качество лидов и экономику, когда появится связанная CRM-атрибуция.";
   }
  }
  const gap=weakestStage==="IMPRESSION_TO_VIEW"?ctrGap:weakestStage==="VIEW_TO_CONTACT"?vtcGap:undefined;
  return {listingId:row.listingId,contentVersionId:f.contentVersionId,capturedAt:row.capturedAt,evidence,peerListings:peers.length,
   ...(p.impressions===undefined?{}:{impressions:p.impressions}),...(p.views===undefined?{}:{views:p.views}),...(p.contacts===undefined?{}:{contacts:p.contacts}),
   ...(ctr===undefined?{}:{impressionToViewRate:ctr}),...(vtc===undefined?{}:{viewToContactRate:vtc}),
   ...(ctrMedian===undefined?{}:{peerMedianImpressionToViewRate:ctrMedian}),...(vtcMedian===undefined?{}:{peerMedianViewToContactRate:vtcMedian}),
   weakestStage,...(gap===undefined?{}:{gap}),interpretation,recommendation,causalClaimAllowed:false as const};
 });
}

export function compareConversionInteractions(observations:readonly ListingConversionObservation[],minListingsPerArm=10,filters:ListingConversionFilters={}):ConversionInteractionSignal[]{
 const comparable=latestListingConversionObservations(filterListingConversionObservations(observations,filters)), keys=Object.keys(comparable[0]?.features.featureFlags??{}) as ConversionFeatureKey[], signals:ConversionInteractionSignal[]=[];
 for(let i=0;i<keys.length;i++){for(let j=i+1;j<keys.length;j++){const pair:[ConversionFeatureKey,ConversionFeatureKey]=[keys[i]!,keys[j]!];const known=comparable.filter(x=>x.features.featureFlags[pair[0]]!==undefined&&x.features.featureFlags[pair[1]]!==undefined&&x.performance.viewToContactRate!==undefined);const withInteraction=known.filter(x=>x.features.featureFlags[pair[0]]===true&&x.features.featureFlags[pair[1]]===true);const withoutInteraction=known.filter(x=>!(x.features.featureFlags[pair[0]]===true&&x.features.featureFlags[pair[1]]===true));const enough=withInteraction.length>=minListingsPerArm&&withoutInteraction.length>=minListingsPerArm;const withRate=enough?withInteraction.reduce((s,x)=>s+x.performance.viewToContactRate!,0)/withInteraction.length:undefined;const withoutRate=enough?withoutInteraction.reduce((s,x)=>s+x.performance.viewToContactRate!,0)/withoutInteraction.length:undefined;signals.push({features:pair,listingsWithInteraction:withInteraction.length,listingsWithoutInteraction:withoutInteraction.length,...(withRate===undefined?{}:{withRate}),...(withoutRate===undefined?{}:{withoutRate}),...(withRate!==undefined&&withoutRate!==undefined?{delta:withRate-withoutRate}:{}),evidence:enough?"OBSERVATIONAL":"INSUFFICIENT_DATA",causalClaimAllowed:false});}}
 return signals.sort((a,b)=>Math.abs(b.delta??0)-Math.abs(a.delta??0));
}

export interface ConversionHypothesis { key:string; target:"VIEW_TO_CONTACT"; evidence:"OBSERVATIONAL_HYPOTHESIS"; statement:string; delta:number; sampleSize:number; confidence:"LOW"|"MEDIUM"; executable:false; causalClaimAllowed:false; }

export function buildConversionHypotheses(signals:readonly ConversionFeatureSignal[],minSampleSize=30,minAbsoluteDelta=0.01):ConversionHypothesis[]{
 // Conservative production gate: >=30 independent listings, >=10 per arm (from compareConversionFeatures), and >=3 matched strata. This is still observational, never causal.
 return signals.filter(x=>x.evidence==="OBSERVATIONAL"&&x.adjustedDelta!==undefined&&Math.abs(x.adjustedDelta)>=minAbsoluteDelta
  &&(x.matchedCohorts??0)>=3
  &&(x.matchedListingsWithFeature??0)+(x.matchedListingsWithoutFeature??0)>=minSampleSize)
  .slice(0,20).map((x)=>({key:"feature:"+x.feature,target:"VIEW_TO_CONTACT",evidence:"OBSERVATIONAL_HYPOTHESIS",
   statement:x.adjustedDelta!>0?x.feature+" is associated with higher view-to-contact conversion within matched property segments":"absence of "+x.feature+" is associated with higher view-to-contact conversion within matched property segments",
   delta:x.adjustedDelta!,sampleSize:(x.matchedListingsWithFeature??0)+(x.matchedListingsWithoutFeature??0),
   confidence:Math.min(x.matchedListingsWithFeature??0,x.matchedListingsWithoutFeature??0)>=10?"MEDIUM":"LOW",executable:false,causalClaimAllowed:false}));
}
