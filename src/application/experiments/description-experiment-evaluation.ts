import type { DescriptionExperimentPlan } from "./description-experiment.js";
export type DescriptionMetricSource = "SYNTHETIC" | "MANUAL_VERIFIED" | "AVITO_API";
export function isDescriptionMetricSource(value: unknown): value is DescriptionMetricSource {
 return value === "SYNTHETIC" || value === "MANUAL_VERIFIED" || value === "AVITO_API";
}
export interface DescriptionExperimentActivation { listingId:string; arm:"CONTROL"|"VARIANT"; contentVersionId:string; assignedAt:string; endsAt:string|null }
export interface DescriptionMetricSourceEvidence { artifactReference:string; artifactSha256:string; recordLocator?:string; artifactVerificationStatus?:"VERIFIED"|"MISSING"|"HASH_MISMATCH" }
export interface DescriptionMetricProvenanceAssessment { classification:"REFERENCE_ONLY"|"ARTIFACT_HASH_DECLARED"|"ARTIFACT_BYTES_VERIFIED"; snapshotCount:number; referenceOnlyCount:number; artifactHashDeclaredCount:number; artifactBytesVerifiedCount:number; authenticated:false }
export interface DescriptionExperimentMetricSnapshot {
 listingId:string; arm:"CONTROL"|"VARIANT"; contentVersionId:string; windowFrom:string; windowTo:string; capturedAt:string;
 source:DescriptionMetricSource; sourceReference:string|null; sourceEvidence?:DescriptionMetricSourceEvidence; complete:boolean; views:number; contacts:number;
 /** Null means CRM qualification data is not available, not zero. */
 qualifiedLeads:number|null;
}
export interface DescriptionExperimentEvaluation {
 status:"NOT_EVALUABLE"|"OBSERVATION_ONLY"; causalConclusion:"NOT_ESTABLISHED"; primaryMetric:"VIEW_TO_CONTACT_RATE";
 control:{listings:number;views:number;contacts:number;rate:number|null;qualifiedLeads:number|null};
 variant:{listings:number;views:number;contacts:number;rate:number|null;qualifiedLeads:number|null};
 matchedPairs:number; meanPairedLiftPercentagePoints:number|null; medianPairedLiftPercentagePoints:number|null; sourceProvenance:DescriptionMetricProvenanceAssessment; reasons:string[]; limitations:string[];
}
const DAY=86400000, validCount=(n:number)=>Number.isSafeInteger(n)&&n>=0, date=(s:string)=>Date.parse(s);
function assessSourceProvenance(snapshots:readonly DescriptionExperimentMetricSnapshot[]):DescriptionMetricProvenanceAssessment{
 const artifactHashDeclaredCount=snapshots.filter(x=>x.sourceEvidence!==undefined).length;
 const artifactBytesVerifiedCount=snapshots.filter(x=>x.sourceEvidence?.artifactVerificationStatus==="VERIFIED").length;
 return {classification:artifactBytesVerifiedCount>0?"ARTIFACT_BYTES_VERIFIED":artifactHashDeclaredCount>0?"ARTIFACT_HASH_DECLARED":"REFERENCE_ONLY",snapshotCount:snapshots.length,
  referenceOnlyCount:snapshots.length-artifactHashDeclaredCount,artifactHashDeclaredCount,artifactBytesVerifiedCount,authenticated:false};
}
function sourceEvidenceError(snapshot:DescriptionExperimentMetricSnapshot):string|null{
 const evidence=snapshot.sourceEvidence;
 if(evidence===undefined)return null;
 if(!evidence||typeof evidence!=="object"||typeof evidence.artifactReference!=="string"||!evidence.artifactReference.trim()||
  evidence.artifactReference.length>500||typeof evidence.artifactSha256!=="string"||!/^[a-f0-9]{64}$/i.test(evidence.artifactSha256))
  return "Для снимка "+snapshot.listingId+" некорректно указаны ссылка на исходный файл и SHA-256.";
 if(evidence.recordLocator!==undefined&&(typeof evidence.recordLocator!=="string"||!evidence.recordLocator.trim()||evidence.recordLocator.length>200))
  return "Для снимка "+snapshot.listingId+" некорректно указан идентификатор строки исходного файла.";
 if(evidence.artifactVerificationStatus!==undefined&&evidence.artifactVerificationStatus!=="VERIFIED")return "Не удалось подтвердить байты исходного CSV-файла для объявления "+snapshot.listingId+" ("+evidence.artifactVerificationStatus+").";
 return null;
}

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
 const empty=(reason:string):DescriptionExperimentEvaluation=>({status:"NOT_EVALUABLE",causalConclusion:"NOT_ESTABLISHED",primaryMetric:"VIEW_TO_CONTACT_RATE",control:aggregate([]),variant:aggregate([]),matchedPairs:0,meanPairedLiftPercentagePoints:null,medianPairedLiftPercentagePoints:null,sourceProvenance:assessSourceProvenance(snapshots),reasons:[reason],limitations});
 if(plan.status!=="READY"||plan.matchedPairs<10)return empty("План не готов или содержит меньше 10 сопоставимых пар.");
 if(experimentStatus!=="CLOSED")return empty("Эксперимент не закрыт; сначала завершите период наблюдения.");
 if(events.some(x=>x.eventType==="CONFOUNDER_CHANGED"))return empty("Зарегистрировано изменение условий объявления; период загрязнён и не подходит для чистого сравнения.");
 if(snapshots.length!==plan.assignments.length)return empty("Количество снимков не совпадает с количеством объявлений в плане.");
 if(activations.length!==plan.assignments.length)return empty("Количество подтверждённых назначений не совпадает с количеством объявлений в плане.");
 const assignments=new Map(plan.assignments.map(x=>[x.listingId,x]));
 if(assignments.size!==plan.assignments.length)return empty("В плане обнаружены повторяющиеся ID объявлений.");
 const active=new Map<string,DescriptionExperimentActivation>();
 for(const x of activations){if(active.has(x.listingId))return empty("Для объявления обнаружено больше одного назначения.");active.set(x.listingId,x);}
 const data=new Map<string,DescriptionExperimentMetricSnapshot>();
 for(const x of snapshots){if(data.has(x.listingId))return empty("Для объявления передано больше одного снимка метрик.");data.set(x.listingId,x);}
 const windows=new Set<string>();
 for(const a of plan.assignments){
  const activation=active.get(a.listingId),s=data.get(a.listingId);
  if(!activation||!s)return empty("Отсутствует назначение или снимок метрик для объявления "+a.listingId+".");
  if(activation.arm!==a.arm||s.arm!==a.arm||activation.contentVersionId!==a.contentVersionId||s.contentVersionId!==a.contentVersionId)
   return empty("Группа или ID версии не совпадает с рандомизированным планом для объявления "+a.listingId+".");
  if(typeof activation.assignedAt!=="string"||!Number.isFinite(date(activation.assignedAt)))return empty("Не подтверждено корректное время фактического назначения для объявления "+a.listingId+".");
  if(typeof s.windowFrom!=="string"||typeof s.windowTo!=="string"||typeof s.capturedAt!=="string"||!Number.isFinite(date(s.windowFrom))||!Number.isFinite(date(s.windowTo))||!Number.isFinite(date(s.capturedAt)))
   return empty("В снимке некорректные даты окна или сбора для объявления "+a.listingId+".");
  if(s.windowFrom&&date(s.windowFrom)<date(activation.assignedAt))return empty("Окно метрик начинается до фактического назначения версии для объявления "+a.listingId+".");
  if(date(s.windowTo)-date(s.windowFrom)<7*DAY)return empty("Окно метрик короче 7 дней для объявления "+a.listingId+".");
  if(activation.endsAt!==null&&(typeof activation.endsAt!=="string"||!Number.isFinite(date(activation.endsAt))||date(s.windowTo)>date(activation.endsAt)))
   return empty("Окно метрик выходит за пределы фактического назначения версии для объявления "+a.listingId+".");
  if(s.complete!==true)return empty("Снимок помечен как неполный для объявления "+a.listingId+".");
  if(!isDescriptionMetricSource(s.source)||s.source==="SYNTHETIC")return empty("Источник снимка не является допустимым фактическим источником для объявления "+a.listingId+".");
  if(typeof s.sourceReference!=="string"||!s.sourceReference.trim())return empty("Не указана ссылка или идентификатор источника метрик для объявления "+a.listingId+".");
  const provenanceError=sourceEvidenceError(s);if(provenanceError)return empty(provenanceError);
  if(!validCount(s.views)||!validCount(s.contacts)||s.contacts>s.views)return empty("Количество просмотров или контактов некорректно для объявления "+a.listingId+".");
  if(s.qualifiedLeads!==null&&(!validCount(s.qualifiedLeads)||s.qualifiedLeads>s.contacts))return empty("Количество квалифицированных лидов превышает контакты или некорректно для объявления "+a.listingId+".");
  windows.add(JSON.stringify([s.windowFrom,s.windowTo]));
 }
 if(windows.size!==1)return empty("У всех объявлений должно быть одно и то же общее окно наблюдения.");
 const controlRows=snapshots.filter(x=>x.arm==="CONTROL"),variantRows=snapshots.filter(x=>x.arm==="VARIANT");
 const control=aggregate(controlRows),variant=aggregate(variantRows);
 if(control.listings!==plan.controlListings||variant.listings!==plan.variantListings)return empty("Число объявлений по группам не совпадает с планом.");
 if(!control.views||!variant.views)return empty("В одной из групп нет просмотров; конверсию сравнить невозможно.");
 const pairs=new Map<string,{control?:DescriptionExperimentMetricSnapshot;variant?:DescriptionExperimentMetricSnapshot}>();
 for(const a of plan.assignments){const p=pairs.get(a.pairId)??{};p[a.arm==="CONTROL"?"control":"variant"]=data.get(a.listingId)!;pairs.set(a.pairId,p);}
 const deltas:number[]=[];
 for(const p of pairs.values()){if(!p.control||!p.variant)return empty("Не во всех сопоставимых парах есть контрольное и тестовое объявление.");if(!p.control.views||!p.variant.views)return empty("В одной из групп сопоставимой пары нет просмотров.");deltas.push((p.variant.contacts/p.variant.views-p.control.contacts/p.control.views)*100);}
 if(deltas.length!==plan.matchedPairs)return empty("Фактическое количество полных пар не совпадает с планом.");
 limitations.push("10 пар — операционный минимум плана, а не подтверждение статистической мощности; p-value и победитель не рассчитываются.");
 limitations.push("Значения MANUAL_VERIFIED и AVITO_API — заявленный тип источника, а не подтверждение его подлинности; независимая аутентификация источника не выполняется.");
 limitations.push("SHA-256 исходного файла, если передан, проверяется только по формату; без самого файла или доверенного коннектора он не подтверждает содержимое. Все источники остаются неаутентифицированными.");
 return {status:"OBSERVATION_ONLY",causalConclusion:"NOT_ESTABLISHED",primaryMetric:"VIEW_TO_CONTACT_RATE",control,variant,matchedPairs:deltas.length,sourceProvenance:assessSourceProvenance(snapshots),
  meanPairedLiftPercentagePoints:deltas.reduce((s,x)=>s+x,0)/deltas.length,medianPairedLiftPercentagePoints:median(deltas),reasons:[],limitations};
}
