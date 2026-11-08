import { createHash } from "node:crypto";

export interface TitleExperimentCandidate {
 listingId:string; city:string; propertyType:string; rooms:number; areaSqm:number; priceRub:number;
 controlVersionId:string; variantVersionId:string; controlTitle:string; variantTitle:string;
 controlDescription:string; variantDescription:string;
}
export interface TitleExperimentAssignment {
 listingId:string; pairId:string; stratum:string; arm:"CONTROL"|"VARIANT";
 contentVersionId:string; title:string;
}
export interface TitleExperimentPlan {
 experimentId:string; seed:string; assignments:TitleExperimentAssignment[]; excludedListingIds:string[];
 matchedPairs:number; controlListings:number; variantListings:number;
 status:"READY"|"INSUFFICIENT_MATCHED_PAIRS";
 rules:string[];
}
export interface TitleExperimentMetric {
 listingId:string; arm:"CONTROL"|"VARIANT"; assignedAt:string; windowFrom:string; windowTo:string;
 impressions:number; views:number; contacts:number; qualifiedLeads:number|null; crmCovered:boolean;
}
export interface TitleExperimentEvaluation {
 status:"INSUFFICIENT_DATA"|"INCONCLUSIVE"|"VARIANT_DIRECTIONAL"|"CONTROL_DIRECTIONAL"|"VARIANT_SIGNIFICANT"|"CONTROL_SIGNIFICANT";
 primaryMetric:"CTR"; control:{listings:number;impressions:number;views:number;contacts:number;qualifiedLeads:number|null;ctr:number|null;viewToContactRate:number|null};
 variant:{listings:number;impressions:number;views:number;contacts:number;qualifiedLeads:number|null;ctr:number|null;viewToContactRate:number|null};
 ctrLiftPercentagePoints:number|null; ctrRelativeLift:number|null; ctrPValue:number|null;
 limitations:string[];
}
const MIN_PAIRS=10,MIN_IMPRESSIONS_PER_ARM=1000,MIN_WINDOW_DAYS=7;
const norm=(s:string)=>s.trim().toLocaleLowerCase("ru-RU").replace(/\s+/g," ");
const hash=(s:string)=>createHash("sha256").update(s).digest("hex");
function validCandidate(x:TitleExperimentCandidate):boolean {
 return !!x.listingId&&!!x.city?.trim()&&!!x.propertyType&&Number.isSafeInteger(x.rooms)&&x.rooms>=0&&
 Number.isFinite(x.areaSqm)&&x.areaSqm>0&&Number.isFinite(x.priceRub)&&x.priceRub>0&&
 !!x.controlVersionId&&!!x.variantVersionId&&x.controlVersionId!==x.variantVersionId&&
 !!x.controlTitle?.trim()&&!!x.variantTitle?.trim()&&norm(x.controlDescription??"")===norm(x.variantDescription??"")&&
 norm(x.controlTitle)!==norm(x.variantTitle);
}
function stratum(x:TitleExperimentCandidate):string {
 const areaBand=Math.floor(x.areaSqm/10),pricePerSqm=x.priceRub/x.areaSqm,priceBand=Math.floor(pricePerSqm/50000);
 return JSON.stringify([norm(x.city),norm(x.propertyType),x.rooms,areaBand,priceBand]);
}
/** Creates a reproducible, balanced, pair-randomized title-only experiment plan. */
export function planTitleExperiment(experimentId:string,seed:string,candidates:readonly TitleExperimentCandidate[]):TitleExperimentPlan {
 if(!experimentId.trim()||experimentId.length>100||!seed.trim()||seed.length>120)throw new Error("Укажите ID эксперимента (до 100 символов) и seed (до 120 символов)");
 if(candidates.length>500)throw new Error("В одном эксперименте допускается не более 500 объявлений");
 const unique=new Map<string,TitleExperimentCandidate>();
 const duplicates=new Set<string>();
 for(const x of candidates){if(unique.has(x.listingId))duplicates.add(x.listingId);else unique.set(x.listingId,x);}
 const excluded=new Set<string>(duplicates);
 const groups=new Map<string,TitleExperimentCandidate[]>();
 for(const x of unique.values()){
  if(duplicates.has(x.listingId)||!validCandidate(x)){excluded.add(x.listingId);continue;}
  const key=stratum(x),rows=groups.get(key)??[];rows.push(x);groups.set(key,rows);
 }
 const assignments:TitleExperimentAssignment[]=[];
 for(const [key,rows] of groups){
  const ordered=[...rows].sort((a,b)=>hash(seed+"|"+key+"|"+a.listingId).localeCompare(hash(seed+"|"+key+"|"+b.listingId)));
  for(let i=0;i+1<ordered.length;i+=2){
   const left=ordered[i]!,right=ordered[i+1]!,pairId=hash(seed+"|pair|"+key+"|"+left.listingId+"|"+right.listingId).slice(0,16);
   const variantLeft=hash(seed+"|arm|"+pairId).charCodeAt(0)%2===0;
   for(const [candidate,arm] of [[left,variantLeft?"VARIANT":"CONTROL"],[right,variantLeft?"CONTROL":"VARIANT"]] as const){
    assignments.push({listingId:candidate.listingId,pairId,stratum:key,arm,contentVersionId:arm==="CONTROL"?candidate.controlVersionId:candidate.variantVersionId,title:arm==="CONTROL"?candidate.controlTitle:candidate.variantTitle});
   }
  }
  if(ordered.length%2)excluded.add(ordered[ordered.length-1]!.listingId);
 }
 const controlListings=assignments.filter(x=>x.arm==="CONTROL").length,variantListings=assignments.length-controlListings;
 const matchedPairs=assignments.length/2;
 return {experimentId,seed,assignments,excludedListingIds:[...excluded].sort(),matchedPairs,controlListings,variantListings,
  status:matchedPairs>=MIN_PAIRS?"READY":"INSUFFICIENT_MATCHED_PAIRS",
  rules:["Меняется только заголовок: описание контрольной и тестовой версии должно совпадать.","Рандомизация выполняется внутри страт города, типа, комнатности, диапазона площади и цены за м².","Внутри каждой страты формируются пары; один объект получает CONTROL, второй VARIANT.","Каждый объект участвует только один раз. Дубликаты, неполные карточки и непарные объекты исключаются.","План не публикует объявления и не меняет назначение действующего контента. Применение выполняет оператор после проверки."]};
}
function normalCdf(z:number):number {
 const t=1/(1+0.2316419*Math.abs(z));
 const d=0.3989423*Math.exp(-z*z/2);
 const p=1-d*t*(0.3193815+t*(-0.3565638+t*(1.781478+t*(-1.821256+t*1.330274))));
 return z>=0?p:1-p;
}
function aggregate(rows:TitleExperimentMetric[]){
 const impressions=rows.reduce((s,x)=>s+x.impressions,0),views=rows.reduce((s,x)=>s+x.views,0),contacts=rows.reduce((s,x)=>s+x.contacts,0);
 const crmComplete=rows.length>0&&rows.every(x=>x.crmCovered&&x.qualifiedLeads!==null),qualified=crmComplete?rows.reduce((s,x)=>s+(x.qualifiedLeads??0),0):null;
 return {listings:rows.length,impressions,views,contacts,qualifiedLeads:qualified,ctr:impressions?views/impressions:null,viewToContactRate:views?contacts/views:null};
}
/** Evaluates only a single, aligned post-assignment window for every randomized listing. */
export function evaluateTitleExperiment(plan:TitleExperimentPlan,metrics:readonly TitleExperimentMetric[]):TitleExperimentEvaluation {
 const byId=new Map(plan.assignments.map(x=>[x.listingId,x]));
 const rows=metrics.filter(x=>byId.has(x.listingId)&&byId.get(x.listingId)!.arm===x.arm);
 const controlRows=rows.filter(x=>x.arm==="CONTROL"),variantRows=rows.filter(x=>x.arm==="VARIANT");
 const control=aggregate(controlRows),variant=aggregate(variantRows);
 const limitations=[
  "Оценивается только CTR (просмотры / показы); это первичная метрика эксперимента по заголовку.",
  "Контактная конверсия и квалификация — защитные метрики: рост CTR не считается победой, если качество обращений ухудшается.",
  "Один и тот же временной интервал должен быть полностью после назначения версии; окна должны быть одинаковой длительности и не короче 7 дней.",
  "Продвижение, фото, цена, описание, скорость ответа и прочие изменения должны оставаться сопоставимыми. При нарушении протокола результат недействителен.",
  "Порог 10 независимых объявлений и 1 000 показов на группу — минимальный фильтр для направления анализа, а не гарантия статистической мощности.",
  "Эксперимент проводится на уровне объявлений, а не пользователей: возможны различия спроса и поисковых позиций между объектами.",
  "Avito Stats в этом контуре дают агрегированные метрики объявления, а не CTR по отдельному поисковому запросу; результат нельзя трактовать как доказательство роста CTR именно по конкретной фразе или органического SEO-ранжирования."
 ];
 const windowsValid=rows.length>0&&rows.every(x=>{
  const assigned=Date.parse(x.assignedAt),from=Date.parse(x.windowFrom),to=Date.parse(x.windowTo);
  return Number.isFinite(assigned)&&Number.isFinite(from)&&Number.isFinite(to)&&from>=assigned&&to-from>=MIN_WINDOW_DAYS*24*60*60*1000&&
   Number.isSafeInteger(x.impressions)&&x.impressions>=0&&Number.isSafeInteger(x.views)&&x.views>=0&&x.views<=x.impressions&&
   Number.isSafeInteger(x.contacts)&&x.contacts>=0&&x.contacts<=x.views&&
   (x.qualifiedLeads===null||(Number.isSafeInteger(x.qualifiedLeads)&&x.qualifiedLeads>=0&&x.qualifiedLeads<=x.contacts))&&
   (!x.crmCovered||x.qualifiedLeads!==null);
 });
 const windows=new Set(rows.map(x=>JSON.stringify([x.windowFrom,x.windowTo])));
 const uniqueIds=new Set(rows.map(x=>x.listingId));
 const complete=windowsValid&&windows.size===1&&uniqueIds.size===rows.length&&
  rows.length===plan.assignments.length&&controlRows.length===plan.controlListings&&variantRows.length===plan.variantListings;
 const enough=complete&&control.listings>=MIN_PAIRS&&variant.listings>=MIN_PAIRS&&control.impressions>=MIN_IMPRESSIONS_PER_ARM&&variant.impressions>=MIN_IMPRESSIONS_PER_ARM&&control.impressions>0&&variant.impressions>0;
 const lift=control.ctr===null||variant.ctr===null?null:(variant.ctr-control.ctr)*100;
 const relative=control.ctr===null||control.ctr===0||variant.ctr===null?null:(variant.ctr/control.ctr)-1;
 let p:number|null=null;
 if(enough&&control.ctr!==null&&variant.ctr!==null){
  const pooled=(control.views+variant.views)/(control.impressions+variant.impressions);
  const se=Math.sqrt(pooled*(1-pooled)*(1/control.impressions+1/variant.impressions));
  if(se>0)p=2*(1-normalCdf(Math.abs((variant.ctr-control.ctr)/se)));
 }
 const qualityGuard=control.viewToContactRate!==null&&variant.viewToContactRate!==null&&variant.viewToContactRate>=control.viewToContactRate*0.9;
 let status:TitleExperimentEvaluation["status"]="INSUFFICIENT_DATA";
 if(enough){status=p!==null&&p<0.05&&lift!==null&&lift>0&&qualityGuard?"VARIANT_SIGNIFICANT":
  p!==null&&p<0.05&&lift!==null&&lift<0?"CONTROL_SIGNIFICANT":
  lift!==null&&lift>0&&qualityGuard?"VARIANT_DIRECTIONAL":
  lift!==null&&lift<0?"CONTROL_DIRECTIONAL":"INCONCLUSIVE";}
 if(!complete)limitations.push("Не все назначенные объявления имеют ровно одно корректное пост-назначенное окно одинаковой длительности; сравнение не рассчитывается.");
 else if(!enough)limitations.push("Недостаточно данных: требуется не менее 10 объявлений и 1 000 показов в каждой группе.");
 if(!qualityGuard&&enough)limitations.push("CTR-вариант дал более низкую контактную конверсию более чем на 10% относительно контроля; его нельзя объявлять победителем по CTR.");
 return {status,primaryMetric:"CTR",control,variant,ctrLiftPercentagePoints:lift,ctrRelativeLift:relative,ctrPValue:p,limitations};
}
