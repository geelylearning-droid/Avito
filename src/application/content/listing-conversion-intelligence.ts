import type { ContentVersion, LeadEvent, PlatformMetricWindow } from "../../domain/model.js";
import type { VerifiedPropertyFact } from "./content-engine.js";
import { recommendCover, type ListingMediaCandidate } from "./cover-intelligence.js";

export type ConversionFeatureKey = "TITLE_HAS_NUMERIC_DETAIL" | "TITLE_HAS_LOCATION_SIGNAL" | "DESCRIPTION_HAS_CTA" | "DESCRIPTION_HAS_HOOK" | "DESCRIPTION_HAS_STRUCTURE" | "SEMANTIC_DIVERSITY_HIGH" | "VERIFIED_FACT_COVERAGE_HIGH" | "COVER_STRONG" | "PHOTO_COUNT_HIGH" | "FAST_RESPONSE";
export interface ListingConversionFeatures { listingId:string; contentVersionId:string; titleLength:number; titleTokenCount:number; descriptionLength:number; descriptionTokenCount:number; semanticTokenCount:number; descriptionParagraphs:number; hasCta:boolean; hasHook:boolean; hasStructure:boolean; hasNumericTitleDetail:boolean; hasLocationSignal:boolean; mediaCount:number; coverStrong:boolean; photoCountHigh:boolean; medianFirstResponseSeconds?:number; featureFlags:Record<ConversionFeatureKey,boolean|undefined>; source:"observed"; }
export interface ListingConversionPerformance { impressions?:number; views?:number; contacts?:number; viewToContactRate?:number; firstResponseSecondsMedian?:number; source:"avito+crm"; }
export interface ListingConversionObservation { listingId:string; capturedAt:string; features:ListingConversionFeatures; performance:ListingConversionPerformance; evidence:"OBSERVATIONAL"|"INSUFFICIENT_DATA"; }
export interface ConversionFeatureSignal { feature:ConversionFeatureKey; listingsWithFeature:number; listingsWithoutFeature:number; withRate?:number; withoutRate?:number; delta?:number; evidence:"OBSERVATIONAL"|"INSUFFICIENT_DATA"; causalClaimAllowed:false; }
export interface ConversionInteractionSignal { features:[ConversionFeatureKey,ConversionFeatureKey]; listingsWithInteraction:number; listingsWithoutInteraction:number; withRate?:number; withoutRate?:number; delta?:number; evidence:"OBSERVATIONAL"|"INSUFFICIENT_DATA"; causalClaimAllowed:false; }
const STOP_WORDS=new Set(["и","в","во","на","с","со","из","для","по","к","у","от","до","не","за","под","над","это","как","что","или","а","но","же","дом","квартира","квартиру","продается"]);
function tokens(text:string):string[]{return text.toLowerCase().replace(/[^a-zа-яё0-9]+/gi," ").split(/\s+/).map(x=>x.trim()).filter(x=>x.length>=3&&!STOP_WORDS.has(x));}
function median(values:readonly number[]):number|undefined{if(!values.length)return undefined;const sorted=[...values].sort((a,b)=>a-b);const m=Math.floor(sorted.length/2);return sorted.length%2?sorted[m]:((sorted[m-1]!+sorted[m]!)/2);}

export function extractListingConversionFeatures(input:{listingId:string;content:ContentVersion;facts?:readonly VerifiedPropertyFact[];media?:readonly ListingMediaCandidate[];leads?:readonly LeadEvent[]}):ListingConversionFeatures{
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
 return {listingId:input.listingId,contentVersionId:input.content.id,titleLength:input.content.title.length,titleTokenCount:titleTokens.length,descriptionLength:input.content.description.length,descriptionTokenCount:descriptionTokens.length,semanticTokenCount:uniqueSemantic.size,descriptionParagraphs:paragraphs.length,hasCta,hasHook,hasStructure,hasNumericTitleDetail,hasLocationSignal,mediaCount:media.length,coverStrong:featureFlags.COVER_STRONG??false,photoCountHigh:featureFlags.PHOTO_COUNT_HIGH??false,...(response===undefined?{}:{medianFirstResponseSeconds:response}),featureFlags,source:"observed"};
}

export function buildListingConversionObservation(input:{listingId:string;content:ContentVersion;facts?:readonly VerifiedPropertyFact[];media?:readonly ListingMediaCandidate[];leads?:readonly LeadEvent[];windows:readonly PlatformMetricWindow[];capturedAt:string}):ListingConversionObservation{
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

export function compareConversionFeatures(observations:readonly ListingConversionObservation[],minListingsPerArm=3):ConversionFeatureSignal[]{
 // Each listing is one independent observational unit. Historical content versions
 // are useful for longitudinal experiments, but must not inflate cross-sectional
 // arm sizes or make a frequently edited listing count as several listings.
 const comparable=latestObservationPerListing(observations);
 const signals:ConversionFeatureSignal[]=[],keys=Object.keys(comparable[0]?.features.featureFlags??{}) as ConversionFeatureKey[];
 for(const feature of keys){const known=comparable.filter(x=>x.features.featureFlags[feature]!==undefined&&x.performance.viewToContactRate!==undefined),withFeature=known.filter(x=>x.features.featureFlags[feature]===true),withoutFeature=known.filter(x=>x.features.featureFlags[feature]===false),enough=withFeature.length>=minListingsPerArm&&withoutFeature.length>=minListingsPerArm;const withRate=enough?withFeature.reduce((s,x)=>s+x.performance.viewToContactRate!,0)/withFeature.length:undefined;const withoutRate=enough?withoutFeature.reduce((s,x)=>s+x.performance.viewToContactRate!,0)/withoutFeature.length:undefined;signals.push({feature,listingsWithFeature:withFeature.length,listingsWithoutFeature:withoutFeature.length,...(withRate===undefined?{}:{withRate}),...(withoutRate===undefined?{}:{withoutRate}),...(withRate!==undefined&&withoutRate!==undefined?{delta:withRate-withoutRate}:{}),evidence:enough?"OBSERVATIONAL":"INSUFFICIENT_DATA",causalClaimAllowed:false});}
 return signals.sort((a,b)=>Math.abs(b.delta??0)-Math.abs(a.delta??0));
}
export function compareConversionInteractions(observations:readonly ListingConversionObservation[],minListingsPerArm=3):ConversionInteractionSignal[]{
 const comparable=latestObservationPerListing(observations), keys=Object.keys(comparable[0]?.features.featureFlags??{}) as ConversionFeatureKey[], signals:ConversionInteractionSignal[]=[];
 for(let i=0;i<keys.length;i++){for(let j=i+1;j<keys.length;j++){const pair:[ConversionFeatureKey,ConversionFeatureKey]=[keys[i]!,keys[j]!];const known=comparable.filter(x=>x.features.featureFlags[pair[0]]!==undefined&&x.features.featureFlags[pair[1]]!==undefined&&x.performance.viewToContactRate!==undefined);const withInteraction=known.filter(x=>x.features.featureFlags[pair[0]]===true&&x.features.featureFlags[pair[1]]===true);const withoutInteraction=known.filter(x=>!(x.features.featureFlags[pair[0]]===true&&x.features.featureFlags[pair[1]]===true));const enough=withInteraction.length>=minListingsPerArm&&withoutInteraction.length>=minListingsPerArm;const withRate=enough?withInteraction.reduce((s,x)=>s+x.performance.viewToContactRate!,0)/withInteraction.length:undefined;const withoutRate=enough?withoutInteraction.reduce((s,x)=>s+x.performance.viewToContactRate!,0)/withoutInteraction.length:undefined;signals.push({features:pair,listingsWithInteraction:withInteraction.length,listingsWithoutInteraction:withoutInteraction.length,...(withRate===undefined?{}:{withRate}),...(withoutRate===undefined?{}:{withoutRate}),...(withRate!==undefined&&withoutRate!==undefined?{delta:withRate-withoutRate}:{}),evidence:enough?"OBSERVATIONAL":"INSUFFICIENT_DATA",causalClaimAllowed:false});}}
 return signals.sort((a,b)=>Math.abs(b.delta??0)-Math.abs(a.delta??0));
}

export interface ConversionHypothesis { key:string; target:"VIEW_TO_CONTACT"; evidence:"OBSERVATIONAL_HYPOTHESIS"; statement:string; delta:number; sampleSize:number; confidence:"LOW"|"MEDIUM"; executable:false; causalClaimAllowed:false; }

export function buildConversionHypotheses(signals:readonly ConversionFeatureSignal[],minSampleSize=5,minAbsoluteDelta=0.01):ConversionHypothesis[]{
 return signals.filter(x=>x.evidence==="OBSERVATIONAL"&&x.delta!==undefined&&Math.abs(x.delta)>=minAbsoluteDelta&&x.listingsWithFeature+x.listingsWithoutFeature>=minSampleSize).slice(0,20).map((x)=>({key:"feature:"+x.feature,target:"VIEW_TO_CONTACT",evidence:"OBSERVATIONAL_HYPOTHESIS",statement:x.delta!>0?x.feature+" is associated with higher view-to-contact conversion":"absence of "+x.feature+" is associated with higher view-to-contact conversion",delta:x.delta!,sampleSize:x.listingsWithFeature+x.listingsWithoutFeature,confidence:Math.min(x.listingsWithFeature,x.listingsWithoutFeature)>=10?"MEDIUM":"LOW",executable:false,causalClaimAllowed:false}));
}
