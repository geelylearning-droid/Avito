export interface QueryContentVersionObservation {
 id:string; listingId:string; city:string|null; searchQuery:string|null; propertyType:string|null; rooms:number|null;
 areaSqm:number|null; priceRub:number|null; placementType:string|null; deviceType:string|null; sortOrder:string|null;
 windowFrom:string|null; windowTo:string|null; impressions:number|null; views:number|null; contacts:number|null;
 crmContacts:number|null; qualifiedLeads:number|null; crmObserved:boolean;
 contentVersionId:string|null; title:string|null; description:string|null; assignmentCoversWindow:boolean;
}
export interface QueryContentVersionResult {
 patternKey:string; titlePattern:string; descriptionPattern:string; exampleTitle:string; exampleDescriptionOpening:string; contentVersions:number; uniqueListings:number; impressions:number; views:number;
 contacts:number; crmCoveredListings:number; crmContacts:number|null; qualifiedLeads:number|null;
 ctr:number|null; viewToContactRate:number|null; contactToQualifiedRate:number|null;
}
export interface QueryContentComparison {
 key:string; city:string; searchQuery:string; propertyType:string; rooms:number; placementType:string;
 deviceType:string; sortOrder:string; variants:QueryContentVersionResult[];
 status:"INSUFFICIENT_DATA"|"OBSERVATIONAL"; limitations:string[];
}
const MIN_VARIANT_LISTINGS=10;
function titlePattern(title:string):string {
 const t=title.toLocaleLowerCase("ru-RU"),f:string[]=[];
 if(/\d+\s*[- ]?комн|студи/.test(t))f.push("КОМНАТНОСТЬ");
 if(/\d+[,.]?\d*\s*м²|\d+\s*кв\.?\s*м/.test(t))f.push("ПЛОЩАДЬ");
 if(/этаж|\b\d+\s*\/\s*\d+\b/.test(t))f.push("ЭТАЖ");
 if(/жк\s|жилой комплекс/.test(t))f.push("ЖК");
 if(/центр|район|метро|улиц|проспект|набережн/.test(t))f.push("ЛОКАЦИЯ");
 if(/ремонт|отделк|дизайн|евро/.test(t))f.push("СОСТОЯНИЕ");
 if(/ипотек|документ|собственник|обременен/.test(t))f.push("ЮРИДИЧЕСКОЕ");
 if(/млн|₽|руб|торг/.test(t))f.push("ЦЕНА");
 if(/вид|террас|балкон|панорам|светл|простор|парк/.test(t))f.push("ПРЕИМУЩЕСТВО");
 if(/срочно|скидк|выгодн|акци/.test(t))f.push("СРОЧНОСТЬ");
 return f.length?f.join("+"):"БЕЗ_РАСПОЗНАННЫХ_ПРИЗНАКОВ";
}
function descriptionPattern(description:string):string {
 const t=description.slice(0,220).toLocaleLowerCase("ru-RU"),f:string[]=[];
 if(/м²|кв\.?\s*м/.test(t))f.push("ЦИФРЫ_И_ПЛОЩАДЬ");
 if(/парк|метро|школ|сад|магазин|инфраструктур|транспорт/.test(t))f.push("ЛОКАЦИЯ_И_ИНФРАСТРУКТУРА");
 if(/ремонт|отделк|мебел|техник|состояни/.test(t))f.push("СОСТОЯНИЕ");
 if(/вид|панорам|балкон|лоджи|террас|окна/.test(t))f.push("ВИЗУАЛЬНОЕ_ПРЕИМУЩЕСТВО");
 if(/ипотек|документ|собственник|обременен/.test(t))f.push("ЮРИДИЧЕСКИЕ_УСЛОВИЯ");
 if(/звон|пишите|покаж|просмотр|связ/.test(t))f.push("ПРИЗЫВ_К_ДЕЙСТВИЮ");
 return f.length?f.join("+"):"ОБЩЕЕ_ОПИСАНИЕ";
}
const normalize=(s:string)=>s.trim().toLocaleLowerCase("ru-RU").replace(/\s+/g," ");
const sum=(a:number[])=>a.reduce((x,y)=>x+y,0);
const median=(a:number[]):number=>{const v=[...a].sort((x,y)=>x-y),i=Math.floor(v.length/2);return v.length%2?(v[i]??0):((v[i-1]??0)+(v[i]??0))/2;};
function valid(x:QueryContentVersionObservation):boolean{
 return !!x.id&&!!x.listingId&&!!x.city?.trim()&&!!x.searchQuery?.trim()&&!!x.propertyType&&
 x.rooms!==null&&Number.isSafeInteger(x.rooms)&&x.rooms>=0&&x.areaSqm!==null&&Number.isFinite(x.areaSqm)&&x.areaSqm>0&&
 x.priceRub!==null&&Number.isFinite(x.priceRub)&&x.priceRub>0&&!!x.windowFrom&&!!x.windowTo&&
 Number.isFinite(Date.parse(x.windowFrom))&&Number.isFinite(Date.parse(x.windowTo))&&Date.parse(x.windowTo)>Date.parse(x.windowFrom)&&
 x.impressions!==null&&Number.isFinite(x.impressions)&&x.impressions>=0&&x.views!==null&&Number.isFinite(x.views)&&x.views>=0&&
 x.contacts!==null&&Number.isFinite(x.contacts)&&x.contacts>=0&&!!x.contentVersionId&&!!x.title&&x.assignmentCoversWindow;
}
/** Compares assigned content only when one version covered the complete measured window. */
export function buildQueryContentComparisons(input:readonly QueryContentVersionObservation[]):QueryContentComparison[]{
 const groups=new Map<string,QueryContentVersionObservation[]>();
 for(const x of input){if(!valid(x))continue;
  const key=JSON.stringify([normalize(x.city!),normalize(x.searchQuery!),x.propertyType,x.rooms,x.placementType??"UNKNOWN",x.deviceType??"UNKNOWN",x.sortOrder??"OTHER"]);
  const rows=groups.get(key)??[];rows.push(x);groups.set(key,rows);
 }
 return [...groups].map(([key,rows]): QueryContentComparison=>{
  const latest=new Map<string,QueryContentVersionObservation>();
  for(const x of rows){const prev=latest.get(x.listingId);if(!prev||Date.parse(x.windowTo!)>Date.parse(prev.windowTo!))latest.set(x.listingId,x);}
  const uniqueRows=[...latest.values()];
  const areaMedian=median(uniqueRows.map(x=>x.areaSqm!)),priceMedian=median(uniqueRows.map(x=>x.priceRub!/x.areaSqm!));
  const matched=uniqueRows.filter(x=>Math.abs(x.areaSqm!-areaMedian)/areaMedian<=.2&&Math.abs((x.priceRub!/x.areaSqm!)-priceMedian)/priceMedian<=.2);
  const variants=new Map<string,QueryContentVersionObservation[]>();
  for(const x of matched){const pattern=titlePattern(x.title!)+'||'+descriptionPattern(x.description??'');const a=variants.get(pattern)??[];a.push(x);variants.set(pattern,a);}
  const result=[...variants].map(([patternKey,items])=>{
   const crm=items.filter(x=>x.crmObserved&&x.crmContacts!==null&&x.qualifiedLeads!==null);
   const impressions=sum(items.map(x=>x.impressions!)),views=sum(items.map(x=>x.views!)),contacts=sum(items.map(x=>x.contacts!));
   const crmContacts=sum(crm.map(x=>x.crmContacts!)),qualified=sum(crm.map(x=>x.qualifiedLeads!));
   return {patternKey,titlePattern:titlePattern(items[0]!.title!),descriptionPattern:descriptionPattern(items[0]!.description??""),exampleTitle:items[0]!.title!,exampleDescriptionOpening:(items[0]!.description??"").slice(0,220),contentVersions:new Set(items.map(x=>x.contentVersionId)).size,
    uniqueListings:items.length,impressions,views,contacts,crmCoveredListings:crm.length,
    crmContacts:crm.length?crmContacts:null,qualifiedLeads:crm.length?qualified:null,
    ctr:impressions>0?views/impressions:null,viewToContactRate:views>0?contacts/views:null,
    contactToQualifiedRate:crm.length>=MIN_VARIANT_LISTINGS&&crmContacts>0?qualified/crmContacts:null};
  }).sort((a,b)=>b.uniqueListings-a.uniqueListings);
  const enough=result.length>=2&&result.every(x=>x.uniqueListings>=MIN_VARIANT_LISTINGS);
  const first=uniqueRows[0]!;
  const limitations=[
   "Включаются только версии, подтверждённо назначенные объявлению на весь период статистики. Пограничные окна исключаются.",
   "Сравниваются собственные объявления в одном точном поисковом контексте; площадь и цена за м² сопоставляются в пределах ±20%.",
   "CTR и контактная конверсия относятся ко всему объявлению в периоде версии, а не изолированно к заголовку.",
   "Различия наблюдательные: фото, позиция, продвижение, возраст объявления, спрос и скорость ответа могут влиять на результат.",
   "CRM-контакты и квалификация показываются только при наличии CRM-покрытия. Отсутствие событий не трактуется как ноль.",
   "Паттерны — эвристическая группировка текста, а не готовые SEO-кластеры. Это не A/B-тест: версии могли использоваться в разных объявлениях и в разные периоды."
  ];
  if(!enough)limitations.push("Для сравнительного сигнала нужны минимум два сочетания паттернов заголовка и первой части описания, каждое минимум на 10 независимых объявлениях после сопоставления.");
  return {key,city:first.city!,searchQuery:first.searchQuery!,propertyType:first.propertyType!,rooms:first.rooms!,
   placementType:first.placementType??"UNKNOWN",deviceType:first.deviceType??"UNKNOWN",sortOrder:first.sortOrder??"OTHER",
   variants:result,status:enough?"OBSERVATIONAL":"INSUFFICIENT_DATA",limitations};
 }).filter(x=>x.variants.length>0).sort((a,b)=>b.variants.reduce((s,x)=>s+x.uniqueListings,0)-a.variants.reduce((s,x)=>s+x.uniqueListings,0));
}
