import type { PromotionRankObservation } from "../../application/promotion/promotion-cost-estimator.js";
interface QueryResult{rows:Array<Record<string,unknown>>}
interface Db{query(sql:string,params?:unknown[]):Promise<QueryResult>}
export class PostgresPromotionRankObservationStore{
 constructor(private readonly db:Db){}
 async listEligibleListings():Promise<Array<Record<string,unknown>>>{
  const result=await this.db.query(`SELECT l.id,l.external_item_id,p.property_type,p.rooms,p.area_m2,p.price_kopecks FROM listings l JOIN properties p ON p.id=l.property_id WHERE l.platform='avito' AND l.external_item_id IS NOT NULL AND l.state IN ('PUBLISHED','ACTIVE','PROMOTED','EXPIRING') AND p.status='AVAILABLE' AND p.rooms IS NOT NULL AND p.area_m2 IS NOT NULL AND p.price_kopecks IS NOT NULL ORDER BY l.updated_at DESC LIMIT 200`);
  return result.rows.map(r=>({id:String(r.id),externalItemId:String(r.external_item_id),propertyType:String(r.property_type),rooms:Number(r.rooms),areaSqm:Number(r.area_m2),priceRub:Number(r.price_kopecks)/100}));
 }
 async record(input:{listingId:string;searchQuery:string;city:string;searchPosition:number;windowFrom:string;windowTo:string;spendRub?:number;avitoQuoteRub?:number;placementType:"ORGANIC"|"PROMOTED"|"UNKNOWN";deviceType:"MOBILE"|"DESKTOP"|"UNKNOWN";sortOrder:"RELEVANCE"|"PRICE_ASC"|"PRICE_DESC"|"DATE_DESC"|"OTHER";searchFilters?:string}):Promise<PromotionRankObservation>{
  if(!/^[0-9a-f-]{36}$/i.test(input.listingId))throw new Error("Выберите объявление агентства из списка");
  const query=input.searchQuery.trim(),city=input.city.trim(),searchFilters=(input.searchFilters??"").trim();
  if(query.length<2||query.length>300||city.length<2||city.length>120)throw new Error("Укажите поисковый запрос и город");
  if(searchFilters.length>500)throw new Error("Описание фильтров не должно превышать 500 символов");
  if(!["ORGANIC","PROMOTED","UNKNOWN"].includes(input.placementType)||!["MOBILE","DESKTOP","UNKNOWN"].includes(input.deviceType)||!["RELEVANCE","PRICE_ASC","PRICE_DESC","DATE_DESC","OTHER"].includes(input.sortOrder))throw new Error("Некорректный контекст поискового замера");
  if(!Number.isSafeInteger(input.searchPosition)||input.searchPosition<1)throw new Error("Позиция должна быть целым числом от 1");
  const from=new Date(input.windowFrom),to=new Date(input.windowTo);
  if(!Number.isFinite(from.getTime())||!Number.isFinite(to.getTime())||to<=from)throw new Error("Период расходов указан неверно");
  const listing=await this.db.query(`SELECT l.id,l.external_item_id,p.property_type,p.rooms,p.area_m2,p.price_kopecks FROM listings l JOIN properties p ON p.id=l.property_id WHERE l.id=$1 AND l.platform='avito' AND l.external_item_id IS NOT NULL AND p.status='AVAILABLE' AND p.rooms IS NOT NULL AND p.area_m2 IS NOT NULL AND p.price_kopecks IS NOT NULL`,[input.listingId]);
  const row=listing.rows[0];if(!row)throw new Error("Объявление не найдено или характеристики объекта неполные");
  let spendKopecks:number,spendSource:"AVITO_STATS"|"MANUAL_ACCOUNT";
  let avitoQuoteKopecks:number|null=null;
  if(input.avitoQuoteRub!==undefined){if(!Number.isFinite(input.avitoQuoteRub)||input.avitoQuoteRub<0||input.avitoQuoteRub>100_000_000)throw new Error("Предложенная Avito сумма должна быть от 0 до 100 000 000 ₽");avitoQuoteKopecks=Math.round(input.avitoQuoteRub*100);if(!Number.isSafeInteger(avitoQuoteKopecks))throw new Error("Сумма предложения Avito слишком велика");}
  if(input.spendRub!==undefined){
   if(!Number.isFinite(input.spendRub)||input.spendRub<0||input.spendRub>100_000_000)throw new Error("Фактический расход должен быть от 0 до 100 000 000 ₽");
   spendKopecks=Math.round(input.spendRub*100);if(!Number.isSafeInteger(spendKopecks))throw new Error("Сумма расхода слишком велика");spendSource="MANUAL_ACCOUNT";
  }else{
   const metric=await this.db.query(`SELECT promo_spend_kopecks FROM metric_windows WHERE listing_id=$1 AND source='avito' AND window_from=$2 AND window_to=$3 ORDER BY captured_at DESC LIMIT 1`,[input.listingId,from.toISOString(),to.toISOString()]);
   const amount=metric.rows[0]?.promo_spend_kopecks;
   if(amount===null||amount===undefined)throw new Error("Нет точного окна статистики Avito с расходами на продвижение. Синхронизируйте статистику за этот период или внесите фактический расход из кабинета.");
   spendKopecks=Number(amount);if(!Number.isSafeInteger(spendKopecks)||spendKopecks<0)throw new Error("Статистика Avito вернула некорректную сумму продвижения");spendSource="AVITO_STATS";
  }
  const observedAt=new Date().toISOString();
  const result=await this.db.query(`INSERT INTO promotion_rank_observations(listing_id,external_item_id,search_query,city,property_type,rooms,area_sqm,price_rub,search_position,spend_kopecks,avito_quote_kopecks,spend_source,spend_window_from,spend_window_to,observed_at,placement_type,device_type,sort_order,search_filters) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19) RETURNING id,listing_id,external_item_id,search_query,city,property_type,rooms,area_sqm,price_rub,search_position,spend_kopecks,avito_quote_kopecks,spend_source,spend_window_from,spend_window_to,observed_at,placement_type,device_type,sort_order,search_filters`,[input.listingId,String(row.external_item_id),query,city,String(row.property_type),Number(row.rooms),Number(row.area_m2),Math.round(Number(row.price_kopecks)/100),input.searchPosition,spendKopecks,avitoQuoteKopecks,spendSource,from.toISOString(),to.toISOString(),observedAt,input.placementType,input.deviceType,input.sortOrder,searchFilters]);
  return this.map(result.rows[0]!);
 }
 async listObservations(limit=500):Promise<PromotionRankObservation[]>{
  const result=await this.db.query(`SELECT id,listing_id,external_item_id,search_query,city,property_type,rooms,area_sqm,price_rub,search_position,spend_kopecks,avito_quote_kopecks,spend_source,spend_window_from,spend_window_to,observed_at,placement_type,device_type,sort_order,search_filters FROM promotion_rank_observations ORDER BY observed_at DESC LIMIT $1`,[Math.max(1,Math.min(1000,Math.trunc(limit)))]);
  return result.rows.map(r=>this.map(r));
 }
 private map(r:Record<string,unknown>):PromotionRankObservation{return{id:String(r.id),listingId:String(r.listing_id),externalItemId:String(r.external_item_id),searchQuery:String(r.search_query),city:String(r.city),propertyType:String(r.property_type),rooms:Number(r.rooms),areaSqm:Number(r.area_sqm),priceRub:Number(r.price_rub),searchPosition:Number(r.search_position),spendKopecks:Number(r.spend_kopecks),avitoQuoteKopecks:r.avito_quote_kopecks===null?null:Number(r.avito_quote_kopecks),spendSource:r.spend_source==="AVITO_STATS"?"AVITO_STATS":"MANUAL_ACCOUNT",spendWindowFrom:new Date(String(r.spend_window_from)).toISOString(),spendWindowTo:new Date(String(r.spend_window_to)).toISOString(),observedAt:new Date(String(r.observed_at)).toISOString(),placementType:(r.placement_type==="ORGANIC"||r.placement_type==="PROMOTED"?r.placement_type:"UNKNOWN"),deviceType:(r.device_type==="MOBILE"||r.device_type==="DESKTOP"?r.device_type:"UNKNOWN"),sortOrder:(["RELEVANCE","PRICE_ASC","PRICE_DESC","DATE_DESC"].includes(String(r.sort_order))?String(r.sort_order):"OTHER") as PromotionRankObservation["sortOrder"],searchFilters:String(r.search_filters??"")};}
}
