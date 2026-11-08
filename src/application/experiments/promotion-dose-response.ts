import { randomUUID } from "node:crypto";
import type { ISODateTime, MoneyKopecks, UUID } from "../../domain/model.js";
import { LEAD_TO_DEAL_MATURATION_DAYS } from "../../domain/financial-policy.js";

export type PromotionDoseArm = "CONTROL" | "LOW" | "MEDIUM" | "HIGH";
const ARMS: PromotionDoseArm[] = ["CONTROL","LOW","MEDIUM","HIGH"];
// Conservative one-sided Student-t critical value for six simultaneous gates
// (three adjacent dose increments x impressions and margin), Bonferroni familywise
// alpha=0.05/6, at the minimum sample (10 listings per arm, df >= 9).
// 2.934 is the df=9 critical value; reusing it for larger samples is conservative.
const BONFERRONI_T_CRITICAL = 2.934;
export const PROMOTION_DOSE_FINANCIAL_MATURATION_DAYS = LEAD_TO_DEAL_MATURATION_DAYS;
export const PROMOTION_DOSE_RETRY_GRACE_DAYS = 30;

export interface PromotionDoseAssignment { experimentId: UUID; listingId: UUID; arm: PromotionDoseArm; targetSpendKopecks: MoneyKopecks; assignedAt: ISODateTime; }
export interface PromotionDoseObservation { listingId: UUID; arm: PromotionDoseArm; spendKopecks: MoneyKopecks; impressions: number; marginKopecks: MoneyKopecks; observedAt: ISODateTime; }
export interface PromotionDoseExperiment {
  id: UUID; decisionId: UUID; scopeKey?: string; assignments: PromotionDoseAssignment[];
  measurementWindow:{startsAt:ISODateTime;endsAt:ISODateTime}; createdAt:ISODateTime;
  minimumListingsPerArm:number; status:"PLANNED"|"RUNNING"|"INSUFFICIENT_DATA"|"VALIDATED"|"REJECTED";
}
export interface CausalDoseSegment {
  fromSpendKopecks:number; toSpendKopecks:number; incrementalSpendKopecks:number;
  incrementalImpressions:number; impressionsPerRuble:number; impressionsLowerBound?:number;
  incrementalMarginKopecks:number; marginPerRuble:number;
  incrementalMarginLowerBoundKopecks?:number; incrementalMarginUpperBoundKopecks?:number;
  economicallyPositive?:boolean;
}
export interface CausalDoseResponseCurve {
  experimentId:UUID; scopeKey?: string; measurementWindow?:{startsAt:ISODateTime;endsAt:ISODateTime}; validatedAt?: ISODateTime; staleAfter?: ISODateTime; status:"INSUFFICIENT_DATA"|"VALIDATED"|"REJECTED";
  confidence:"INSUFFICIENT_DATA"|"MEDIUM"|"HIGH"; segments:CausalDoseSegment[];
  arms:Record<PromotionDoseArm,{listings:number;meanSpendKopecks:number;meanImpressions:number;meanMarginKopecks:number;impressionVariance?:number;marginVariance?:number}>;
  diminishingReturns:boolean; causalEligible:boolean; limitations:string[];
}
function mean(v:number[]):number{return v.length?v.reduce((a,b)=>a+b,0)/v.length:0}
function score(experimentId:string,listingId:string):number{let h=0;for(const c of experimentId+":"+listingId)h=(h*31+c.charCodeAt(0))>>>0;return h}
function assignBalanced(experimentId:string,listingIds:readonly UUID[]):Map<UUID,PromotionDoseArm>{const ordered=[...listingIds].sort((a,b)=>score(experimentId,a)-score(experimentId,b)||a.localeCompare(b));const result=new Map<UUID,PromotionDoseArm>();ordered.forEach((listingId,index)=>result.set(listingId,ARMS[index%ARMS.length]!));return result}
export function buildPromotionDoseExperiment(input:{decisionId:UUID;listingIds:readonly UUID[];targetSpendsKopecks:Record<PromotionDoseArm,MoneyKopecks>;startsAt:ISODateTime;endsAt:ISODateTime;createdAt:ISODateTime;scopeKey?:string;minimumListingsPerArm?:number}):PromotionDoseExperiment{
  const min=input.minimumListingsPerArm??10;if(!Number.isSafeInteger(min)||min<10)throw new Error("minimumListingsPerArm must be at least 10");
  if(input.endsAt<=input.startsAt)throw new Error("Dose experiment end must be after start");
  if(new Set(input.listingIds).size!==input.listingIds.length||input.listingIds.length<min*4)throw new Error("Dose experiment requires unique listings and enough units for every arm");
  for(const arm of ARMS){const s=input.targetSpendsKopecks[arm];if(!Number.isSafeInteger(s)||s<0)throw new Error("Dose target spend must be a non-negative safe integer")}
  if (!(input.targetSpendsKopecks.CONTROL < input.targetSpendsKopecks.LOW && input.targetSpendsKopecks.LOW < input.targetSpendsKopecks.MEDIUM && input.targetSpendsKopecks.MEDIUM < input.targetSpendsKopecks.HIGH)) {
    throw new Error("Dose target spends must be strictly increasing");
  }
  const id=randomUUID();
  const armByListing=assignBalanced(id,input.listingIds);
  const assignments=input.listingIds.map(listingId=>{const arm=armByListing.get(listingId)!;return{experimentId:id,listingId,arm,targetSpendKopecks:input.targetSpendsKopecks[arm],assignedAt:input.createdAt}});
  return {id,decisionId:input.decisionId,scopeKey:input.scopeKey,assignments,measurementWindow:{startsAt:input.startsAt,endsAt:input.endsAt},createdAt:input.createdAt,minimumListingsPerArm:min,status:"PLANNED"};
}
function aggregate(e:PromotionDoseExperiment,obs:readonly PromotionDoseObservation[],arm:PromotionDoseArm){
 const allowed=new Set(e.assignments.filter(a=>a.arm===arm).map(a=>a.listingId));const m=new Map<string,{s:number;i:number;ma:number;observedAt:string}>();
 for(const o of obs){if(o.arm!==arm||!allowed.has(o.listingId)||o.observedAt<e.measurementWindow.startsAt||o.observedAt>e.measurementWindow.endsAt)continue;if(!Number.isSafeInteger(o.spendKopecks)||o.spendKopecks<0||!Number.isFinite(o.impressions)||o.impressions<0||!Number.isFinite(o.marginKopecks))continue;const previous=m.get(o.listingId);if(!previous||o.observedAt>previous.observedAt)m.set(o.listingId,{s:o.spendKopecks,i:o.impressions,ma:o.marginKopecks,observedAt:o.observedAt})}
 const v=[...m.values()];const impressions=v.map(x=>x.i);const meanImpressions=mean(impressions);const impressionVariance=impressions.length>1?impressions.reduce((s,x)=>s+(x-meanImpressions)**2,0)/(impressions.length-1):0;const margins=v.map(x=>x.ma);const meanMarginKopecks=mean(margins);const marginVariance=margins.length>1?margins.reduce((s,x)=>s+(x-meanMarginKopecks)**2,0)/(margins.length-1):0;return{listings:v.length,meanSpendKopecks:mean(v.map(x=>x.s)),meanImpressions,meanMarginKopecks,impressionVariance,marginVariance};
}
export function evaluatePromotionDoseExperiment(e:PromotionDoseExperiment,obs:readonly PromotionDoseObservation[],now:ISODateTime):CausalDoseResponseCurve{
 const startMs=Date.parse(e.measurementWindow.startsAt),endMs=Date.parse(e.measurementWindow.endsAt),nowMs=Date.parse(now);
 if(!Number.isFinite(startMs)||!Number.isFinite(endMs)||!Number.isFinite(nowMs)||endMs<=startMs)return{experimentId:e.id,scopeKey:e.scopeKey,status:"REJECTED",confidence:"HIGH",segments:[],arms:Object.fromEntries(ARMS.map(a=>[a,{listings:0,meanSpendKopecks:0,meanImpressions:0,meanMarginKopecks:0,impressionVariance:0,marginVariance:0}])) as CausalDoseResponseCurve["arms"],diminishingReturns:false,causalEligible:false,limitations:["Некорректная временная граница dose experiment"]};
 const assignmentByListing=new Map(e.assignments.map(a=>[a.listingId,a]));
 const contaminated=obs.some(o=>{
   const assignment=assignmentByListing.get(o.listingId);
   return !assignment||assignment.arm!==o.arm||o.spendKopecks!==assignment.targetSpendKopecks;
 });
 if(contaminated)return{experimentId:e.id,scopeKey:e.scopeKey,status:"REJECTED",confidence:"HIGH",segments:[],arms:Object.fromEntries(ARMS.map(a=>[a,{listings:0,meanSpendKopecks:0,meanImpressions:0,meanMarginKopecks:0,impressionVariance:0,marginVariance:0}])) as CausalDoseResponseCurve["arms"],diminishingReturns:false,causalEligible:false,limitations:["Обнаружено несоответствие фактической arm или spend рандомизированному назначению","Эксперимент считается contaminated и не может давать causal evidence"]};
 // Intermediate snapshots are useful for monitoring, but they are not comparable
 // final outcomes. Once the registered window has closed, every arm must be
 // evaluated from a snapshot captured exactly at the common end boundary.
 const evaluationObservations = nowMs >= endMs
   ? obs.filter((observation) => observation.observedAt === e.measurementWindow.endsAt)
   : obs;
 const arms=Object.fromEntries(ARMS.map(a=>[a,aggregate(e,evaluationObservations,a)])) as CausalDoseResponseCurve["arms"];
 if(ARMS.some(a=>arms[a].listings<e.minimumListingsPerArm))return{experimentId:e.id,scopeKey:e.scopeKey,status:"INSUFFICIENT_DATA",confidence:"INSUFFICIENT_DATA",segments:[],arms,diminishingReturns:false,causalEligible:false,limitations:["Недостаточно независимых объявлений в одной или нескольких dose-arm","Нужно отдельно проверять contamination и assignment integrity"]};
 const segments:CausalDoseSegment[]=[];
 for(let i=1;i<4;i++){const p=arms[ARMS[i-1]!]!,c=arms[ARMS[i]!]!,fromSpendKopecks=Math.round(p.meanSpendKopecks),toSpendKopecks=Math.round(c.meanSpendKopecks),ds=toSpendKopecks-fromSpendKopecks,di=c.meanImpressions-p.meanImpressions,dm=Math.round(c.meanMarginKopecks-p.meanMarginKopecks);if(ds<=0||di<0)return{experimentId:e.id,scopeKey:e.scopeKey,status:"REJECTED",confidence:"HIGH",segments:[],arms,diminishingReturns:false,causalEligible:false,limitations:["Фактические расходы dose-arm не образуют возрастающую шкалу"]};segments.push({fromSpendKopecks,toSpendKopecks,incrementalSpendKopecks:ds,incrementalImpressions:di,impressionsPerRuble:di/(ds/100),incrementalMarginKopecks:dm,marginPerRuble:dm/(ds/100)})}
 const expired=nowMs>=endMs;
 const evaluatedSegments=segments.map((s,i)=>{const a=arms[ARMS[i]!]!,b=arms[ARMS[i+1]!]!;const impressionSe=Math.sqrt((a.impressionVariance??0)/a.listings+(b.impressionVariance??0)/b.listings);const marginSe=Math.sqrt((a.marginVariance??0)/a.listings+(b.marginVariance??0)/b.listings);const impressionsLower=s.incrementalImpressions-BONFERRONI_T_CRITICAL*impressionSe;const marginLower=s.incrementalMarginKopecks-BONFERRONI_T_CRITICAL*marginSe;const marginUpper=s.incrementalMarginKopecks+BONFERRONI_T_CRITICAL*marginSe;return{...s,impressionsLowerBound:Math.max(0,impressionsLower),incrementalMarginLowerBoundKopecks:Math.floor(marginLower),incrementalMarginUpperBoundKopecks:Math.ceil(marginUpper),economicallyPositive:marginLower>s.incrementalSpendKopecks};});
 const statisticallyIdentified=evaluatedSegments.every((s)=>s.impressionsLowerBound>0&&Number.isSafeInteger(s.incrementalMarginLowerBoundKopecks)&&Number.isSafeInteger(s.incrementalMarginUpperBoundKopecks));
 const financiallyMature=nowMs>=endMs+PROMOTION_DOSE_FINANCIAL_MATURATION_DAYS*86_400_000;
 // A validated curve establishes causal response, not that every tested dose is profitable.
 // Profitability is decided independently for each adjacent tranche using its lower bound.
 const causalReady=financiallyMature&&statisticallyIdentified;
 const validatedAt=causalReady?now:undefined;
 const staleAfter=causalReady?new Date(Date.parse(now)+30*86_400_000).toISOString():undefined;
 return{experimentId:e.id,scopeKey:e.scopeKey,measurementWindow:e.measurementWindow,validatedAt,staleAfter,status:causalReady?"VALIDATED":financiallyMature?"REJECTED":"INSUFFICIENT_DATA",confidence:causalReady?"HIGH":financiallyMature?"MEDIUM":"INSUFFICIENT_DATA",segments:evaluatedSegments,arms,diminishingReturns:segments.slice(1).every((s,i)=>s.impressionsPerRuble<segments[i]!.impressionsPerRuble),causalEligible:causalReady,limitations:["Причинность относится только к рандомизированному dose-дизайну внутри scope","Для причинной идентификации используется консервативный Student-t порог с поправкой Bonferroni (2.934; df=9); экономика каждой ступени оценивается отдельно по нижней и верхней границам дополнительной маржи","Нельзя переносить curve на другой scope без нового эксперимента","Финансовая оценка закрывается только после 90-дневного окна созревания сделок","Listing является независимой единицей; contamination и assignment integrity проверяются до оценки"]};
}
