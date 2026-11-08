export interface SearchQueryPerformanceObservation {
  id:string;
  listingId:string;
  city:string|null;
  searchQuery:string|null;
  propertyType:string|null;
  rooms:number|null;
  areaSqm:number|null;
  priceRub:number|null;
  windowFrom:string|null;
  windowTo:string|null;
  impressions:number|null;
  views:number|null;
  contacts:number|null;
  crmContacts:number|null;
  qualifiedLeads:number|null;
  crmObserved:boolean;
  placementType:string|null;
  deviceType:string|null;
  sortOrder:string|null;
}
export interface SearchQueryPerformanceReport {
  key:string;
  city:string;
  searchQuery:string;
  propertyType:string;
  rooms:number;
  placementType:string;
  deviceType:string;
  sortOrder:string;
  uniqueListings:number;
  metricWindows:number;
  crmCoveredListings:number;
  impressions:number|null;
  views:number|null;
  contacts:number|null;
  crmContacts:number|null;
  qualifiedLeads:number|null;
  ctr:number|null;
  viewToContactRate:number|null;
  contactToQualifiedRate:number|null;
  costPerQualifiedLeadRub:null;
  status:"INSUFFICIENT_DATA"|"OBSERVATIONAL";
  limitations:string[];
}
const MIN_LISTINGS=20;
const MIN_CRM_LISTINGS=10;
const normalize=(s:string)=>s.trim().toLocaleLowerCase("ru-RU").replace(/\s+/g," ");
const sum=(values:number[])=>values.reduce((a,b)=>a+b,0);
const median=(values:number[]):number=>{const a=[...values].sort((x,y)=>x-y),m=Math.floor(a.length/2);return a.length%2?(a[m]??0):((a[m-1]??0)+(a[m]??0))/2;};
function valid(x:SearchQueryPerformanceObservation):boolean{
  return !!x.id&&!!x.listingId&&!!x.city?.trim()&&!!x.searchQuery?.trim()&&!!x.propertyType&&
    x.rooms!==null&&Number.isSafeInteger(x.rooms)&&x.rooms>=0&&
    x.areaSqm!==null&&Number.isFinite(x.areaSqm)&&x.areaSqm>0&&
    x.priceRub!==null&&Number.isFinite(x.priceRub)&&x.priceRub>0&&
    !!x.windowFrom&&!!x.windowTo&&Number.isFinite(Date.parse(x.windowFrom))&&
    Number.isFinite(Date.parse(x.windowTo))&&Date.parse(x.windowTo)>Date.parse(x.windowFrom)&&
    x.impressions!==null&&Number.isFinite(x.impressions)&&x.impressions>=0&&
    x.views!==null&&Number.isFinite(x.views)&&x.views>=0&&
    x.contacts!==null&&Number.isFinite(x.contacts)&&x.contacts>=0;
}
/**
 * Descriptive listing-window funnel grouped by observed search query. A listing contributes once per exact cohort;
 * repeated rank snapshots are deduplicated by listing and metric window.
 * No per-query spend/lead attribution is inferred beyond the recorded window.
 */
export function buildSearchQueryPerformanceReports(input:readonly SearchQueryPerformanceObservation[]):SearchQueryPerformanceReport[]{
 const groups=new Map<string,SearchQueryPerformanceObservation[]>();
 for(const row of input){
  if(!valid(row))continue;
  const key=JSON.stringify([normalize(row.city!),normalize(row.searchQuery!),row.propertyType,row.rooms,
    row.placementType??"UNKNOWN",row.deviceType??"UNKNOWN",row.sortOrder??"OTHER"]);
  const rows=groups.get(key)??[];rows.push(row);groups.set(key,rows);
 }
 return [...groups].map(([key,rows]): SearchQueryPerformanceReport=>{
  const byListingWindow=new Map<string,SearchQueryPerformanceObservation>();
  for(const row of rows){
   const id=row.listingId+"|"+row.windowFrom+"|"+row.windowTo;
   const prev=byListingWindow.get(id);
   if(!prev||String(row.id)>String(prev.id))byListingWindow.set(id,row);
  }
  const deduplicated=[...byListingWindow.values()];
  const medianArea=median(deduplicated.map(x=>x.areaSqm!));
  const medianPricePerSqm=median(deduplicated.map(x=>x.priceRub!/x.areaSqm!));
  const windows=deduplicated.filter(x=>Math.abs(x.areaSqm!-medianArea)/medianArea<=0.2&&Math.abs((x.priceRub!/x.areaSqm!)-medianPricePerSqm)/medianPricePerSqm<=0.2);
  const latestByListing=new Map<string,SearchQueryPerformanceObservation>();
  for(const row of windows){
   const previous=latestByListing.get(row.listingId);
   if(!previous||String(row.windowTo)>String(previous.windowTo))latestByListing.set(row.listingId,row);
  }
  const latest=[...latestByListing.values()];
  const crmRows=latest.filter(x=>x.crmObserved&&x.qualifiedLeads!==null&&x.crmContacts!==null&&x.crmContacts>=0);
  const impressions=sum(latest.map(x=>x.impressions!));
  const views=sum(latest.map(x=>x.views!));
  const contacts=sum(latest.map(x=>x.contacts!));
  const crmContacts=sum(crmRows.map(x=>x.crmContacts!));
  const qualified=sum(crmRows.map(x=>x.qualifiedLeads!));
  const first=latest[0]!;
  const uniqueListings=latest.length;
  const limitations=[
   "Это наблюдательная статистика собственных объявлений, а не поисковый объём Avito по всему рынку.",
   "CTR считается как просмотры / показы; контакты и квалифицированные лиды относятся к следующим этапам воронки.",
   "CRM-покрытие считается отдельно. Отсутствие CRM-событий не означает ноль квалифицированных лидов.",
   "Сравнение запросов не доказывает причинный эффект фразы: влияют район, фото, позиция, продвижение, сезонность и возраст объявления. Площадь и цена за м² сопоставляются с допуском ±20%.",
   "Расходы и CPQL не распределяются между поисковыми запросами: Stats и CRM здесь связаны с объявлением и временным окном, а не с конкретным поисковым запросом."
  ];
  if(uniqueListings<MIN_LISTINGS)limitations.push("После сопоставления площади и цены за м² осталось меньше 20 независимых объявлений; результат показывается только как предварительное наблюдение.");
  if(crmRows.length<MIN_CRM_LISTINGS)limitations.push("Меньше 10 объявлений с подтверждённым CRM-покрытием; вывод о качестве лидов преждевременен.");
  return {key,city:first.city!,searchQuery:first.searchQuery!,propertyType:first.propertyType!,rooms:first.rooms!,
   placementType:first.placementType??"UNKNOWN",deviceType:first.deviceType??"UNKNOWN",sortOrder:first.sortOrder??"OTHER",
   uniqueListings,metricWindows:windows.length,crmCoveredListings:crmRows.length,
   impressions:latest.some(x=>x.impressions!==null)?impressions:null,
   views:latest.some(x=>x.views!==null)?views:null,
   contacts:latest.some(x=>x.contacts!==null)?contacts:null,
   crmContacts:crmRows.length?crmContacts:null,
   qualifiedLeads:crmRows.length?qualified:null,
   ctr:impressions>0?views/impressions:null,
   viewToContactRate:views>0?contacts/views:null,
   contactToQualifiedRate:crmRows.length&&crmContacts>0?qualified/crmContacts:null,
   costPerQualifiedLeadRub:null,
   status:uniqueListings>=MIN_LISTINGS?"OBSERVATIONAL":"INSUFFICIENT_DATA",
   limitations
  };
 }).sort((a,b)=>b.uniqueListings-a.uniqueListings||a.city.localeCompare(b.city,"ru")||a.searchQuery.localeCompare(b.searchQuery,"ru"));
}
