export type PromotionAction="COLLECT_DATA"|"REVIEW_REDUCTION"|"SCALE_CANDIDATE"|"MAINTAIN"|"REVIEW_TRACKING";
export interface PromotionDecisionInput{
 id:string;listingId:string;externalItemId?:string;searchQuery:string;city:string;propertyType:string;rooms:number;
 placementType:string;deviceType:string;sortOrder:string;searchFilters:string;
 spendWindowFrom:string;spendWindowTo:string;spendRub:number;
 avitoStats:null|{impressions:number|null;views:number|null;contacts:number|null;promoSpendRub:number|null};
 crm:null|{qualifiedLeads:number;contacts:number;avgFirstResponseSeconds:number|null};
}
export interface PromotionDecision{
 listingId:string;externalItemId?:string;action:PromotionAction;label:string;reason:string;confidence:"INSUFFICIENT"|"LOW"|"MODERATE";
 windows:number;impressions:number|null;views:number|null;contacts:number|null;qualifiedLeads:number|null;
 spendRub:number;costPerContactRub:number|null;costPerQualifiedLeadRub:number|null;
 cohortMedianCostPerQualifiedLeadRub:number|null;limitations:string[];
}
const key=(x:PromotionDecisionInput)=>JSON.stringify([x.city.trim().toLocaleLowerCase("ru-RU"),x.searchQuery.trim().toLocaleLowerCase("ru-RU"),x.propertyType,x.rooms,x.placementType,x.deviceType,x.sortOrder,x.searchFilters.trim()]);
const median=(values:number[])=>{const a=[...values].sort((x,y)=>x-y),m=Math.floor(a.length/2);return a.length%2?a[m]!:(a[m-1]!+a[m]!)/2;};
const valid=(x:PromotionDecisionInput)=>!!x.listingId&&!!x.id&&Number.isFinite(x.spendRub)&&x.spendRub>=0&&Number.isFinite(Date.parse(x.spendWindowFrom))&&Number.isFinite(Date.parse(x.spendWindowTo))&&Date.parse(x.spendWindowTo)>Date.parse(x.spendWindowFrom);
function aggregate(rows:PromotionDecisionInput[]){
 const unique=new Map<string,PromotionDecisionInput>();
 for(const x of rows)unique.set(x.spendWindowFrom+"|"+x.spendWindowTo,x);
 const windows=[...unique.values()].sort((a,b)=>a.spendWindowFrom.localeCompare(b.spendWindowFrom));
 const statsComplete=windows.length>0&&windows.every(x=>x.avitoStats&&x.avitoStats.impressions!==null&&x.avitoStats.views!==null&&x.avitoStats.contacts!==null);
 const crmComplete=windows.length>0&&windows.every(x=>x.crm!==null);
 return {windows,statsComplete,crmComplete,
  impressions:statsComplete?windows.reduce((s,x)=>s+x.avitoStats!.impressions!,0):null,
  views:statsComplete?windows.reduce((s,x)=>s+x.avitoStats!.views!,0):null,
  contacts:statsComplete?windows.reduce((s,x)=>s+x.avitoStats!.contacts!,0):null,
  qualifiedLeads:crmComplete?windows.reduce((s,x)=>s+x.crm!.qualifiedLeads,0):null,
  spend:windows.reduce((s,x)=>s+x.spendRub,0)};
}
/** Advisory-only rules. No budget is changed and no causal or profit claim is made. */
export function buildPromotionDecisions(input:readonly PromotionDecisionInput[]):PromotionDecision[]{
 const validRows=input.filter(valid),byListing=new Map<string,PromotionDecisionInput[]>();
 for(const row of validRows){const decisionKey=row.listingId+"|"+key(row);const group=byListing.get(decisionKey)??[];group.push(row);byListing.set(decisionKey,group);}
 const aggregates=new Map<string,ReturnType<typeof aggregate>>();
 for(const [id,rows] of byListing)aggregates.set(id,aggregate(rows));
 const cohortCosts=new Map<string,Array<{listingId:string;cost:number}>>();
 for(const [decisionKey,rows] of byListing){const a=aggregates.get(decisionKey)!;if(a.windows.length>=2&&a.crmComplete&&a.qualifiedLeads!>0){const k=key(rows[0]!);const xs=cohortCosts.get(k)??[];xs.push({listingId:rows[0]!.listingId,cost:a.spend/a.qualifiedLeads!});cohortCosts.set(k,xs);}}
 const decisions:PromotionDecision[]=[];
 for(const [decisionKey,rows] of byListing){
  const listingId=rows[0]!.listingId;
  const a=aggregates.get(decisionKey)!,first=rows[0]!,limitations=[
   "Рекомендация предварительная: это наблюдательная аналитика, не доказательство причинного эффекта рекламы.",
   "Система не меняет бюджет и не покупает услуги Avito автоматически.",
   "Для оценки прибыли нужна подтверждённая атрибуция сделки к лиду и зрелое финансовое окно."
  ];
  const cpq=a.crmComplete&&a.qualifiedLeads!>0?Math.round(a.spend/a.qualifiedLeads!*100)/100:null;
  const cpc=a.statsComplete&&a.contacts!>0?Math.round(a.spend/a.contacts!*100)/100:null;
  const peer=(cohortCosts.get(key(first))??[]).filter(x=>x.listingId!==listingId).map(x=>x.cost);
  const ownCost=cpq;
  const peerMedian=ownCost!==null&&peer.length>=2?Math.round(median(peer)*100)/100:null;
  let action:PromotionAction="COLLECT_DATA",label="Пока недостаточно данных",reason="Нужно накопить минимум два разных полных окна расходов и подтверждённые показатели Avito.";
  let confidence:"INSUFFICIENT"|"LOW"|"MODERATE"="INSUFFICIENT";
  if(first.placementType!=="PROMOTED"){
   reason="Замер относится к органической или неопределённой позиции. Оптимизатор не предлагает менять платное продвижение без подтверждения рекламного размещения.";
  }else if(a.windows.length>=2&&a.spend>0&&a.statsComplete&&a.impressions!>=200&&a.views!>=30&&a.contacts===0){
   action="REVIEW_REDUCTION";label="Кандидат на сокращение продвижения";
   reason="В двух или более полных окнах набралось не менее 200 показов и 30 просмотров, но Avito не зафиксировал контактов. Проверьте цену, контент и соответствие аудитории перед изменением бюджета.";
   confidence="LOW";
  }else if(first.placementType==="PROMOTED"&&a.windows.length>=3&&a.spend>0&&a.statsComplete&&a.crmComplete&&a.qualifiedLeads!>0&&peerMedian!==null&&ownCost!==null&&ownCost<=peerMedian*0.8){
   action="SCALE_CANDIDATE";label="Кандидат на осторожное увеличение";
   reason="Стоимость квалифицированного лида не выше 80% медианы минимум двух сопоставимых объявлений. Это сигнал для небольшого контролируемого теста, а не команда увеличить бюджет.";
   confidence="MODERATE";
  }else if(first.placementType==="PROMOTED"&&a.windows.length>=2&&a.statsComplete&&a.contacts!>0){
   action="MAINTAIN";label="Сохранить и продолжить наблюдение";
   reason="Контакты есть. Для решения об увеличении нужны квалификация лидов, сопоставимый cohort benchmark и финансовая атрибуция.";
   confidence=a.crmComplete?"LOW":"INSUFFICIENT";
  }else if(first.placementType==="PROMOTED"&&a.windows.length>=2&&!a.statsComplete){
   action="REVIEW_TRACKING";label="Сначала восстановить сбор статистики";
   reason="Не во всех окнах есть показы, просмотры и контакты Avito. Без полного набора нельзя безопасно оценить эффективность продвижения.";
  }
  if(!a.crmComplete)limitations.push("CRM-данные неполные или отсутствуют хотя бы в одном окне; стоимость квалифицированного лида не рассчитывается.");
  if(!a.statsComplete)limitations.push("Avito Stats отсутствует хотя бы для одного точного окна; показатели видимости и контактов неизвестны.");
  if(peerMedian===null)limitations.push("Нет минимум двух других объявлений в той же поисковой когорте с полными CRM-данными для устойчивого сравнения.");
  decisions.push({listingId,externalItemId:first.externalItemId,action,label,reason,confidence,windows:a.windows.length,impressions:a.impressions,views:a.views,contacts:a.contacts,qualifiedLeads:a.qualifiedLeads,spendRub:Math.round(a.spend*100)/100,costPerContactRub:cpc,costPerQualifiedLeadRub:cpq,cohortMedianCostPerQualifiedLeadRub:peerMedian,limitations});
 }
 return decisions.sort((a,b)=>({REVIEW_REDUCTION:0,SCALE_CANDIDATE:1,REVIEW_TRACKING:2,MAINTAIN:3,COLLECT_DATA:4}[a.action]-({REVIEW_REDUCTION:0,SCALE_CANDIDATE:1,REVIEW_TRACKING:2,MAINTAIN:3,COLLECT_DATA:4}[b.action])));
}
