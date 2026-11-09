import type { DescriptionExperimentPlan } from "./description-experiment.js";
export type DescriptionMetricSource = "SYNTHETIC" | "MANUAL_VERIFIED" | "AVITO_API";
export function isDescriptionMetricSource(value: unknown): value is DescriptionMetricSource {
 return value === "SYNTHETIC" || value === "MANUAL_VERIFIED" || value === "AVITO_API";
}
export interface DescriptionExperimentActivation { listingId:string; arm:"CONTROL"|"VARIANT"; contentVersionId:string; assignedAt:string; endsAt:string|null }
export interface DescriptionExperimentMetricSnapshot {
 listingId:string; arm:"CONTROL"|"VARIANT"; contentVersionId:string; windowFrom:string; windowTo:string; capturedAt:string;
 source:DescriptionMetricSource; sourceReference:string|null; complete:boolean; views:number; contacts:number;
 /** Null means CRM qualification data is not available, not zero. */
 qualifiedLeads:number|null;
}
export interface DescriptionExperimentEvaluation {
 status:"NOT_EVALUABLE"|"OBSERVATION_ONLY"; causalConclusion:"NOT_ESTABLISHED"; primaryMetric:"VIEW_TO_CONTACT_RATE";
 control:{listings:number;views:number;contacts:number;rate:number|null;qualifiedLeads:number|null};
 variant:{listings:number;views:number;contacts:number;rate:number|null;qualifiedLeads:number|null};
 matchedPairs:number; meanPairedLiftPercentagePoints:number|null; medianPairedLiftPercentagePoints:number|null; limitations:string[];
}
const DAY=86400000, validCount=(n:number)=>Number.isSafeInteger(n)&&n>=0, date=(s:string)=>Date.parse(s);
const median=(v:number[])=>{if(!v.length)return null;const a=[...v].sort((x,y)=>x-y),m=Math.floor(a.length/2);return a.length%2?a[m]!:(a[m-1]!+a[m]!)/2;};
function aggregate(rows:DescriptionExperimentMetricSnapshot[]){
 const views=rows.reduce((s,x)=>s+x.views,0),contacts=rows.reduce((s,x)=>s+x.contacts,0);
 const crmComplete=rows.length>0&&rows.every(x=>x.qualifiedLeads!==null);
 return {listings:rows.length,views,contacts,rate:views>0?contacts/views:null,qualifiedLeads:crmComplete?rows.reduce((s,x)=>s+(x.qualifiedLeads??0),0):null};
}
/** Descriptive matched-pair evaluator. It never declares a winner or causal lift. */
export function evaluateDescriptionExperiment(plan:DescriptionExperimentPlan,activations:readonly DescriptionExperimentActivation[],snapshots:readonly DescriptionExperimentMetricSnapshot[],experimentStatus:"PLANNED"|"RUNNING"|"CONTAMINATED"|"CLOSED",events:readonly {eventType:string}[]=[]):DescriptionExperimentEvaluation{
 const limitations=[
  "Сравнивается конверсия просмотров в контакты (контакты / просмотры); это разные стадии воронки.",
  "Сравнение описательное: внутренняя запись версии не доказывает, что площадка фактически показывала именно эту версию.",
  "Квалифицированные лиды остаются неизвестными без полного авторитетного CRM-покрытия; контакты не подменяют квалифицированные лиды.",
  "Сопоставимые окна не устраняют сезонность, различия спроса, поисковую позицию и другие внешние факторы.",
  "Изменения цены, фото, продвижения, доступности, заголовка или других условий загрязняют период эксперимента.",
  "Результат не доказывает рост сделок, маржи, ROMI или эффективность конкретных поисковых фраз."
 ];
 const empty=():DescriptionExperimentEvaluation=>({status:"NOT_EVALUABLE",causalConclusion:"NOT_ESTABLISHED",primaryMetric:"VIEW_TO_CONTACT_RATE",control:aggregate([]),variant:aggregate([]),matchedPairs:0,meanPairedLiftPercentagePoints:null,medianPairedLiftPercentagePoints:null,limitations});
 if(plan.status!=="READY"||plan.matchedPairs<10||experimentStatus!=="CLOSED"||events.some(x=>x.eventType==="CONFOUNDER_CHANGED")||snapshots.length!==plan.assignments.length||activations.length!==plan.assignments.length)return empty();
 const assignments=new Map(plan.assignments.map(x=>[x.listingId,x])),active=new Map<string,DescriptionExperimentActivation>(),data=new Map<string,DescriptionExperimentMetricSnapshot>();
 for(const x of activations){if(active.has(x.listingId))return empty();active.set(x.listingId,x);}
 for(const x of snapshots){if(data.has(x.listingId))return empty();data.set(x.listingId,x);}
 if(assignments.size!==plan.assignments.length)return empty();
 const windows=new Set<string>();
 for(const a of plan.assignments){
  const activation=active.get(a.listingId),s=data.get(a.listingId);
  if(!activation||!s||activation.arm!==a.arm||s.arm!==a.arm||activation.contentVersionId!==a.contentVersionId||s.contentVersionId!==a.contentVersionId||
   !s.complete||s.source==="SYNTHETIC"||!s.sourceReference?.trim()||!Number.isFinite(date(activation.assignedAt))||
   !Number.isFinite(date(s.windowFrom))||!Number.isFinite(date(s.windowTo))||!Number.isFinite(date(s.capturedAt))||
   date(s.windowFrom)<date(activation.assignedAt)||date(s.windowTo)-date(s.windowFrom)<7*DAY||
   (activation.endsAt!==null&&(!Number.isFinite(date(activation.endsAt))||date(s.windowTo)>date(activation.endsAt)))||
   !validCount(s.views)||!validCount(s.contacts)||s.contacts>s.views||
   (s.qualifiedLeads!==null&&(!validCount(s.qualifiedLeads)||s.qualifiedLeads>s.contacts)))return empty();
  windows.add(JSON.stringify([s.windowFrom,s.windowTo]));
 }
 if(windows.size!==1)return empty();
 const controlRows=snapshots.filter(x=>x.arm==="CONTROL"),variantRows=snapshots.filter(x=>x.arm==="VARIANT");
 const control=aggregate(controlRows),variant=aggregate(variantRows);
 if(control.listings!==plan.controlListings||variant.listings!==plan.variantListings||!control.views||!variant.views)return empty();
 const pairs=new Map<string,{control?:DescriptionExperimentMetricSnapshot;variant?:DescriptionExperimentMetricSnapshot}>();
 for(const a of plan.assignments){const p=pairs.get(a.pairId)??{};p[a.arm==="CONTROL"?"control":"variant"]=data.get(a.listingId)!;pairs.set(a.pairId,p);}
 const deltas:number[]=[];
 for(const p of pairs.values()){if(!p.control||!p.variant||!p.control.views||!p.variant.views)return empty();deltas.push((p.variant.contacts/p.variant.views-p.control.contacts/p.control.views)*100);}
 if(deltas.length!==plan.matchedPairs)return empty();
 limitations.push("10 пар — операционный минимум плана, а не подтверждение статистической мощности; p-value и победитель не рассчитываются.");
 limitations.push("MANUAL_VERIFIED и AVITO_API принимаются как переданные снимки с sourceReference; независимая аутентификация источника не выполняется.");
 return {status:"OBSERVATION_ONLY",causalConclusion:"NOT_ESTABLISHED",primaryMetric:"VIEW_TO_CONTACT_RATE",control,variant,matchedPairs:deltas.length,
  meanPairedLiftPercentagePoints:deltas.reduce((s,x)=>s+x,0)/deltas.length,medianPairedLiftPercentagePoints:median(deltas),limitations};
}
