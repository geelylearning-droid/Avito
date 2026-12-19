import type { ContentVersion, LeadEvent, PlatformMetricWindow, Property } from "../../domain/model.js";
import type { VerifiedPropertyFact } from "./content-engine.js";
import { recommendCover, type ListingMediaCandidate } from "./cover-intelligence.js";

export type ConversionFeatureKey = "TITLE_HAS_NUMERIC_DETAIL" | "TITLE_HAS_LOCATION_SIGNAL" | "DESCRIPTION_HAS_CTA" | "DESCRIPTION_HAS_HOOK" | "DESCRIPTION_HAS_STRUCTURE" | "SEMANTIC_DIVERSITY_HIGH" | "VERIFIED_FACT_COVERAGE_HIGH" | "COVER_STRONG" | "PHOTO_COUNT_HIGH" | "FAST_RESPONSE";
export interface ListingConversionFeatures { listingId:string; contentVersionId:string; titleLength:number; titleTokenCount:number; descriptionLength:number; descriptionTokenCount:number; semanticTokenCount:number; descriptionParagraphs:number; hasCta:boolean; hasHook:boolean; hasStructure:boolean; hasNumericTitleDetail:boolean; hasLocationSignal:boolean; mediaCount:number; coverStrong:boolean; photoCountHigh:boolean; medianFirstResponseSeconds?:number; marketSegmentBaseKey?:string; pricePerM2Kopecks?:number; featureFlags:Record<ConversionFeatureKey,boolean|undefined>; source:"observed"; }
export interface ListingConversionPerformance { impressions?:number; views?:number; contacts?:number; viewToContactRate?:number; firstResponseSecondsMedian?:number; source:"avito+crm"; }
export interface ListingConversionObservation { listingId:string; capturedAt:string; features:ListingConversionFeatures; performance:ListingConversionPerformance; evidence:"OBSERVATIONAL"|"INSUFFICIENT_DATA"; }
export interface ConversionFeatureSignal { feature:ConversionFeatureKey; listingsWithFeature:number; listingsWithoutFeature:number; withRate?:number; withoutRate?:number; delta?:number; adjustedDelta?:number; matchedCohorts?:number; matchedListingsWithFeature?:number; matchedListingsWithoutFeature?:number; unmatchedListings?:number; evidence:"OBSERVATIONAL"|"INSUFFICIENT_DATA"; causalClaimAllowed:false; }
export interface ConversionInteractionSignal { features:[ConversionFeatureKey,ConversionFeatureKey]; listingsWithInteraction:number; listingsWithoutInteraction:number; withRate?:number; withoutRate?:number; delta?:number; evidence:"OBSERVATIONAL"|"INSUFFICIENT_DATA"; causalClaimAllowed:false; }
const STOP_WORDS=new Set(["и","в","во","на","с","со","из","для","по","к","у","от","до","не","за","под","над","это","как","что","или","а","но","же","дом","квартира","квартиру","продается"]);
function tokens(text:string):string[]{return text.toLowerCase().replace(/[^a-zа-яё0-9]+/gi," ").split(/\s+/).map(x=>x.trim()).filter(x=>x.length>=3&&!STOP_WORDS.has(x));}
function median(values:readonly number[]):number|undefined{if(!values.length)return undefined;const sorted=[...values].sort((a,b)=>a-b);const m=Math.floor(sorted.length/2);return sorted.length%2?sorted[m]:((sorted[m-1]!+sorted[m]!)/2);}

export function listingConversionMarketSegmentBaseKey(property: Pick<Property,"propertyType"|"rooms"|"areaM2"|"complex">):string|undefined {
 const propertyType=String(property.propertyType??"").trim().toLowerCase();
 if(!propertyType||propertyType==="unknown")return undefined;
 const roomsBand=property.rooms===undefined?"rooms-unknown":`rooms-${property.rooms}`;
 const area=property.areaM2===undefined?undefined:Number(property.areaM2);
 const areaBand=area===undefined?"area-unknown":area<35?"area-under-35":area<50?"area-35-49":area<70?"area-50-69":area<90?"area-70-89":"area-90-plus";
 return [propertyType,roomsBand,areaBand,property.complex?.trim().toLowerCase()||"complex-unknown"].join("|");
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
 return {listingId:input.listingId,contentVersionId:input.content.id,titleLength:input.content.title.length,titleTokenCount:titleTokens.length,descriptionLength:input.content.description.length,descriptionTokenCount:descriptionTokens.length,semanticTokenCount:uniqueSemantic.size,descriptionParagraphs:paragraphs.length,hasCta,hasHook,hasStructure,hasNumericTitleDetail,hasLocationSignal,mediaCount:media.length,coverStrong:featureFlags.COVER_STRONG??false,photoCountHigh:featureFlags.PHOTO_COUNT_HIGH??false,...(response===undefined?{}:{medianFirstResponseSeconds:response}),...(marketSegmentBaseKey?{marketSegmentBaseKey}:{}),...(pricePerM2!==undefined&&Number.isFinite(pricePerM2)&&pricePerM2>0?{pricePerM2Kopecks:pricePerM2}:{}),featureFlags,source:"observed"};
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

function latestObservationPerListing(observations:readonly ListingConversionObservation[]):ListingConversionObservation[]{
 const latestByListing=new Map<string,ListingConversionObservation>();
 for(const observation of observations){const previous=latestByListing.get(observation.listingId);if(!previous||observation.capturedAt>previous.capturedAt)latestByListing.set(observation.listingId,observation);}
 return [...latestByListing.values()];
}

export function compareConversionFeatures(observations:readonly ListingConversionObservation[],minListingsPerArm=10):ConversionFeatureSignal[]{
 // A listing is one independent unit. Match only within comparable property
 // segments, then compare feature rates inside those strata.
 const comparable=latestObservationPerListing(observations);
 const priceByBase=new Map<string,number[]>();
 for(const row of comparable){const base=row.features.marketSegmentBaseKey,price=row.features.pricePerM2Kopecks;if(base&&price!==undefined){const values=priceByBase.get(base)??[];values.push(price);priceByBase.set(base,values);}}
 const medianPriceByBase=new Map([...priceByBase].map(([key,values])=>[key,median(values)!]));
 const segmentOf=(row:ListingConversionObservation):string|undefined=>{
  const base=row.features.marketSegmentBaseKey,price=row.features.pricePerM2Kopecks;
  if(!base||price===undefined)return undefined;
  const center=medianPriceByBase.get(base);
  if(center===undefined||center<=0)return undefined;
  const ratio=price/center;
  const priceBand=ratio<0.85?"price-below-market":ratio>1.15?"price-above-market":"price-near-market";
  return base+"|"+priceBand;
 };
 const signals:ConversionFeatureSignal[]=[],keys=Object.keys(comparable[0]?.features.featureFlags??{}) as ConversionFeatureKey[];
 for(const feature of keys){
  const known=comparable.filter(x=>x.features.featureFlags[feature]!==undefined&&x.performance.viewToContactRate!==undefined);
  const withFeature=known.filter(x=>x.features.featureFlags[feature]===true),withoutFeature=known.filter(x=>x.features.featureFlags[feature]===false);
  const enough=withFeature.length>=minListingsPerArm&&withoutFeature.length>=minListingsPerArm;
  const withRate=enough?withFeature.reduce((s,x)=>s+x.performance.viewToContactRate!,0)/withFeature.length:undefined;
  const withoutRate=enough?withoutFeature.reduce((s,x)=>s+x.performance.viewToContactRate!,0)/withoutFeature.length:undefined;
  const strata=new Map<string,{yes:ListingConversionObservation[];no:ListingConversionObservation[]}>();
  for(const row of known){const key=segmentOf(row);if(!key)continue;const group=strata.get(key)??{yes:[],no:[]};(row.features.featureFlags[feature]===true?group.yes:group.no).push(row);strata.set(key,group);}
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
   ...(withRate!==undefined&&withoutRate!==undefined?{delta:withRate-withoutRate}:{}),
   ...(matchedCohorts>0?{matchedCohorts,matchedListingsWithFeature,matchedListingsWithoutFeature,unmatchedListings:known.length-matchedListingsWithFeature-matchedListingsWithoutFeature}:{}),
   ...(adjustedEnough?{adjustedDelta:weightedDelta/totalWeight}:{}),
   evidence:enough?"OBSERVATIONAL":"INSUFFICIENT_DATA",causalClaimAllowed:false,
  });
 }
 return signals.sort((a,b)=>Math.abs(b.adjustedDelta??b.delta??0)-Math.abs(a.adjustedDelta??a.delta??0));
}
export function compareConversionInteractions(observations:readonly ListingConversionObservation[],minListingsPerArm=10):ConversionInteractionSignal[]{
 const comparable=latestObservationPerListing(observations), keys=Object.keys(comparable[0]?.features.featureFlags??{}) as ConversionFeatureKey[], signals:ConversionInteractionSignal[]=[];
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
