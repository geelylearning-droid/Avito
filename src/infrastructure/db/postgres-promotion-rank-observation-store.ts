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
 async listIntegratedObservations(limit=300):Promise<Array<Record<string,unknown>>>{
  const result=await this.db.query(`SELECT
    o.id,o.listing_id,o.external_item_id,o.search_query,o.city,o.property_type,o.rooms,o.area_sqm,o.price_rub,
    o.search_position,o.spend_kopecks,o.spend_source,o.spend_window_from,o.spend_window_to,o.observed_at,
    o.placement_type,o.device_type,o.sort_order,o.search_filters,o.avito_quote_kopecks,
    m.impressions AS avito_impressions,m.views AS avito_views,m.contacts AS avito_contacts,
    m.promo_spend_kopecks AS synced_promo_spend_kopecks,m.captured_at AS stats_captured_at,
    cv.content_version_id AS live_content_version_id,cv.title AS live_content_title,cv.description AS live_content_description,cv.assignment_covers_window,
    crm.crm_event_count,crm.crm_contacts,crm.qualified_leads,crm.responded_contacts,crm.avg_first_response_seconds,
    vas.fetched_at AS vas_fetched_at,vas.services AS vas_services,
    cpx.fetched_at AS cpx_fetched_at,cpx.action_type_id,cpx.selected_type,
    cpx.manual_recommended_bid_kopecks,cpx.manual_min_bid_kopecks,cpx.manual_max_bid_kopecks,
    cpx.auto_min_budget_kopecks,cpx.auto_max_budget_kopecks
   FROM promotion_rank_observations o
   LEFT JOIN LATERAL (
     SELECT impressions,views,contacts,promo_spend_kopecks,captured_at
     FROM metric_windows
     WHERE listing_id=o.listing_id AND source='avito'
       AND window_from=o.spend_window_from AND window_to=o.spend_window_to
     ORDER BY captured_at DESC LIMIT 1
   ) m ON true
   LEFT JOIN LATERAL (
     SELECT a.content_version_id,c.title,c.description,
       (a.starts_at<=o.spend_window_from AND (a.ends_at IS NULL OR a.ends_at>=o.spend_window_to)) AS assignment_covers_window
     FROM listing_content_assignments a
     JOIN content_versions c ON c.id=a.content_version_id
     WHERE a.listing_id=o.listing_id
       AND a.starts_at<o.spend_window_to
       AND COALESCE(a.ends_at,'infinity'::timestamptz)>o.spend_window_from
     ORDER BY a.starts_at DESC LIMIT 1
   ) cv ON true
   LEFT JOIN LATERAL (
     SELECT COUNT(*)::int AS crm_event_count,
       COUNT(*) FILTER(WHERE stage='CONTACT')::int AS crm_contacts,
       COUNT(*) FILTER(WHERE stage='QUALIFIED')::int AS qualified_leads,
       COUNT(*) FILTER(WHERE stage='CONTACT' AND first_response_seconds IS NOT NULL)::int AS responded_contacts,
       AVG(first_response_seconds) FILTER(WHERE stage='CONTACT' AND first_response_seconds IS NOT NULL) AS avg_first_response_seconds
     FROM lead_events WHERE listing_id=o.listing_id AND source='crm'
       AND occurred_at>=o.spend_window_from AND occurred_at<o.spend_window_to
   ) crm ON true
   LEFT JOIN LATERAL (
     SELECT s.fetched_at,
       COALESCE(jsonb_agg(jsonb_build_object('slug',i.slug,'priceRub',i.price_kopecks/100.0,'priceOldRub',CASE WHEN i.price_old_kopecks IS NULL THEN NULL ELSE i.price_old_kopecks/100.0 END)) FILTER(WHERE i.slug IS NOT NULL),'[]'::jsonb) AS services
     FROM promotion_vas_price_snapshots s LEFT JOIN promotion_vas_price_items i ON i.snapshot_id=s.id
     WHERE s.listing_id=o.listing_id AND s.fetched_at<=o.observed_at
     GROUP BY s.id,s.fetched_at ORDER BY s.fetched_at DESC LIMIT 1
   ) vas ON true
   LEFT JOIN LATERAL (
     SELECT fetched_at,action_type_id,selected_type,manual_recommended_bid_kopecks,manual_min_bid_kopecks,
       manual_max_bid_kopecks,auto_min_budget_kopecks,auto_max_budget_kopecks
     FROM promotion_cpx_snapshots WHERE listing_id=o.listing_id AND fetched_at<=o.observed_at
     ORDER BY fetched_at DESC LIMIT 1
   ) cpx ON true
   ORDER BY o.observed_at DESC LIMIT $1`,[Math.max(1,Math.min(500,Math.trunc(limit)))]);
  return result.rows.map(r=>({
   id:String(r.id),listingId:String(r.listing_id),externalItemId:String(r.external_item_id),
   searchQuery:String(r.search_query),city:String(r.city),propertyType:String(r.property_type),rooms:Number(r.rooms),
   areaSqm:Number(r.area_sqm),priceRub:Number(r.price_rub),searchPosition:Number(r.search_position),
   spendRub:Number(r.spend_kopecks)/100,spendSource:String(r.spend_source),
   spendWindowFrom:new Date(String(r.spend_window_from)).toISOString(),spendWindowTo:new Date(String(r.spend_window_to)).toISOString(),
   observedAt:new Date(String(r.observed_at)).toISOString(),placementType:String(r.placement_type),
   deviceType:String(r.device_type),sortOrder:String(r.sort_order),searchFilters:String(r.search_filters??""),
   avitoQuoteRub:r.avito_quote_kopecks==null?null:Number(r.avito_quote_kopecks)/100,
   avitoStats:r.stats_captured_at==null?null:{capturedAt:new Date(String(r.stats_captured_at)).toISOString(),
    impressions:r.avito_impressions==null?null:Number(r.avito_impressions),views:r.avito_views==null?null:Number(r.avito_views),
    contacts:r.avito_contacts==null?null:Number(r.avito_contacts),promoSpendRub:r.synced_promo_spend_kopecks==null?null:Number(r.synced_promo_spend_kopecks)/100},
   liveContent:r.live_content_version_id==null?null:{versionId:String(r.live_content_version_id),title:String(r.live_content_title),description:String(r.live_content_description??''),assignmentCoversWindow:r.assignment_covers_window===true},
   crm:r.crm_event_count==null||Number(r.crm_event_count)===0?null:{events:Number(r.crm_event_count),contacts:Number(r.crm_contacts),
    qualifiedLeads:Number(r.qualified_leads),respondedContacts:Number(r.responded_contacts),
    avgFirstResponseSeconds:r.avg_first_response_seconds==null?null:Number(r.avg_first_response_seconds)},
   vas:r.vas_fetched_at==null?null:{fetchedAt:new Date(String(r.vas_fetched_at)).toISOString(),services:r.vas_services},
   cpx:r.cpx_fetched_at==null?null:{fetchedAt:new Date(String(r.cpx_fetched_at)).toISOString(),actionTypeId:Number(r.action_type_id),
    selectedType:String(r.selected_type),manualRecommendedBidRub:r.manual_recommended_bid_kopecks==null?null:Number(r.manual_recommended_bid_kopecks)/100,
    manualMinBidRub:r.manual_min_bid_kopecks==null?null:Number(r.manual_min_bid_kopecks)/100,
    manualMaxBidRub:r.manual_max_bid_kopecks==null?null:Number(r.manual_max_bid_kopecks)/100,
    autoMinBudgetRub:r.auto_min_budget_kopecks==null?null:Number(r.auto_min_budget_kopecks)/100,
    autoMaxBudgetRub:r.auto_max_budget_kopecks==null?null:Number(r.auto_max_budget_kopecks)/100}
  }));
 }
 async listObservations(limit=500):Promise<PromotionRankObservation[]>{
  const result=await this.db.query(`SELECT id,listing_id,external_item_id,search_query,city,property_type,rooms,area_sqm,price_rub,search_position,spend_kopecks,avito_quote_kopecks,spend_source,spend_window_from,spend_window_to,observed_at,placement_type,device_type,sort_order,search_filters FROM promotion_rank_observations ORDER BY observed_at DESC LIMIT $1`,[Math.max(1,Math.min(1000,Math.trunc(limit)))]);
  return result.rows.map(r=>this.map(r));
 }
 private map(r:Record<string,unknown>):PromotionRankObservation{return{id:String(r.id),listingId:String(r.listing_id),externalItemId:String(r.external_item_id),searchQuery:String(r.search_query),city:String(r.city),propertyType:String(r.property_type),rooms:Number(r.rooms),areaSqm:Number(r.area_sqm),priceRub:Number(r.price_rub),searchPosition:Number(r.search_position),spendKopecks:Number(r.spend_kopecks),avitoQuoteKopecks:r.avito_quote_kopecks===null?null:Number(r.avito_quote_kopecks),spendSource:r.spend_source==="AVITO_STATS"?"AVITO_STATS":"MANUAL_ACCOUNT",spendWindowFrom:new Date(String(r.spend_window_from)).toISOString(),spendWindowTo:new Date(String(r.spend_window_to)).toISOString(),observedAt:new Date(String(r.observed_at)).toISOString(),placementType:(r.placement_type==="ORGANIC"||r.placement_type==="PROMOTED"?r.placement_type:"UNKNOWN"),deviceType:(r.device_type==="MOBILE"||r.device_type==="DESKTOP"?r.device_type:"UNKNOWN"),sortOrder:(["RELEVANCE","PRICE_ASC","PRICE_DESC","DATE_DESC"].includes(String(r.sort_order))?String(r.sort_order):"OTHER") as PromotionRankObservation["sortOrder"],searchFilters:String(r.search_filters??"")};}
}
