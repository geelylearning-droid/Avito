import { createHash } from "node:crypto";

export interface DescriptionExperimentCandidate {
  listingId:string; city:string; district?:string; propertyType:string; rooms:number;
  areaSqm:number; priceRub:number;
  controlVersionId:string; variantVersionId:string;
  controlTitle:string; variantTitle:string;
  controlDescription:string; variantDescription:string;
  /** Operator-supplied baseline snapshots; null means explicitly unknown. */
  photoSetFingerprint:string|null;
  promotionState:string|null;
  availabilityState:string|null;
  listingAgeDays:number|null;
}
export interface DescriptionExperimentAssignment {
  listingId:string; pairId:string; stratum:string; arm:"CONTROL"|"VARIANT";
  contentVersionId:string; descriptionHash:string;
  baseline:{priceRub:number;photoSetFingerprint:string|null;promotionState:string|null;availabilityState:string|null;listingAgeDays:number|null};
}
export interface DescriptionExperimentPlan {
  experimentId:string;seed:string;assignments:DescriptionExperimentAssignment[];
  excludedListingIds:string[];matchedPairs:number;controlListings:number;variantListings:number;
  status:"READY"|"INSUFFICIENT_MATCHED_PAIRS";rules:string[];
}
const MIN_PAIRS=10;
const norm=(s:string)=>s.trim().toLocaleLowerCase("ru-RU").replace(/ё/g,"е").replace(/\s+/g," ");
const hash=(s:string)=>createHash("sha256").update(s).digest("hex");
function valid(x:DescriptionExperimentCandidate):boolean {
 return !!x.listingId&&!!x.city?.trim()&&!!x.propertyType?.trim()&&Number.isSafeInteger(x.rooms)&&x.rooms>=0&&
 Number.isFinite(x.areaSqm)&&x.areaSqm>0&&Number.isFinite(x.priceRub)&&x.priceRub>0&&
 !!x.controlVersionId&&!!x.variantVersionId&&x.controlVersionId!==x.variantVersionId&&
 !!x.controlTitle?.trim()&&norm(x.controlTitle)===norm(x.variantTitle)&&
 !!x.controlDescription?.trim()&&!!x.variantDescription?.trim()&&norm(x.controlDescription)!==norm(x.variantDescription)&&
 (x.listingAgeDays===null||(Number.isSafeInteger(x.listingAgeDays)&&x.listingAgeDays>=0));
}
function stratum(x:DescriptionExperimentCandidate):string {
 return JSON.stringify([norm(x.city),norm(x.district??"unknown"),norm(x.propertyType),x.rooms,
  Math.floor(x.areaSqm/10),Math.floor((x.priceRub/x.areaSqm)/50000)]);
}
/** Pair-randomizes comparable listings while changing description only. */
export function planDescriptionExperiment(experimentId:string,seed:string,candidates:readonly DescriptionExperimentCandidate[]):DescriptionExperimentPlan {
 if(!experimentId.trim()||experimentId.length>100||!seed.trim()||seed.length>120)
  throw new Error("Укажите ID эксперимента (до 100 символов) и seed (до 120 символов)");
 if(candidates.length>500)throw new Error("В одном эксперименте допускается не более 500 объявлений");
 const unique=new Map<string,DescriptionExperimentCandidate>(),duplicates=new Set<string>();
 for(const x of candidates){if(unique.has(x.listingId))duplicates.add(x.listingId);else unique.set(x.listingId,x);}
 const excluded=new Set<string>(duplicates),groups=new Map<string,DescriptionExperimentCandidate[]>();
 for(const x of unique.values()){
  if(duplicates.has(x.listingId)||!valid(x)){excluded.add(x.listingId);continue;}
  const key=stratum(x),rows=groups.get(key)??[];rows.push(x);groups.set(key,rows);
 }
 const assignments:DescriptionExperimentAssignment[]=[];
 for(const [key,rows] of groups){
  const ordered=[...rows].sort((a,b)=>hash(seed+"|"+key+"|"+a.listingId).localeCompare(hash(seed+"|"+key+"|"+b.listingId)));
  for(let i=0;i+1<ordered.length;i+=2){
   const left=ordered[i]!,right=ordered[i+1]!;
   const pairId=hash(seed+"|description-pair|"+key+"|"+left.listingId+"|"+right.listingId).slice(0,16);
   const variantLeft=hash(seed+"|description-arm|"+pairId).charCodeAt(0)%2===0;
   for(const [x,arm] of [[left,variantLeft?"VARIANT":"CONTROL"],[right,variantLeft?"CONTROL":"VARIANT"]] as const){
    const description=arm==="CONTROL"?x.controlDescription:x.variantDescription;
    assignments.push({listingId:x.listingId,pairId,stratum:key,arm,
     contentVersionId:arm==="CONTROL"?x.controlVersionId:x.variantVersionId,
     descriptionHash:hash(norm(description)),
     baseline:{priceRub:x.priceRub,photoSetFingerprint:x.photoSetFingerprint,promotionState:x.promotionState,
      availabilityState:x.availabilityState,listingAgeDays:x.listingAgeDays}});
   }
  }
  if(ordered.length%2)excluded.add(ordered[ordered.length-1]!.listingId);
 }
 const controlListings=assignments.filter(x=>x.arm==="CONTROL").length;
 const variantListings=assignments.length-controlListings;
 const matchedPairs=assignments.length/2;
 return {experimentId,seed,assignments,excludedListingIds:[...excluded].sort(),matchedPairs,controlListings,variantListings,
  status:matchedPairs>=MIN_PAIRS?"READY":"INSUFFICIENT_MATCHED_PAIRS",
  rules:[
   "Меняется только описание: заголовки контрольной и тестовой версий должны совпадать.",
   "Объявления объединяются в пары по городу, району, типу, комнатности, диапазону площади и цене за м².",
   "Внутри каждой пары одно объявление получает CONTROL, второе VARIANT; seed обеспечивает воспроизводимую рандомизацию.",
   "Для запуска требуется минимум 10 пар; меньшая выборка сохраняется только как недостаточная и не может быть запущена.",
   "Фото, цена, продвижение и доступность фиксируются как исходные контрольные условия; неизвестные значения остаются неизвестными.",
   "Любое изменение цены, фото, продвижения или доступности в периоде нужно отдельно зафиксировать как смешивающий фактор.",
   "План не публикует и не меняет объявления. Сотрудник вручную применяет версии и подтверждает периоды в Content Studio."
  ]};
}
