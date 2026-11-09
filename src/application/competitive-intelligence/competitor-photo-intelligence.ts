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
  propertyType: string | null;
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
  dimensions: { city: string; district: string; propertyType: string; rooms: number; searchQuery: string };
  listings: number;
  listingsWithPhotos: number;
  listingsWithPosition: number;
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
export function analyzeCompetitorPhotoCohorts(items: CompetitorPhotoCohortInput[]): CompetitorPhotoCohortReport[] {
  const groups=new Map<string,CompetitorPhotoCohortInput[]>();
  for(const item of items){
    if(!item.city||!item.district||!item.propertyType||item.rooms===null||!item.searchQuery) continue;
    const key=[item.city,item.district,item.propertyType,String(item.rooms),item.searchQuery].map(norm).join("|");
    const group=groups.get(key)??[];group.push(item);groups.set(key,group);
  }
  return [...groups.entries()].map(([key,all])=>{
    const byListing=new Map<string,CompetitorPhotoCohortInput>();
    for(const row of all){const previous=byListing.get(row.listingId);if(!previous||Date.parse(row.observedAt)>Date.parse(previous.observedAt))byListing.set(row.listingId,row);}
    const rows=[...byListing.values()];
    const withPhotos=rows.filter(row=>row.photos.some(photo=>photo.position===1));
    const positioned=rows.filter(row=>row.searchPosition!==null);
    const dates=rows.map(row=>Date.parse(row.observedAt)).filter(Number.isFinite);
    const start=dates.length?new Date(Math.min(...dates)).toISOString():null;
    const end=dates.length?new Date(Math.max(...dates)).toISOString():null;
    const spanDays=dates.length?Math.round((Math.max(...dates)-Math.min(...dates))/86400000):null;
    const aligned=spanDays!==null&&spanDays<=MAX_PERIOD_DAYS;
    const photoCaptureAligned=withPhotos.length>0&&withPhotos.every(row=>row.photoCapturedAt!==null&&
      Math.abs(Date.parse(row.photoCapturedAt)-Date.parse(row.observedAt))<=24*60*60*1000);
    const positionMedian=median(positioned.map(row=>row.searchPosition!));
    const higher=positionMedian===null?[]:positioned.filter(row=>row.searchPosition!<=positionMedian);
    const lower=positionMedian===null?[]:positioned.filter(row=>row.searchPosition!>positionMedian);
    const evidence=rows.length>=MIN_COHORT&&withPhotos.length>=MIN_COHORT&&positioned.length>=MIN_COHORT&&
      higher.length>=MIN_PER_VISIBILITY_GROUP&&lower.length>=MIN_PER_VISIBILITY_GROUP&&aligned&&photoCaptureAligned
      ?"REPEATED_OBSERVATION" as const:"INSUFFICIENT_DATA" as const;
    const limitations:string[]=[];
    if(rows.length<MIN_COHORT)limitations.push("Меньше 20 уникальных объявлений в сопоставимой когорте.");
    if(withPhotos.length<MIN_COHORT)limitations.push("Недостаточно объявлений с подтверждённым порядком фотографий.");
    if(positioned.length<MIN_COHORT)limitations.push("Недостаточно замеров позиции в одинаковом поисковом контексте.");
    if(higher.length<MIN_PER_VISIBILITY_GROUP||lower.length<MIN_PER_VISIBILITY_GROUP)limitations.push("Недостаточно объявлений в одной из групп наблюдаемой видимости.");
    if(!aligned)limitations.push("Период наблюдений превышает 30 дней или не подтверждён.");
    if(!photoCaptureAligned)limitations.push("Фотографии зафиксированы не в пределах 24 часов от замера позиции; сравнение видимости недопустимо.");
    limitations.push("Частота сцены показывает распространённость, а не CTR или конверсию.");
    limitations.push("Позиция в выдаче не доказывает, что её вызвали фотографии; на неё влияют цена, продвижение, возраст и другие факторы.");
    const dimensions={city:rows[0]?.city??"",district:rows[0]?.district??"",propertyType:rows[0]?.propertyType??"",rooms:rows[0]?.rooms??0,searchQuery:rows[0]?.searchQuery??""};
    return {key,segment:[dimensions.city,dimensions.district,dimensions.propertyType,dimensions.rooms+" комн.",dimensions.searchQuery].join(" · "),
      dimensions,listings:rows.length,listingsWithPhotos:withPhotos.length,listingsWithPosition:positioned.length,
      observationPeriod:{start,end,spanDays,aligned,photoCaptureAligned},evidence,
      groups:evidence==="REPEATED_OBSERVATION"?[
        buildVisibilityGroup("HIGHER_OBSERVED_VISIBILITY",higher),
        buildVisibilityGroup("LOWER_OBSERVED_VISIBILITY",lower),
      ]:[],limitations};
  }).sort((a,b)=>b.listings-a.listings||a.segment.localeCompare(b.segment,"ru"));
}
