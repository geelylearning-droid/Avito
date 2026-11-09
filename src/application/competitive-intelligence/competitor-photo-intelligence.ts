export const COMPETITOR_PHOTO_SCENES = [
  "LIVING_ROOM", "KITCHEN", "BEDROOM", "BATHROOM", "FLOORPLAN",
  "BUILDING", "ENTRANCE", "YARD", "VIEW", "PARKING", "INFRASTRUCTURE", "MAP", "OTHER",
] as const;
export type CompetitorPhotoScene = typeof COMPETITOR_PHOTO_SCENES[number];

export interface CompetitorPhotoDescriptor {
  position: number;
  fileName: string;
  sha256: string;
  scene: CompetitorPhotoScene;
  qualityScore: number;
  brightnessScore: number;
  clutterScore: number;
  informationScore: number;
  hasTextOverlay: boolean;
  hasWatermark: boolean;
  width: number | null;
  height: number | null;
  visualFeedback: string;
  modelConfidence: number;
}
export interface CompetitorPhotoCohortInput {
  listingId: string;
  snapshotId: string;
  city: string | null;
  district: string | null;
  residentialComplex: string | null;
  propertyType: string | null;
  areaSqm: number | null;
  priceRub: number | null;
  rooms: number | null;
  searchQuery: string | null;
  searchPosition: number | null;
  observedAt: string;
  photoCapturedAt: string | null;
  photos: CompetitorPhotoDescriptor[];
}
export interface PhotoRoleCount { scene: CompetitorPhotoScene; listings: number; share: number; }
export interface CompetitorPhotoVisibilityGroup {
  label: "HIGHER_OBSERVED_VISIBILITY" | "LOWER_OBSERVED_VISIBILITY";
  listings: number;
  coverScenes: PhotoRoleCount[];
  firstFiveSequence: Array<{ position: number; scene: CompetitorPhotoScene; listings: number; share: number }>;
  averageQuality: number | null;
}
export interface CompetitorPhotoCohortReport {
  key: string;
  segment: string;
  dimensions: { city: string; district: string; residentialComplex: string | null; propertyType: string; rooms: number; searchQuery: string; medianAreaSqm: number | null; medianPricePerSqmRub: number | null };
  listings: number;
  listingsWithPhotos: number;
  listingsWithPosition: number;
  listingsWithAreaAndPrice: number;
  observationPeriod: { start: string | null; end: string | null; spanDays: number | null; aligned: boolean; photoCaptureAligned: boolean };
  evidence: "REPEATED_OBSERVATION" | "INSUFFICIENT_DATA";
  groups: CompetitorPhotoVisibilityGroup[];
  limitations: string[];
}

const MIN_COHORT = 20;
const MIN_PER_VISIBILITY_GROUP = 5;
const MAX_PERIOD_DAYS = 30;
const round = (value: number): number => Math.round(value * 1000) / 1000;
const median = (values: number[]): number | null => {
  if (!values.length) return null;
  const sorted = [...values].sort((a,b)=>a-b), middle = Math.floor(sorted.length/2);
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle-1]!+sorted[middle]!)/2;
};
const norm = (value: string): string => value.trim().toLocaleLowerCase("ru").replace(/ё/g,"е");

function countScenes(photos: CompetitorPhotoDescriptor[], denominator: number): PhotoRoleCount[] {
  const counts = new Map<CompetitorPhotoScene, Set<string>>();
  for (const photo of photos) {
    const ids = counts.get(photo.scene) ?? new Set<string>();
    ids.add(String((photo as CompetitorPhotoDescriptor & { listingId?: string }).listingId ?? photo.sha256));
    counts.set(photo.scene, ids);
  }
  return [...counts.entries()].map(([scene, ids])=>({scene,listings:ids.size,share:denominator?round(ids.size/denominator):0}))
    .sort((a,b)=>b.listings-a.listings||a.scene.localeCompare(b.scene));
}

function buildVisibilityGroup(
  label: CompetitorPhotoVisibilityGroup["label"],
  rows: CompetitorPhotoCohortInput[],
): CompetitorPhotoVisibilityGroup {
  const firstPhotos = rows.flatMap(row=>row.photos.filter(photo=>photo.position===1).map(photo=>({...photo, listingId:row.listingId})));
  const coverScenes = countScenes(firstPhotos, rows.length);
  const firstFiveSequence: CompetitorPhotoVisibilityGroup["firstFiveSequence"] = [];
  for (let position=1;position<=5;position++) {
    const positionPhotos=rows.flatMap(row=>row.photos.filter(photo=>photo.position===position).map(photo=>({...photo,listingId:row.listingId})));
    const byScene=new Map<CompetitorPhotoScene,Set<string>>();
    for(const photo of positionPhotos){const ids=byScene.get(photo.scene)??new Set<string>();ids.add(photo.listingId);byScene.set(photo.scene,ids);}
    for(const [scene,ids] of byScene) firstFiveSequence.push({position,scene,listings:ids.size,share:rows.length?round(ids.size/rows.length):0});
  }
  const quality=firstPhotos.map(x=>x.qualityScore).filter(Number.isFinite);
  return {label,listings:rows.length,coverScenes,firstFiveSequence,averageQuality:quality.length?round(quality.reduce((a,b)=>a+b,0)/quality.length):null};
}

/** Descriptive market observation only: visibility is observed search position, never CTR or causal photo impact. */
function pricePerSqm(row:CompetitorPhotoCohortInput):number|null {
 return row.areaSqm!==null&&row.areaSqm>0&&row.priceRub!==null&&row.priceRub>0?row.priceRub/row.areaSqm:null;
}
function compatiblePhotoSegment(anchor:CompetitorPhotoCohortInput,row:CompetitorPhotoCohortInput):boolean {
 if(anchor.residentialComplex&&row.residentialComplex&&norm(anchor.residentialComplex)!==norm(row.residentialComplex))return false;
 if(anchor.areaSqm!==null&&row.areaSqm!==null&&Math.abs(row.areaSqm-anchor.areaSqm)/anchor.areaSqm>0.2)return false;
 const a=pricePerSqm(anchor),b=pricePerSqm(row);
 if(a!==null&&b!==null&&Math.abs(b-a)/a>0.2)return false;
 return true;
}
function medianNullable(values:Array<number|null>):number|null {
 return median(values.filter((value):value is number=>value!==null&&Number.isFinite(value)));
}

/** Descriptive market observation only: visibility is observed search position, never CTR or causal photo impact. */
export function analyzeCompetitorPhotoCohorts(items: CompetitorPhotoCohortInput[]): CompetitorPhotoCohortReport[] {
 const baseGroups=new Map<string,CompetitorPhotoCohortInput[]>();
 for(const item of items){
  if(!item.city||!item.district||!item.propertyType||item.rooms===null||!item.searchQuery)continue;
  const key=[item.city,item.district,item.propertyType,String(item.rooms),item.searchQuery].map(norm).join("|");
  const group=baseGroups.get(key)??[];group.push(item);baseGroups.set(key,group);
 }
 const reports:CompetitorPhotoCohortReport[]=[];
 for(const [baseKey,observations] of baseGroups){
  const latestByListing=new Map<string,CompetitorPhotoCohortInput>();
  for(const row of observations){const previous=latestByListing.get(row.listingId);if(!previous||Date.parse(row.observedAt)>Date.parse(previous.observedAt))latestByListing.set(row.listingId,row);}
  const unique=[...latestByListing.values()].sort((a,b)=>{
   const completeness=(row:CompetitorPhotoCohortInput)=>(row.areaSqm!==null?1:0)+(pricePerSqm(row)!==null?1:0)+(row.residentialComplex?1:0);
   return completeness(b)-completeness(a)||Date.parse(a.observedAt)-Date.parse(b.observedAt);
  });
  const clusters:CompetitorPhotoCohortInput[][]=[];
  for(const row of unique){
   const cluster=clusters.find(candidate=>compatiblePhotoSegment(candidate[0]!,row));
   if(cluster)cluster.push(row);else clusters.push([row]);
  }
  clusters.forEach((rows,clusterIndex)=>{
   const withPhotos=rows.filter(row=>row.photos.some(photo=>photo.position===1));
   const positioned=rows.filter(row=>row.searchPosition!==null);
   const areaPrice=rows.filter(row=>row.areaSqm!==null&&pricePerSqm(row)!==null);
   const dates=rows.map(row=>Date.parse(row.observedAt)).filter(Number.isFinite);
   const start=dates.length?new Date(Math.min(...dates)).toISOString():null;
   const end=dates.length?new Date(Math.max(...dates)).toISOString():null;
   const spanMs=dates.length?Math.max(...dates)-Math.min(...dates):null;
   const spanDays=spanMs===null?null:Math.round(spanMs/86400000);
   const aligned=spanMs!==null&&spanMs<=MAX_PERIOD_DAYS*86400000;
   const photoCaptureAligned=withPhotos.length>0&&withPhotos.every(row=>row.photoCapturedAt!==null&&
    Math.abs(Date.parse(row.photoCapturedAt)-Date.parse(row.observedAt))<=24*60*60*1000);
   const positionMedian=median(positioned.map(row=>row.searchPosition!));
   const higher=positionMedian===null?[]:positioned.filter(row=>row.searchPosition!<=positionMedian);
   const lower=positionMedian===null?[]:positioned.filter(row=>row.searchPosition!>positionMedian);
   const evidence=rows.length>=MIN_COHORT&&withPhotos.length>=MIN_COHORT&&positioned.length>=MIN_COHORT&&
    areaPrice.length>=MIN_COHORT&&areaPrice.length===rows.length&&higher.length>=MIN_PER_VISIBILITY_GROUP&&lower.length>=MIN_PER_VISIBILITY_GROUP&&aligned&&photoCaptureAligned
    ?"REPEATED_OBSERVATION" as const:"INSUFFICIENT_DATA" as const;
   const limitations:string[]=[];
   if(rows.length<MIN_COHORT)limitations.push("Меньше 20 уникальных объявлений в сопоставимой когорте.");
   if(withPhotos.length<MIN_COHORT)limitations.push("Недостаточно объявлений с подтверждённым порядком фотографий.");
   if(positioned.length<MIN_COHORT)limitations.push("Недостаточно замеров позиции в одинаковом поисковом контексте.");
   if(areaPrice.length<MIN_COHORT)limitations.push("Недостаточно объявлений с подтверждёнными площадью и ценой для сравнения цены за м².");
   else if(areaPrice.length<rows.length)limitations.push("Не у всех объявлений в группе подтверждены площадь и цена; выборка не считается полностью сопоставимой.");
   if(higher.length<MIN_PER_VISIBILITY_GROUP||lower.length<MIN_PER_VISIBILITY_GROUP)limitations.push("Недостаточно объявлений в одной из групп наблюдаемой видимости.");
   if(!aligned)limitations.push("Период наблюдений превышает 30 дней или не подтверждён.");
   if(!photoCaptureAligned)limitations.push("Фотографии зафиксированы не в пределах 24 часов от замера позиции; сравнение видимости недопустимо.");
   limitations.push("Частота сцены показывает распространённость, а не CTR или конверсию.");
   limitations.push("Позиция в выдаче не доказывает, что её вызвали фотографии; на неё влияют цена, продвижение, возраст и другие факторы.");
   const first=rows[0];
   const dimensions={city:first?.city??"",district:first?.district??"",residentialComplex:first?.residentialComplex??null,
    propertyType:first?.propertyType??"",rooms:first?.rooms??0,searchQuery:first?.searchQuery??"",
    medianAreaSqm:medianNullable(rows.map(row=>row.areaSqm)),medianPricePerSqmRub:medianNullable(rows.map(pricePerSqm))};
   reports.push({key:baseKey+"|"+clusterIndex,segment:[dimensions.city,dimensions.district,dimensions.residentialComplex??"ЖК не указан",
    dimensions.propertyType,dimensions.rooms+" комн.",dimensions.medianAreaSqm===null?"площадь не указана":Math.round(dimensions.medianAreaSqm)+" м²",
    dimensions.medianPricePerSqmRub===null?"цена/м² не указана":Math.round(dimensions.medianPricePerSqmRub).toLocaleString("ru-RU")+" ₽/м²",dimensions.searchQuery].join(" · "),
    dimensions,listings:rows.length,listingsWithPhotos:withPhotos.length,listingsWithPosition:positioned.length,
    listingsWithAreaAndPrice:areaPrice.length,observationPeriod:{start,end,spanDays,aligned,photoCaptureAligned},evidence,
    groups:evidence==="REPEATED_OBSERVATION"?[
     buildVisibilityGroup("HIGHER_OBSERVED_VISIBILITY",higher),
     buildVisibilityGroup("LOWER_OBSERVED_VISIBILITY",lower),
    ]:[],limitations});
  });
 }
 return reports.sort((a,b)=>b.listings-a.listings||a.segment.localeCompare(b.segment,"ru"));
}
