export interface TitlePerformanceObservation {
 id:string; city:string|null; district:string|null; propertyType:string|null; rooms:number|null;
 areaSqm:number|null; priceRub:number|null; searchQuery:string|null; title:string|null;
 impressions:number|null; views:number|null; contacts:number|null;
 metricsWindowDays:number|null; metricsSourceVerified:boolean;
}
export type TitleFeatureKey="NUMERIC_DETAIL"|"LOCATION"|"RESIDENTIAL_COMPLEX"|"RENOVATION"|"FLOOR"|"LEGAL"|"PRICE"|"BENEFIT"|"URGENCY";
export interface TitleFeatureResult {
 key:TitleFeatureKey; label:string; listingsWith:number; listingsWithout:number;
 medianCtrWith:number|null; medianCtrWithout:number|null;
 medianViewsPerDayWith:number|null; medianViewsPerDayWithout:number|null;
 medianContactRateWith:number|null; medianContactRateWithout:number|null;
 evidence:"INSUFFICIENT_DATA"|"OBSERVATIONAL";
 limitations:string[];
}
export interface TitleIntelligenceReport {
 segment:string; uniqueListings:number; verifiedMetricListings:number;
 status:"INSUFFICIENT_DATA"|"OBSERVATIONAL";
 features:TitleFeatureResult[]; overallLimitations:string[];
}
const MIN_SAMPLE=20,MIN_ARM=10,MIN_WINDOW=7;
const defs:Record<TitleFeatureKey,{label:string;re:RegExp}>={
 NUMERIC_DETAIL:{label:"Цифры: площадь, комнатность или этаж",re:/\d+(?:[,.]\d+)?\s*(?:м²?|комн|этаж)?/i},
 LOCATION:{label:"Локация, район или метро",re:/(?:район|центр|метро|улиц|проспект|набережн|мкр)/i},
 RESIDENTIAL_COMPLEX:{label:"Название или упоминание ЖК",re:/\bжк\b|жилой комплекс/i},
 RENOVATION:{label:"Ремонт, отделка или состояние",re:/(?:ремонт|отделк|дизайн|состояни)/i},
 FLOOR:{label:"Этаж или этажность",re:/(?:этаж|этажн)/i},
 LEGAL:{label:"Юридические условия",re:/(?:собственник|документ|ипотек|обремен|свободная продажа)/i},
 PRICE:{label:"Цена или финансовые условия",re:/(?:₽|руб|млн|торг|цена)/i},
 BENEFIT:{label:"Преимущество или эмоциональный крючок",re:/(?:видов|панорам|простор|светл|уютн|террас|потолк|закрытая территор)/i},
 URGENCY:{label:"Срочность или специальное предложение",re:/(?:срочно|торг|акци|скидк|выгодн|только сегодня)/i}
};
function median(a:number[]):number|null{if(!a.length)return null;const s=[...a].sort((x,y)=>x-y),m=Math.floor(s.length/2);return s.length%2?(s[m]??null):((s[m-1]??0)+(s[m]??0))/2;}
function segmentKey(x:TitlePerformanceObservation):string|null{
 if(!x.city||!x.propertyType||x.rooms===null||!x.searchQuery)return null;
 const a=x.areaSqm??0,band=a<=0?"unknown":a<35?"<35":a<50?"35-49":a<70?"50-69":a<90?"70-89":"90+";
 return [x.city.trim().toLocaleLowerCase("ru"),x.propertyType,x.rooms,band,x.searchQuery.trim().toLocaleLowerCase("ru")].join("|");
}
export function analyzeTitlePerformance(input:readonly TitlePerformanceObservation[]):TitleIntelligenceReport[]{
 const groups=new Map<string,TitlePerformanceObservation[]>();
 for(const x of input){const key=segmentKey(x);if(!key||!x.title?.trim())continue;const g=groups.get(key)??[];g.push(x);groups.set(key,g);}
 return [...groups].map(([segment,raw]): TitleIntelligenceReport=>{
  const rows=[...new Map(raw.map(x=>[x.id,x])).values()];
  const verified=rows.filter(x=>x.metricsSourceVerified&&x.metricsWindowDays!==null&&x.metricsWindowDays>=MIN_WINDOW&&x.impressions!==null&&x.impressions>0&&x.views!==null&&x.views>=0&&x.contacts!==null&&x.contacts>=0);
  const features=(Object.entries(defs) as [TitleFeatureKey,{label:string;re:RegExp}][]).map(([key,d]):TitleFeatureResult=>{
   const yes=verified.filter(x=>d.re.test(x.title??"")),no=verified.filter(x=>!d.re.test(x.title??""));
   const enough=yes.length>=MIN_ARM&&no.length>=MIN_ARM;
   const ctr=(x:TitlePerformanceObservation)=>x.impressions!>0?x.views!/x.impressions!:0;
   const vpd=(x:TitlePerformanceObservation)=>x.views!/x.metricsWindowDays!;
   const cr=(x:TitlePerformanceObservation)=>x.views!>0?x.contacts!/x.views!:0;
   return{key,label:d.label,listingsWith:yes.length,listingsWithout:no.length,
    medianCtrWith:enough?median(yes.map(ctr)):null,medianCtrWithout:enough?median(no.map(ctr)):null,
    medianViewsPerDayWith:enough?median(yes.map(vpd)):null,medianViewsPerDayWithout:enough?median(no.map(vpd)):null,
    medianContactRateWith:enough?median(yes.map(cr)):null,medianContactRateWithout:enough?median(no.map(cr)):null,
    evidence:enough?"OBSERVATIONAL":"INSUFFICIENT_DATA",
    limitations:["CTR = просмотры / показы; сравнивать можно только одинаково определённые окна и метрики.","Наблюдаемая связь не доказывает, что именно заголовок вызвал результат; влияют фото, цена, позиция, продвижение, возраст объявления и спрос."]
   };
  });
  const overallLimitations:string[]=[];
  if(rows.length<MIN_SAMPLE)overallLimitations.push("В сегменте меньше 20 уникальных объявлений.");
  if(verified.length<MIN_SAMPLE)overallLimitations.push("Нет 20 объявлений с подтверждёнными метриками за сопоставимые окна минимум 7 дней.");
  overallLimitations.push("Высокие просмотры не равны высокому CTR: без показов нельзя измерить долю нажатий.");
  overallLimitations.push("Контакты/просмотры — следующий этап воронки, а не показатель клика по заголовку.");
  overallLimitations.push("Ручной импорт публичной карточки не содержит просмотров и показов конкурента. Неизвестные метрики не восстанавливаются и не оцениваются по косвенным признакам.");
  return{segment,uniqueListings:rows.length,verifiedMetricListings:verified.length,status:verified.length>=MIN_SAMPLE?"OBSERVATIONAL":"INSUFFICIENT_DATA",features,overallLimitations};
 }).sort((a,b)=>b.uniqueListings-a.uniqueListings);
}
