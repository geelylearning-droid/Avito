import type { CompetitorRoomType } from "./competitor-photo-intelligence.js";

export type VisualEvidence = "INSUFFICIENT_DATA" | "REPEATED_OBSERVATION";
export interface CompetitorVisualObservation {
  listingId: string;
  city: string | null;
  propertyType: string | null;
  rooms: number | null;
  district: string | null;
  areaSqm: number | null;
  priceRub: number | null;
  observedAt: string | null;
  photoId: string;
  position: number;
  isCover: boolean;
  analysisStatus: string;
  roomType: CompetitorRoomType | null;
  scene: "INTERIOR" | "EXTERIOR" | "FLOORPLAN" | "OTHER" | null;
  visualQualityScore: number | null;
  brightnessScore: number | null;
  clutterScore: number | null;
  attractivenessScore: number | null;
  informationScore: number | null;
  hasTextOverlay: boolean | null;
  hasWatermark: boolean | null;
}
export interface VisualPattern {
  key: string;
  label: string;
  listings: number;
  denominator: number;
  prevalence: number;
  evidence: VisualEvidence;
  source: "FREQUENCY_ONLY";
}
export interface VisualScoreSummary {
  roomType: string;
  analyzedPhotos: number;
  meanQuality: number | null;
  meanBrightness: number | null;
  meanClutter: number | null;
  meanAttractiveness: number | null;
  meanInformation: number | null;
  textOverlayCount: number;
  watermarkCount: number;
}
export interface CompetitorVisualReport {
  segment: string;
  dimensions: { city: string; propertyType: string; rooms: number; district: string; areaBand: string; pricePerSqmBand: string };
  uniqueListings: number;
  listingsWithPhotos: number;
  analyzedListings: number;
  analyzedPhotos: number;
  observationPeriod: { start: string | null; end: string | null; spanDays: number | null; aligned: boolean };
  evidence: VisualEvidence;
  roomTypePatterns: VisualPattern[];
  firstPositionPatterns: VisualPattern[];
  explicitCoverPatterns: VisualPattern[];
  scoreSummaries: VisualScoreSummary[];
  limitations: string[];
}
const MIN_LISTINGS = 20;
const MIN_OCCURRENCES = 5;
const MIN_SHARE = 0.2;
const MAX_PERIOD_DAYS = 30;
const ROOM_LABELS: Record<CompetitorRoomType, string> = {
  LIVING_ROOM: "Гостиная", KITCHEN: "Кухня", BEDROOM: "Спальня", BATHROOM: "Санузел",
  FLOORPLAN: "Планировка", EXTERIOR: "Экстерьер", VIEW: "Вид из окна", BUILDING: "Здание",
  ENTRANCE: "Входная группа", BALCONY: "Балкон", PARKING: "Парковка", YARD: "Двор",
  INFRASTRUCTURE: "Инфраструктура", OTHER: "Другое",
};
function norm(value: string | null): string { return (value ?? "").trim().toLocaleLowerCase("ru").replace(/ё/g,"е").replace(/\s+/g," "); }
function areaBand(value: number | null): string {
  if (value === null || !Number.isFinite(value) || value <= 0) return "unknown";
  return value < 35 ? "under-35" : value < 50 ? "35-49" : value < 70 ? "50-69" : value < 90 ? "70-89" : "90-plus";
}
function priceBand(row: CompetitorVisualObservation): string {
  if (row.areaSqm === null || row.priceRub === null || row.areaSqm <= 0 || row.priceRub <= 0) return "unknown";
  const value = row.priceRub / row.areaSqm;
  return value < 150000 ? "under-150k" : value < 250000 ? "150-249k" : value < 400000 ? "250-399k" : "400k-plus";
}
function mean(values: Array<number | null>): number | null {
  const valid = values.filter((x): x is number => x !== null && Number.isFinite(x));
  return valid.length ? valid.reduce((a,b)=>a+b,0)/valid.length : null;
}
function pattern(key:string,label:string,count:number,total:number,aligned:boolean):VisualPattern {
  return {key,label,listings:count,denominator:total,prevalence:total?count/total:0,
    evidence:aligned&&total>=MIN_LISTINGS&&count>=MIN_OCCURRENCES&&count/total>=MIN_SHARE?"REPEATED_OBSERVATION":"INSUFFICIENT_DATA",
    source:"FREQUENCY_ONLY"};
}
function makePeriod(rows: CompetitorVisualObservation[]): CompetitorVisualReport["observationPeriod"] {
  const dates = [...new Set(rows.map(x=>x.observedAt).filter((x):x is string=>!!x&&Number.isFinite(Date.parse(x))))].map(Date.parse);
  if (!dates.length) return {start:null,end:null,spanDays:null,aligned:false};
  const min=Math.min(...dates),max=Math.max(...dates),spanDays=Math.ceil((max-min)/86400000);
  return {start:new Date(min).toISOString(),end:new Date(max).toISOString(),spanDays,aligned:spanDays<=MAX_PERIOD_DAYS};
}
function listingPresencePattern(rows: CompetitorVisualObservation[], field: "roomType" | "first" | "cover", aligned: boolean): VisualPattern[] {
  const listingMap = new Map<string, Set<string>>();
  const eligible = new Set<string>();
  for (const row of rows) {
    if (row.analysisStatus !== "COMPLETED" || !row.roomType) continue;
    if (field === "first" && row.position !== 1) continue;
    if (field === "cover" && !row.isCover) continue;
    eligible.add(row.listingId);
    const set=listingMap.get(row.roomType)??new Set<string>();set.add(row.listingId);listingMap.set(row.roomType,set);
  }
  const denominator=eligible.size;
  return [...listingMap].map(([type,ids])=>pattern(type,ROOM_LABELS[type as CompetitorRoomType],ids.size,denominator,aligned))
    .sort((a,b)=>b.listings-a.listings||a.label.localeCompare(b.label,"ru"));
}
function scoreSummaries(rows: CompetitorVisualObservation[]): VisualScoreSummary[] {
  const grouped = new Map<string, CompetitorVisualObservation[]>();
  for (const row of rows) if (row.analysisStatus === "COMPLETED" && row.roomType) {
    const list=grouped.get(row.roomType)??[];list.push(row);grouped.set(row.roomType,list);
  }
  return [...grouped].map(([type,items])=>({
    roomType:ROOM_LABELS[type as CompetitorRoomType],analyzedPhotos:items.length,
    meanQuality:mean(items.map(x=>x.visualQualityScore)),
    meanBrightness:mean(items.map(x=>x.brightnessScore)),
    meanClutter:mean(items.map(x=>x.clutterScore)),
    meanAttractiveness:mean(items.map(x=>x.attractivenessScore)),
    meanInformation:mean(items.map(x=>x.informationScore)),
    textOverlayCount:items.filter(x=>x.hasTextOverlay===true).length,
    watermarkCount:items.filter(x=>x.hasWatermark===true).length,
  })).sort((a,b)=>b.analyzedPhotos-a.analyzedPhotos);
}
export function analyzeCompetitorVisualPatterns(input: readonly CompetitorVisualObservation[]): CompetitorVisualReport[] {
  const latest = new Map<string, CompetitorVisualObservation[]>();
  for (const row of input) {
    if (!row.city || !row.propertyType || row.rooms === null) continue;
    const key=[norm(row.city),norm(row.propertyType),row.rooms,norm(row.district)||"unknown",areaBand(row.areaSqm),priceBand(row)].join("|");
    const list=latest.get(key)??[];list.push(row);latest.set(key,list);
  }
  return [...latest].map(([segment,raw]): CompetitorVisualReport => {
    const perListing=new Map<string,CompetitorVisualObservation[]>();
    for(const row of raw){const list=perListing.get(row.listingId)??[];list.push(row);perListing.set(row.listingId,list);}
    const deduped=[...perListing.values()].flatMap(items=>{
      const galleryTime=Math.max(...items.map(x=>Date.parse(x.observedAt??"")||0));
      return items.filter(x=>(Date.parse(x.observedAt??"")||0)===galleryTime);
    });
    const listings=[...new Set(deduped.map(x=>x.listingId))];
    const period=makePeriod(deduped);
    const analyzedListings=new Set(deduped.filter(x=>x.analysisStatus==="COMPLETED").map(x=>x.listingId)).size;
    const analyzedPhotos=deduped.filter(x=>x.analysisStatus==="COMPLETED").length;
    const dims=deduped[0]!;
    const dimensions={city:norm(dims.city),propertyType:norm(dims.propertyType),rooms:dims.rooms!,district:norm(dims.district)||"unknown",areaBand:areaBand(dims.areaSqm),pricePerSqmBand:priceBand(dims)};
    const limitations:string[]=[];
    if(listings.length<MIN_LISTINGS)limitations.push("Недостаточно уникальных объявлений: "+listings.length+" из необходимых "+MIN_LISTINGS+".");
    if(!period.aligned)limitations.push("Наблюдения отсутствуют или распределены более чем на 30 дней; период не считается сопоставимым.");
    if(analyzedListings<MIN_LISTINGS)limitations.push("Недостаточно объявлений с завершённым визуальным анализом: "+analyzedListings+".");
    limitations.push("Знаменатель частот — только объявления, для которых соответствующий признак действительно наблюдался.");
    limitations.push("Результаты показывают распространённость визуальных решений, а не их влияние на просмотры, обращения или сделки.");
    limitations.push("Визуальная привлекательность — субъективная оценка модели, не вероятность клика или конверсии.");
    limitations.push("Сравнение не учитывает скрытые различия продвижения, возраста объявления и качества исходной съёмки.");
    const aligned=period.aligned&&analyzedListings>=MIN_LISTINGS;
    return {
      segment,dimensions,uniqueListings:listings.length,listingsWithPhotos:listings.length,
      analyzedListings,analyzedPhotos,observationPeriod:period,
      evidence:aligned&&listings.length>=MIN_LISTINGS?"REPEATED_OBSERVATION":"INSUFFICIENT_DATA",
      roomTypePatterns:listingPresencePattern(deduped,"roomType",aligned),
      firstPositionPatterns:listingPresencePattern(deduped,"first",aligned),
      explicitCoverPatterns:listingPresencePattern(deduped,"cover",aligned),
      scoreSummaries:scoreSummaries(deduped),limitations,
    };
  }).sort((a,b)=>b.uniqueListings-a.uniqueListings);
}
