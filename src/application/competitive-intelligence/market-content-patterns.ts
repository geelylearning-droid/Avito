export type PatternEvidence = "INSUFFICIENT_DATA" | "REPEATED_OBSERVATION";
export interface MarketPattern { key:string; label:string; listings:number; prevalence:number; evidence:PatternEvidence; source:"FREQUENCY_ONLY"; }
export interface MarketContentReport {
  segment:string;
  uniqueListings:number;
  evidence:PatternEvidence;
  titlePatterns:MarketPattern[];
  recurringTitlePhrases:MarketPattern[];
  descriptionPatterns:MarketPattern[];
  photoEvidence:{listingsWithPhotoCount:number;medianPhotoCount:number|null;sequenceAndVisualAnalysis:"NOT_AVAILABLE"};
  limitations:string[];
}
export interface MarketContentRow {
  id:string; city:string|null; propertyType:string|null; rooms:number|null;
  title:string|null; description:string|null; photoCount:number|null; areaSqm?:number|null; priceRub?:number|null;
}
const MIN_SAMPLE=20, MIN_OCCURRENCES=5, MIN_SHARE=.2;
const STOP=new Set(["для","это","как","что","или","при","над","под","без","есть","дом","квартира","продается","продаётся","продам","купить","продажа","комнатная","комнатную","комн"]);
function words(value:string):string[]{return value.toLocaleLowerCase("ru").replace(/ё/g,"е").replace(/[^a-zа-я0-9]+/gi," ").trim().split(/\s+/).filter(x=>x.length>=3&&!STOP.has(x));}
function median(values:number[]):number|null{if(!values.length)return null;const s=[...values].sort((a,b)=>a-b),m=Math.floor(s.length/2);return s.length%2?(s[m]??null):((s[m-1]??0)+(s[m]??0))/2;}
function makePattern(key:string,label:string,count:number,total:number):MarketPattern{return{key,label,listings:count,prevalence:total?count/total:0,evidence:total>=MIN_SAMPLE&&count>=MIN_OCCURRENCES&&count/total>=MIN_SHARE?"REPEATED_OBSERVATION":"INSUFFICIENT_DATA",source:"FREQUENCY_ONLY"};}
function phrasePatterns(rows:MarketContentRow[]):MarketPattern[]{
 const counts=new Map<string,Set<string>>();
 for(const row of rows){const t=words(row.title??""),seen=new Set<string>();for(let n=2;n<=4;n++)for(let i=0;i+n<=t.length;i++){const p=t.slice(i,i+n).join(" ");if(seen.has(p))continue;seen.add(p);const ids=counts.get(p)??new Set<string>();ids.add(row.id);counts.set(p,ids);}}
 return [...counts].map(([p,ids])=>makePattern("phrase:"+p,"«"+p+"»",ids.size,rows.length)).filter(x=>x.evidence==="REPEATED_OBSERVATION").sort((a,b)=>b.listings-a.listings||a.label.localeCompare(b.label,"ru")).slice(0,15);
}
export function analyzeMarketContentPatterns(input:readonly MarketContentRow[]):MarketContentReport[]{
 const groups=new Map<string,MarketContentRow[]>();
 for(const row of input){if(!row.city||!row.propertyType||row.rooms===null||(!row.title&&!row.description))continue;const area=Number(row.areaSqm);const areaBand=!Number.isFinite(area)||area<=0?"area-unknown":area<35?"area-under-35":area<50?"area-35-49":area<70?"area-50-69":area<90?"area-70-89":"area-90-plus";const key=[row.city.trim().toLocaleLowerCase("ru"),row.propertyType,row.rooms,areaBand].join("|");const g=groups.get(key)??[];g.push(row);groups.set(key,g);}
 return [...groups].map(([segment,raw]): MarketContentReport=>{
  const rows=[...new Map(raw.map(x=>[x.id,x])).values()];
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
   CTA:{label:"Есть призыв связаться или записаться",re:/(?:звон|пишите|напишите|свяж|покажем|запишитесь)/i},
   SEARCH_TERMS:{label:"Есть локальные и поисковые формулировки",re:/(?:\bжк\b|район|метро|улиц|комнатн|студия|новостройк)/i}
  };
  const build=(defs:Record<string,{label:string;re:RegExp}>,field:"title"|"description")=>Object.entries(defs).map(([k,d])=>makePattern(k,d.label,rows.filter(x=>d.re.test(x[field]??"")).length,rows.length));
  const photoRows=rows.filter(x=>x.photoCount!==null&&x.photoCount!==undefined);
  const photoCounts=photoRows.map(x=>Number(x.photoCount)).filter(x=>Number.isFinite(x)&&x>=0);
  const limitations:string[]=[];
  if(rows.length<MIN_SAMPLE)limitations.push("Для повторяющегося рыночного паттерна требуется минимум 20 уникальных объявлений в сегменте; сейчас "+rows.length+".");
  limitations.push("Частота формулировок показывает распространённость, а не эффективность или конверсию.");
  limitations.push("Без подтверждённых просмотров и контактов нельзя утверждать, что паттерн повышает конверсию.");
  limitations.push("Для конкурентных фото доступно только число снимков: порядок, типы кадров и визуальные характеристики не собираются.");
  return{segment,uniqueListings:rows.length,evidence:rows.length>=MIN_SAMPLE?"REPEATED_OBSERVATION":"INSUFFICIENT_DATA",titlePatterns:build(titleDefs,"title"),recurringTitlePhrases:phrasePatterns(rows),descriptionPatterns:build(descDefs,"description"),photoEvidence:{listingsWithPhotoCount:photoRows.length,medianPhotoCount:median(photoCounts),sequenceAndVisualAnalysis:"NOT_AVAILABLE"},limitations};
 }).sort((a,b)=>b.uniqueListings-a.uniqueListings);
}
