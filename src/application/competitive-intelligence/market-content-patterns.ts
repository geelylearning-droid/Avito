export type PatternEvidence = "INSUFFICIENT_DATA" | "REPEATED_OBSERVATION";
export interface MarketPattern { key:string; label:string; listings:number; denominator:number; prevalence:number; evidence:PatternEvidence; source:"FREQUENCY_ONLY"; }
export interface MarketContentReport {
  segment:string;
  uniqueListings:number;
  titleAvailableListings:number;
  descriptionAvailableListings:number;
  observationPeriod:{start:string|null;end:string|null;spanDays:number|null;aligned:boolean};
  cohortDimensions:{city:string;propertyType:string;rooms:number;district:string;areaBand:string;pricePerSqmBand:string;searchQuery:string};
  evidence:PatternEvidence;
  titlePatterns:MarketPattern[];
  recurringTitlePhrases:MarketPattern[];
  descriptionPatterns:MarketPattern[];
  descriptionQuality:CompetitorDescriptionQualityAssessment;
  photoEvidence:{listingsWithPhotoCount:number;medianPhotoCount:number|null;sequenceAndVisualAnalysis:"NOT_AVAILABLE"};
  limitations:string[];
}
export interface CompetitorDescriptionQualityAssessment {
  assessedListings:number;
  evidence:PatternEvidence;
  specificity:{high:number;medium:number;low:number};
  argumentation:{factToValueBridge:number;benefitWithoutConcreteAnchor:number;notDetected:number};
  cta:{specific:number;generic:number;missing:number};
  genericClaimMarkers:number;
  concreteDetailMarkers:number;
  factualTruthfulness:"NOT_VERIFIABLE_FROM_PUBLIC_TEXT";
  method:"DETERMINISTIC_EDITORIAL_HEURISTICS";
  limitations:string[];
}
export interface MarketContentRow {
  id:string; city:string|null; propertyType:string|null; rooms:number|null;
  title:string|null; description:string|null; photoCount:number|null; areaSqm?:number|null; priceRub?:number|null;
  district?:string|null; searchQuery?:string|null; observedAt?:string|null;
}
const MIN_SAMPLE=20, MIN_OCCURRENCES=5, MIN_SHARE=.2, MAX_PERIOD_SPAN_DAYS=30;
const STOP=new Set(["для","это","как","что","или","при","над","под","без","есть","дом","квартира","продается","продаётся","продам","купить","продажа","комнатная","комнатную","комн"]);
function words(value:string):string[]{return value.toLocaleLowerCase("ru").replace(/ё/g,"е").replace(/[^a-zа-я0-9]+/gi," ").trim().split(/\s+/).filter(x=>x.length>=3&&!STOP.has(x));}
function median(values:number[]):number|null{if(!values.length)return null;const s=[...values].sort((a,b)=>a-b),m=Math.floor(s.length/2);return s.length%2?(s[m]??null):((s[m-1]??0)+(s[m]??0))/2;}
function makePattern(key:string,label:string,count:number,total:number,cohortAligned:boolean):MarketPattern{return{key,label,listings:count,denominator:total,prevalence:total?count/total:0,evidence:cohortAligned&&total>=MIN_SAMPLE&&count>=MIN_OCCURRENCES&&count/total>=MIN_SHARE?"REPEATED_OBSERVATION":"INSUFFICIENT_DATA",source:"FREQUENCY_ONLY"};}
function phrasePatterns(rows:MarketContentRow[],cohortAligned:boolean):MarketPattern[]{
 const counts=new Map<string,Set<string>>();
 for(const row of rows){const t=words(row.title??""),seen=new Set<string>();for(let n=2;n<=4;n++)for(let i=0;i+n<=t.length;i++){const p=t.slice(i,i+n).join(" ");if(seen.has(p))continue;seen.add(p);const ids=counts.get(p)??new Set<string>();ids.add(row.id);counts.set(p,ids);}}
 return [...counts].map(([p,ids])=>makePattern("phrase:"+p,"Наблюдаемая конструкция: «"+p+"»",ids.size,rows.filter(x=>!!x.title?.trim()).length,cohortAligned)).filter(x=>x.evidence==="REPEATED_OBSERVATION").sort((a,b)=>b.listings-a.listings||a.label.localeCompare(b.label,"ru")).slice(0,15);
}
const CONCRETE_DETAIL_MARKERS=[
  /\b\d+(?:[,.]\d+)?\s*(?:м²?|кв\.?\s*м|минут[аы]?|км|этаж(?:е|а|ей)?|руб(?:лей|ля)?|₽)(?=$|[\s,.;:!?])/gi,
  /(?:до\s+)?метро[^.!?\n]{0,35}\d+\s*минут/gi,
  /(?:школ[а-яё]*|детск[а-яё]* сад[а-яё]*|парк|набережн[а-яё]*)[^.!?\n]{0,35}\d+\s*(?:минут|км)/gi,
  /\b(?:19|20)\d{2}\s*года?\b/gi,
  /\b\d+\s*(?:комнатн[а-яё]*|комн\.?)/gi
];
const VALUE_BRIDGE=/(?:^|[^а-яё])(?:поэтому|благодаря|позволяет|подойд[её]т|удобно|экономит|можно использовать|для семьи|для работы|для сдачи|сдавать|подходит)(?=$|[^а-яё])/i;
const GENERIC_CLAIM_MARKERS=/(?:^|[^а-яё])(?:уютн[а-яё]*|идеальн[а-яё]*|шикарн[а-яё]*|уникальн[а-яё]*|прекрасн[а-яё]*|невероятн[а-яё]*|лучший|элитн[а-яё]*|комфортн[а-яё]*)(?=$|[^а-яё])/gi;
const CTA_ACTION=/(?:^|[^а-яё])(?:напишите|пишите|звоните|позвоните|свяжитесь|запишитесь|приходите|задайте вопрос|уточните)(?=$|[^а-яё])/i;
const CTA_ASSET=/(?:^|[^а-яё])(?:планировк[а-яё]*|видео(?:обзор|тур)?|презентац[а-яё]*|документ[а-яё]*|расч[её]т|подборк[а-яё]*|гид[а-яё]*)(?=$|[^а-яё])/i;
const SPECIFIC_VIEWING=/(?:^|[^а-яё])(?:запишитесь на просмотр|назначим просмотр|выберите время|согласуем время просмотра|пришлите удобное время)(?=$|[^а-яё])/i;
function assessCompetitorDescription(value:string):{specificity:"HIGH"|"MEDIUM"|"LOW";argumentation:"FACT_TO_VALUE_BRIDGE"|"BENEFIT_WITHOUT_CONCRETE_ANCHOR"|"NOT_DETECTED";cta:"SPECIFIC"|"GENERIC"|"MISSING";concreteDetails:number;genericClaims:number}{
 const sentences=value.split(/[.!?\n]+/).map(x=>x.trim()).filter(Boolean);
 const detailSpans:Array<{start:number;end:number}>=[];
 for(const re of CONCRETE_DETAIL_MARKERS){
  re.lastIndex=0;
  let match:RegExpExecArray|null;
  while((match=re.exec(value))!==null){
   const start=match.index,end=start+match[0].length;
   if(!detailSpans.some(span=>start<span.end&&end>span.start))detailSpans.push({start,end});
   if(match[0].length===0)re.lastIndex++;
  }
 }
 const concreteDetails=detailSpans.length;
 const genericClaims=(value.match(GENERIC_CLAIM_MARKERS)??[]).length;
 const hasBridge=sentences.some(sentence=>VALUE_BRIDGE.test(sentence));
 const hasGroundedBridge=sentences.some(sentence=>VALUE_BRIDGE.test(sentence)&&CONCRETE_DETAIL_MARKERS.some(re=>{re.lastIndex=0;return re.test(sentence);}));
 const cta=SPECIFIC_VIEWING.test(value)||(CTA_ACTION.test(value)&&CTA_ASSET.test(value))?"SPECIFIC":CTA_ACTION.test(value)?"GENERIC":"MISSING";
 return{specificity:concreteDetails>=3?"HIGH":concreteDetails>0?"MEDIUM":"LOW",argumentation:hasGroundedBridge?"FACT_TO_VALUE_BRIDGE":hasBridge?"BENEFIT_WITHOUT_CONCRETE_ANCHOR":"NOT_DETECTED",cta,concreteDetails,genericClaims};
}
function aggregateDescriptionQuality(rows:MarketContentRow[],cohortAligned:boolean):CompetitorDescriptionQualityAssessment{
 const assessed=rows.map(row=>assessCompetitorDescription(row.description??""));
 const count=(key:string,value:string)=>assessed.filter(item=>(item as unknown as Record<string,string>)[key]===value).length;
 return{
  assessedListings:assessed.length,
  evidence:cohortAligned&&assessed.length>=MIN_SAMPLE?"REPEATED_OBSERVATION":"INSUFFICIENT_DATA",
  specificity:{high:count("specificity","HIGH"),medium:count("specificity","MEDIUM"),low:count("specificity","LOW")},
  argumentation:{factToValueBridge:count("argumentation","FACT_TO_VALUE_BRIDGE"),benefitWithoutConcreteAnchor:count("argumentation","BENEFIT_WITHOUT_CONCRETE_ANCHOR"),notDetected:count("argumentation","NOT_DETECTED")},
  cta:{specific:count("cta","SPECIFIC"),generic:count("cta","GENERIC"),missing:count("cta","MISSING")},
  genericClaimMarkers:assessed.reduce((sum,item)=>sum+item.genericClaims,0),
  concreteDetailMarkers:assessed.reduce((sum,item)=>sum+item.concreteDetails,0),
  factualTruthfulness:"NOT_VERIFIABLE_FROM_PUBLIC_TEXT",
  method:"DETERMINISTIC_EDITORIAL_HEURISTICS",
  limitations:[
   "Это эвристическая оценка языковых сигналов, а не экспертная оценка смысла или качества объекта.",
   "Связка факта и пользы означает только их совместное присутствие в одном предложении; причинная связь не подтверждена.",
   "Числовые и локальные утверждения конкурента не проверены по документам или независимым источникам.",
   "Общие оценочные слова подсчитываются как маркеры, но не доказывают ложность утверждения.",
   "Наличие конкретного CTA не доказывает, что покупатель совершает целевое действие.",
   "Показатели не являются CTR, конверсией, спросом или прогнозом эффективности."
  ]
 };
}
function normalizeKey(value:string|null|undefined):string{return (value??"").trim().toLocaleLowerCase("ru").replace(/ё/g,"е").replace(/\s+/g," ");}
function areaBand(value:number|null|undefined):string{if(value===null||value===undefined||!Number.isFinite(value)||value<=0)return"unknown";return value<35?"under-35":value<50?"35-49":value<70?"50-69":value<90?"70-89":"90-plus";}
function pricePerSqmBand(row:MarketContentRow):string{const area=Number(row.areaSqm),price=Number(row.priceRub);if(!Number.isFinite(area)||area<=0||!Number.isFinite(price)||price<=0)return"unknown";const value=price/area;return value<150000?"under-150k":value<250000?"150-249k":value<400000?"250-399k":"400k-plus";}
function observationPeriod(rows:MarketContentRow[]):MarketContentReport["observationPeriod"]{const dates=rows.map(x=>x.observedAt).filter((x):x is string=>!!x&&Number.isFinite(Date.parse(x))).map(x=>Date.parse(x));if(!dates.length)return{start:null,end:null,spanDays:null,aligned:false};const min=Math.min(...dates),max=Math.max(...dates),spanDays=Math.ceil((max-min)/86400000);return{start:new Date(min).toISOString(),end:new Date(max).toISOString(),spanDays,aligned:spanDays<=MAX_PERIOD_SPAN_DAYS};}
export function analyzeMarketContentPatterns(input:readonly MarketContentRow[]):MarketContentReport[]{
 const groups=new Map<string,MarketContentRow[]>();
 for(const row of input){if(!row.city||!row.propertyType||row.rooms===null||(!row.title&&!row.description))continue;const dimensions={city:normalizeKey(row.city),propertyType:normalizeKey(row.propertyType),rooms:row.rooms,district:normalizeKey(row.district)||"unknown",areaBand:areaBand(row.areaSqm),pricePerSqmBand:pricePerSqmBand(row),searchQuery:normalizeKey(row.searchQuery)||"unknown"};const key=Object.values(dimensions).join("|");const g=groups.get(key)??[];g.push(row);groups.set(key,g);}
 return [...groups].map(([segment,raw]):MarketContentReport=>{
  const latestByListing=new Map<string,MarketContentRow>();
  for(const row of raw){const current=latestByListing.get(row.id);if(!current||(Date.parse(row.observedAt??"")||0)>(Date.parse(current.observedAt??"")||0))latestByListing.set(row.id,row);}
  const rows=[...latestByListing.values()];
  const titleRows=rows.filter(x=>!!x.title?.trim()),descriptionRows=rows.filter(x=>!!x.description?.trim());
  const period=observationPeriod(rows),cohortAligned=period.aligned;
  const first=rows[0]!;
  const dimensions={city:normalizeKey(first.city),propertyType:normalizeKey(first.propertyType),rooms:first.rooms!,district:normalizeKey(first.district)||"unknown",areaBand:areaBand(first.areaSqm),pricePerSqmBand:pricePerSqmBand(first),searchQuery:normalizeKey(first.searchQuery)||"unknown"};
  const titleDefs:Record<string,{label:string;re:RegExp}>={
   ROOM_AREA:{label:"Комнатность или площадь в заголовке",re:/(?:\d\s*[- ]?комн|\d+(?:[,.]\d+)?\s*м²?)/i},
   LOCATION:{label:"Локация или район в заголовке",re:/(?:район|центр|метро|улиц|проспект|набережн|мкр)/i},
   COMPLEX:{label:"Название ЖК в заголовке",re:/\bжк\b|жилой комплекс/i},
   CONDITION:{label:"Ремонт или состояние в заголовке",re:/(?:ремонт|отделк|состояни|дизайн)/i},
   DOCUMENTS:{label:"Документы или юридическая готовность",re:/(?:собственник|документ|ипотек|обремен)/i},
   PRICE:{label:"Цена или финансовое условие",re:/(?:₽|руб|млн|торг|цена)/i}
  };
  const descDefs:Record<string,{label:string;re:RegExp}>={
   PARAGRAPHS:{label:"Описание разделено на абзацы",re:/\n\s*\n/},
   HEADINGS:{label:"Есть смысловые подзаголовки",re:/(?:^|\n)\s*(?:планировка|преимущества|о доме|инфраструктура|рядом|условия)\s*:/im},
   NUMBERS:{label:"Есть конкретные числовые параметры",re:/\d+(?:[,.]\d+)?\s*(?:м²?|минут|км|этаж|лет|руб|₽)/i},
   LAYOUT:{label:"Раскрыта планировка",re:/(?:планировк|кухн|комнат|санузел|гардеробн)/i},
   BENEFITS:{label:"Выделены преимущества объекта",re:/(?:преимуществ|особенност|просторн|светл)/i},
   LOCATION:{label:"Описана локация или инфраструктура",re:/(?:метро|остановк|школ|сад|парк|магазин|инфраструктур|район)/i},
   CTA:{label:"Есть призыв связаться или записаться",re:/(?:звон|пишите|напишите|свяж|покажем|запишитесь|задайте вопрос|приходите на просмотр)/i},
   LEAD_MAGNET:{label:"Предлагается конкретный дополнительный материал",re:/(?:пришл|отправ|вышл|получ)[а-яё]*[^.!?\n]{0,70}(?:презентац|видеообзор|видеотур|планировк|гид по району)/i},
   FACTUAL_HOOK:{label:"Начало описания содержит проверяемую характеристику",re:/^(?:.{0,100})(?:\d+(?:[,.]\d+)?\s*м²?|\d\s*[- ]?комн|\d+\s*этаж|метро|ремонт|планировк)/i},
   GENERIC_CLICHE:{label:"Есть распространённые общие оценочные слова",re:/(?:уютн[а-яё]*|идеальн[а-яё]*|шикарн[а-яё]*|уникальн[а-яё]*|прекрасн[а-яё]*|невероятн[а-яё]*)/i},
   SEARCH_TERMS:{label:"Есть локальные и поисковые формулировки",re:/(?:\bжк\b|район|метро|улиц|комнатн|студия|новостройк)/i}
  };
  const patternText=(row:MarketContentRow,key:string):string=>{
   if(key==="FACTUAL_HOOK")return (row.description??"").trim().slice(0,160);
   if(["GENERIC_CLICHE","LEAD_MAGNET","CTA","PARAGRAPHS","HEADINGS","NUMBERS","LAYOUT","BENEFITS","LOCATION","SEARCH_TERMS"].includes(key))return row.description??"";
   return row.title??"";
  };
  const build=(defs:Record<string,{label:string;re:RegExp}>,sourceRows:MarketContentRow[])=>Object.entries(defs).map(([key,definition])=>makePattern(key,definition.label,sourceRows.filter(row=>definition.re.test(patternText(row,key))).length,sourceRows.length,cohortAligned));
  const photoRows=rows.filter(x=>x.photoCount!==null&&x.photoCount!==undefined);
  const photoCounts=photoRows.map(x=>Number(x.photoCount)).filter(x=>Number.isFinite(x)&&x>=0);
  const limitations:string[]=[];
  if(rows.length<MIN_SAMPLE)limitations.push("Для повторяющегося паттерна требуется минимум 20 уникальных объявлений в сопоставимой когорте; сейчас "+rows.length+".");
  if(!period.aligned)limitations.push("Период наблюдений не подтверждён или растянут более чем на 30 дней; частоты не считаются сопоставимыми.");
  if(titleRows.length<MIN_SAMPLE)limitations.push("Недостаточно заголовков: доступно "+titleRows.length+" из "+rows.length+" объявлений.");
  if(descriptionRows.length<MIN_SAMPLE)limitations.push("Недостаточно описаний: доступно "+descriptionRows.length+" из "+rows.length+" объявлений.");
  limitations.push("Знаменатель каждой частоты — только объявления, где соответствующий текст действительно получен.");
  limitations.push("Частота формулировок показывает распространённость, а не эффективность, CTR или конверсию.");
  limitations.push("Без подтверждённых просмотров и контактов нельзя утверждать, что паттерн повышает конверсию.");
  limitations.push("Повторяющиеся фразы — только наблюдения; их нельзя автоматически копировать в объявления агентства.");
  limitations.push("Для конкурентных фото доступно только число снимков: порядок, типы кадров и визуальные характеристики не собираются.");
  return{segment,uniqueListings:rows.length,titleAvailableListings:titleRows.length,descriptionAvailableListings:descriptionRows.length,observationPeriod:period,cohortDimensions:dimensions,evidence:rows.length>=MIN_SAMPLE&&descriptionRows.length>=MIN_SAMPLE&&cohortAligned?"REPEATED_OBSERVATION":"INSUFFICIENT_DATA",titlePatterns:build(titleDefs,titleRows),recurringTitlePhrases:phrasePatterns(titleRows,cohortAligned),descriptionPatterns:build(descDefs,descriptionRows),descriptionQuality:aggregateDescriptionQuality(descriptionRows,cohortAligned),photoEvidence:{listingsWithPhotoCount:photoRows.length,medianPhotoCount:median(photoCounts),sequenceAndVisualAnalysis:"NOT_AVAILABLE"},limitations};
 }).sort((a,b)=>b.uniqueListings-a.uniqueListings);
}
