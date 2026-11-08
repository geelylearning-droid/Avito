export type PromotionSpendSource = "AVITO_STATS" | "MANUAL_ACCOUNT";
export interface PromotionRankObservation {
  id:string; listingId:string; externalItemId:string; searchQuery:string; city:string;
  propertyType:string; rooms:number; areaSqm:number; priceRub:number; searchPosition:number;
  spendKopecks:number; avitoQuoteKopecks:number|null; spendSource:PromotionSpendSource; spendWindowFrom:string; spendWindowTo:string; observedAt:string;
  placementType:"ORGANIC"|"PROMOTED"|"UNKNOWN"; deviceType:"MOBILE"|"DESKTOP"|"UNKNOWN";
  sortOrder:"RELEVANCE"|"PRICE_ASC"|"PRICE_DESC"|"DATE_DESC"|"OTHER"; searchFilters:string;
}
export type PromotionRankTarget = 1 | 3 | 5 | 10;
export interface PromotionRankEstimate {
  targetPosition:PromotionRankTarget; qualifyingObservations:number; uniqueListings:number;
  spendMinRub:number|null; spendMedianRub:number|null; spendP75Rub:number|null; avitoQuoteMedianRub:number|null; actualSpendWithQuoteMedianRub:number|null; quoteToActualRatio:number|null; quoteObservations:number;
  sourceCounts:Record<PromotionSpendSource,number>;
  status:"INSUFFICIENT_DATA"|"OBSERVATIONAL"; confidence:"INSUFFICIENT_DATA"|"LOW"|"MODERATE"; limitations:string[];
}
export interface PromotionCostCohortReport {
  key:string; city:string; searchQuery:string; propertyType:string; rooms:number;
  placementType:"ORGANIC"|"PROMOTED"|"UNKNOWN"; deviceType:"MOBILE"|"DESKTOP"|"UNKNOWN";
  sortOrder:"RELEVANCE"|"PRICE_ASC"|"PRICE_DESC"|"DATE_DESC"|"OTHER"; searchFilters:string;
  medianAreaSqm:number; medianPricePerSqmRub:number; sampleSize:number; uniqueListings:number;
  latestObservedAt:string; targets:PromotionRankEstimate[]; limitations:string[];
}
const TARGETS:PromotionRankTarget[]=[1,3,5,10];
const median=(values:number[]):number=>{const sorted=[...values].sort((a,b)=>a-b);const mid=Math.floor(sorted.length/2);return sorted.length%2?sorted[mid]!:(sorted[mid-1]!+sorted[mid]!)/2;};
const percentile=(values:number[],p:number):number=>{const sorted=[...values].sort((a,b)=>a-b);return sorted[Math.max(0,Math.ceil(p*sorted.length)-1)]!;};
const normalize=(value:string):string=>value.trim().toLocaleLowerCase("ru-RU").replace(/\s+/g," ");
function valid(o:PromotionRankObservation):boolean{return !!o.id&&!!o.listingId&&!!o.searchQuery.trim()&&!!o.city.trim()&&!!o.propertyType&&Number.isSafeInteger(o.rooms)&&o.rooms>=0&&Number.isFinite(o.areaSqm)&&o.areaSqm>0&&Number.isFinite(o.priceRub)&&o.priceRub>0&&Number.isSafeInteger(o.searchPosition)&&o.searchPosition>0&&Number.isSafeInteger(o.spendKopecks)&&o.spendKopecks>=0&&(o.avitoQuoteKopecks===null||(Number.isSafeInteger(o.avitoQuoteKopecks)&&o.avitoQuoteKopecks>=0))&&(o.spendSource==="AVITO_STATS"||o.spendSource==="MANUAL_ACCOUNT")&&["ORGANIC","PROMOTED","UNKNOWN"].includes(o.placementType)&&["MOBILE","DESKTOP","UNKNOWN"].includes(o.deviceType)&&["RELEVANCE","PRICE_ASC","PRICE_DESC","DATE_DESC","OTHER"].includes(o.sortOrder)&&o.searchFilters.length<=500&&Number.isFinite(Date.parse(o.observedAt));}
/** Historical spend observed alongside a rank; never a guaranteed bid or price. */
export function buildPromotionCostReports(input:readonly PromotionRankObservation[],now=new Date().toISOString()):PromotionCostCohortReport[]{
 const validItems=input.filter(valid),groups=new Map<string,PromotionRankObservation[]>();
 for(const item of validItems){const key=JSON.stringify([normalize(item.city),normalize(item.searchQuery),item.propertyType,item.rooms,item.placementType,item.deviceType,item.sortOrder,normalize(item.searchFilters)]);const group=groups.get(key)??[];group.push(item);groups.set(key,group);}
 const reports:PromotionCostCohortReport[]=[];
 for(const [key,group] of groups){
  const medianArea=median(group.map(x=>x.areaSqm)),medianPricePerSqm=median(group.map(x=>x.priceRub/x.areaSqm));
  const cohort=group.filter(x=>Math.abs(x.areaSqm-medianArea)/medianArea<=0.2&&Math.abs((x.priceRub/x.areaSqm)-medianPricePerSqm)/medianPricePerSqm<=0.2);
  if(!cohort.length)continue;
  const uniqueListings=new Set(cohort.map(x=>x.listingId)).size;
  const latestObservedAt=cohort.map(x=>x.observedAt).sort().slice(-1)[0]!;
  const freshnessDays=Math.max(0,(Date.parse(now)-Date.parse(latestObservedAt))/86_400_000),first=cohort[0]!;
  const targets=TARGETS.map((targetPosition):PromotionRankEstimate=>{
   const reached=cohort.filter(x=>x.searchPosition<=targetPosition),spend=reached.map(x=>x.spendKopecks/100);
   const sourceCounts={AVITO_STATS:reached.filter(x=>x.spendSource==="AVITO_STATS").length,MANUAL_ACCOUNT:reached.filter(x=>x.spendSource==="MANUAL_ACCOUNT").length};
   const distinct=new Set(reached.map(x=>x.listingId)).size;
   const limitations=["Это фактические расходы агентства в наблюдениях, где была зафиксирована указанная позиция, а не гарантированная цена её достижения.","Позиция зависит от запроса, города, времени, персонализации и состава выдачи.","Расходы конкурентов недоступны и в расчёт не включаются."];
   if(distinct<3)limitations.push("Меньше трёх разных объявлений достигали целевой позиции.");
   if(reached.some(x=>x.spendSource==="MANUAL_ACCOUNT"))limitations.push("Часть расходов внесена вручную по данным кабинета, а не получена из API.");
   const actualMedian=spend.length?median(spend):null;const paired=reached.filter(x=>x.avitoQuoteKopecks!==null);const quotes=paired.map(x=>x.avitoQuoteKopecks!/100);const pairedSpend=paired.map(x=>x.spendKopecks/100);const quoteMedian=quotes.length?Math.round(median(quotes)):null;const pairedActualMedian=pairedSpend.length?median(pairedSpend):null;return{targetPosition,qualifyingObservations:reached.length,uniqueListings:distinct,spendMinRub:spend.length?Math.min(...spend):null,spendMedianRub:actualMedian===null?null:Math.round(actualMedian),spendP75Rub:spend.length?Math.round(percentile(spend,0.75)):null,avitoQuoteMedianRub:quoteMedian,actualSpendWithQuoteMedianRub:pairedActualMedian===null?null:Math.round(pairedActualMedian),quoteToActualRatio:quoteMedian!==null&&pairedActualMedian!==null&&pairedActualMedian>0?Math.round((quoteMedian/pairedActualMedian)*100)/100:null,quoteObservations:quotes.length,sourceCounts,status:distinct>=3?"OBSERVATIONAL":"INSUFFICIENT_DATA",confidence:distinct>=10&&freshnessDays<=30?"MODERATE":distinct>=3?"LOW":"INSUFFICIENT_DATA",limitations};
  });
  reports.push({key,city:first.city,searchQuery:first.searchQuery,propertyType:first.propertyType,rooms:first.rooms,placementType:first.placementType,deviceType:first.deviceType,sortOrder:first.sortOrder,searchFilters:first.searchFilters,medianAreaSqm:Math.round(medianArea*10)/10,medianPricePerSqmRub:Math.round(medianPricePerSqm),sampleSize:cohort.length,uniqueListings,latestObservedAt,targets,limitations:["Сопоставление ограничено городом, точной поисковой фразой, типом и комнатностью; площадь и цена за м² должны укладываться в допуск ±20%.","Наблюдения не доказывают причинный эффект продвижения: органическая позиция, качество объявления и конкуренция тоже влияют на место.","Не экстраполируем за пределы реально наблюдавшихся позиций и расходов."]});
 }
 return reports.sort((a,b)=>b.uniqueListings-a.uniqueListings||a.city.localeCompare(b.city,"ru"));
}
