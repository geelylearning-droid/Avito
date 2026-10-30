import type { ContentVersion, LeadEvent, PlatformMetricWindow } from "../../domain/model.js";
import { recommendCover, type ListingMediaCandidate } from "./cover-intelligence.js";

export type ConversionFeatureKey = "TITLE_HAS_NUMERIC_DETAIL" | "TITLE_HAS_LOCATION_SIGNAL" | "DESCRIPTION_HAS_CTA" | "DESCRIPTION_HAS_HOOK" | "DESCRIPTION_HAS_STRUCTURE" | "SEMANTIC_DIVERSITY_HIGH" | "COVER_STRONG" | "PHOTO_COUNT_HIGH" | "FAST_RESPONSE";
export interface ListingConversionFeatures { listingId:string; contentVersionId:string; titleLength:number; titleTokenCount:number; descriptionLength:number; descriptionTokenCount:number; semanticTokenCount:number; descriptionParagraphs:number; hasCta:boolean; hasHook:boolean; hasStructure:boolean; hasNumericTitleDetail:boolean; hasLocationSignal:boolean; mediaCount:number; coverStrong:boolean; photoCountHigh:boolean; medianFirstResponseSeconds?:number; featureFlags:Record<ConversionFeatureKey,boolean|undefined>; source:"observed"; }
export interface ListingConversionPerformance { impressions?:number; views?:number; contacts?:number; viewToContactRate?:number; firstResponseSecondsMedian?:number; source:"avito+crm"; }
export interface ListingConversionObservation { listingId:string; capturedAt:string; features:ListingConversionFeatures; performance:ListingConversionPerformance; evidence:"OBSERVATIONAL"|"INSUFFICIENT_DATA"; }
export interface ConversionFeatureSignal { feature:ConversionFeatureKey; listingsWithFeature:number; listingsWithoutFeature:number; withRate?:number; withoutRate?:number; delta?:number; evidence:"OBSERVATIONAL"|"INSUFFICIENT_DATA"; causalClaimAllowed:false; }
const STOP_WORDS=new Set(["и","в","во","на","с","со","из","для","по","к","у","от","до","не","за","под","над","это","как","что","или","а","но","же","дом","квартира","квартиру","продается"]);
function tokens(text:string):string[]{return text.toLowerCase().replace(/[^a-zа-яё0-9]+/gi," ").split(/\s+/).map(x=>x.trim()).filter(x=>x.length>=3&&!STOP_WORDS.has(x));}
function median(values:readonly number[]):number|undefined{if(!values.length)return undefined;const sorted=[...values].sort((a,b)=>a-b);const m=Math.floor(sorted.length/2);return sorted.length%2?sorted[m]:((sorted[m-1]!+sorted[m]!)/2);}

export function extractListingConversionFeatures(input:{listingId:string;content:ContentVersion;media?:readonly ListingMediaCandidate[];leads?:readonly LeadEvent[]}):ListingConversionFeatures{
 const titleTokens=tokens(input.content.title), descriptionTokens=tokens(input.content.description), uniqueSemantic=new Set([...titleTokens,...descriptionTokens]);
 const paragraphs=input.content.description.split(/\n{2,}|\n(?=[A-ZА-ЯЁ][^\n]{0,50}:)/u).map(x=>x.trim()).filter(Boolean);
 const normalized=input.content.description.toLowerCase();
 const hasCta=/(?:звон|пишите|напишите|свяж|узнайте|запишитесь|оставьте заявку|покажем|покажу)/i.test(normalized);
 const firstSentence=input.content.description.split(/[.!?\n]/).map(x=>x.trim()).find(Boolean)??"";
 const hasHook=firstSentence.length>=25&&/(?:идеал|редк|вид|террас|панорам|премиум|готов|сроч|выгод|инвест|простор|светл|центр|первая линия)/i.test(firstSentence);
 const hasStructure=paragraphs.length>=3||/(?:^|\n)(?:планировка|преимущества|инфраструктура|о доме|рядом|условия|важно)\s*:/im.test(input.content.description);
 const hasNumericTitleDetail=/\d+(?:[.,]\d+)?\s*(?:м²|м2|комн|комнат|этаж|млн|тыс)/i.test(input.content.title);
 const hasLocationSignal=/(?:район|центр|метро|улиц|просп|шоссе|мкр|микрорайон|жк\b|комплекс|набережн)/i.test(input.content.title+" "+input.content.description);
 const media=input.media??[], cover=recommendCover(media), currentCover=media.slice().sort((a,b)=>a.position-b.position)[0], photoCount=media.filter(x=>x.kind==="PHOTO").length;
 const coverScore=currentCover?((currentCover.qualityScore??.5)*.4+(currentCover.attractivenessScore??.5)*.35+(currentCover.informationScore??.5)*.25):0;
 const response=median((input.leads??[]).filter(x=>x.listingId===input.listingId&&x.stage==="CONTACT"&&x.firstResponseSeconds!==undefined&&Number.isFinite(x.firstResponseSeconds)).map(x=>x.firstResponseSeconds!));
 const featureFlags:Record<ConversionFeatureKey,boolean|undefined>={TITLE_HAS_NUMERIC_DETAIL:hasNumericTitleDetail,TITLE_HAS_LOCATION_SIGNAL:/(?:район|центр|метро|улиц|просп|шоссе|мкр|жк\b|комплекс)/i.test(input.content.title),DESCRIPTION_HAS_CTA:hasCta,DESCRIPTION_HAS_HOOK:hasHook,DESCRIPTION_HAS_STRUCTURE:hasStructure,SEMANTIC_DIVERSITY_HIGH:uniqueSemantic.size>=18,COVER_STRONG:currentCover===undefined?undefined:currentCover.id===cover.currentCoverId&&!cover.shouldChange&&coverScore>=.65,PHOTO_COUNT_HIGH:photoCount>=8,FAST_RESPONSE:response!==undefined&&response<=300};
 return {listingId:input.listingId,contentVersionId:input.content.id,titleLength:input.content.title.length,titleTokenCount:titleTokens.length,descriptionLength:input.content.description.length,descriptionTokenCount:descriptionTokens.length,semanticTokenCount:uniqueSemantic.size,descriptionParagraphs:paragraphs.length,hasCta,hasHook,hasStructure,hasNumericTitleDetail,hasLocationSignal,mediaCount:media.length,coverStrong:featureFlags.COVER_STRONG??false,photoCountHigh:featureFlags.PHOTO_COUNT_HIGH??false,...(response===undefined?{}:{medianFirstResponseSeconds:response}),featureFlags,source:"observed"};
}

export function buildListingConversionObservation(input:{listingId:string;content:ContentVersion;media?:readonly ListingMediaCandidate[];leads?:readonly LeadEvent[];windows:readonly PlatformMetricWindow[];capturedAt:string}):ListingConversionObservation{
 const features=extractListingConversionFeatures(input), rows=input.windows.filter(x=>x.listingId===input.listingId&&x.source==="avito"), impressions=rows.reduce((s,x)=>s+(x.impressions??0),0), views=rows.reduce((s,x)=>s+(x.views??0),0), contacts=rows.reduce((s,x)=>s+(x.contacts??0),0);
 const performance:ListingConversionPerformance={...(rows.some(x=>x.impressions!==undefined)?{impressions}:{}),...(rows.some(x=>x.views!==undefined)?{views}:{}),...(rows.some(x=>x.contacts!==undefined)?{contacts}:{}),...(views>0&&rows.some(x=>x.contacts!==undefined)?{viewToContactRate:contacts/views}:{}),...(features.medianFirstResponseSeconds===undefined?{}:{firstResponseSecondsMedian:features.medianFirstResponseSeconds}),source:"avito+crm"};
 return {listingId:input.listingId,capturedAt:input.capturedAt,features,performance,evidence:performance.viewToContactRate===undefined?"INSUFFICIENT_DATA":"OBSERVATIONAL"};
}

export function compareConversionFeatures(observations:readonly ListingConversionObservation[],minListingsPerArm=3):ConversionFeatureSignal[]{
 const latestByListingAndContent=new Map<string,ListingConversionObservation>();
 for(const observation of observations){const key=observation.listingId+"|"+observation.features.contentVersionId;const previous=latestByListingAndContent.get(key);if(!previous||observation.capturedAt>previous.capturedAt)latestByListingAndContent.set(key,observation);}
 const comparable=[...latestByListingAndContent.values()];
 const signals:ConversionFeatureSignal[]=[],keys=Object.keys(comparable[0]?.features.featureFlags??{}) as ConversionFeatureKey[];
 for(const feature of keys){const known=comparable.filter(x=>x.features.featureFlags[feature]!==undefined&&x.performance.viewToContactRate!==undefined),withFeature=known.filter(x=>x.features.featureFlags[feature]===true),withoutFeature=known.filter(x=>x.features.featureFlags[feature]===false),enough=withFeature.length>=minListingsPerArm&&withoutFeature.length>=minListingsPerArm;const withRate=enough?withFeature.reduce((s,x)=>s+x.performance.viewToContactRate!,0)/withFeature.length:undefined;const withoutRate=enough?withoutFeature.reduce((s,x)=>s+x.performance.viewToContactRate!,0)/withoutFeature.length:undefined;signals.push({feature,listingsWithFeature:withFeature.length,listingsWithoutFeature:withoutFeature.length,...(withRate===undefined?{}:{withRate}),...(withoutRate===undefined?{}:{withoutRate}),...(withRate!==undefined&&withoutRate!==undefined?{delta:withRate-withoutRate}:{}),evidence:enough?"OBSERVATIONAL":"INSUFFICIENT_DATA",causalClaimAllowed:false});}
 return signals.sort((a,b)=>Math.abs(b.delta??0)-Math.abs(a.delta??0));
}