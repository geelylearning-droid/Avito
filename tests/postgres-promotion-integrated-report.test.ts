import test from "node:test";
import assert from "node:assert/strict";
import { PostgresPromotionRankObservationStore } from "../src/infrastructure/db/postgres-promotion-rank-observation-store.js";

test("integrated promotion history joins exact Avito windows, CRM, VAS and CPX without inferring financial attribution",async()=>{
 let queryText="";
 const store=new PostgresPromotionRankObservationStore({async query(sql){
  queryText=sql;
  return{rows:[{id:"obs-1",listing_id:"00000000-0000-4000-8000-000000000001",external_item_id:"123456",
   search_query:"купить квартиру",city:"Москва",property_type:"apartment",rooms:2,area_sqm:"60",price_rub:"12000000",
   search_position:3,spend_kopecks:"150000",spend_source:"AVITO_STATS",spend_window_from:"2026-11-01T00:00:00.000Z",spend_window_to:"2026-11-08T00:00:00.000Z",observed_at:"2026-11-08T10:00:00.000Z",
   placement_type:"PROMOTED",device_type:"MOBILE",sort_order:"RELEVANCE",search_filters:"",avito_quote_kopecks:"200000",
   avito_impressions:"1000",avito_views:"100",avito_contacts:"12",synced_promo_spend_kopecks:"150000",stats_captured_at:"2026-11-08T09:00:00.000Z",
   crm_event_count:4,crm_contacts:3,qualified_leads:2,responded_contacts:3,avg_first_response_seconds:"120",
   deal_count:1,margin_kopecks:"5000000",vas_fetched_at:"2026-11-08T09:00:00.000Z",vas_services:[{slug:"xl",priceRub:199,priceOldRub:249}],
   cpx_fetched_at:"2026-11-08T09:00:00.000Z",action_type_id:7,selected_type:"manual",manual_recommended_bid_kopecks:"25000",manual_min_bid_kopecks:"10000",manual_max_bid_kopecks:"50000",auto_min_budget_kopecks:null,auto_max_budget_kopecks:null
  }]};
 }});
 const rows=await store.listIntegratedObservations();
 assert.match(queryText,/metric_windows/);assert.match(queryText,/lead_events/);assert.doesNotMatch(queryText,/deal_financial_outcomes/);
 assert.match(queryText,/promotion_vas_price_snapshots/);assert.match(queryText,/promotion_cpx_snapshots/);
 assert.equal(rows[0]?.searchPosition,3);assert.equal(rows[0]?.spendRub,1500);
 assert.equal((rows[0]?.avitoStats as any).impressions,1000);
 assert.equal((rows[0]?.crm as any).qualifiedLeads,2);
 assert.equal(rows[0]?.finance,undefined);
 assert.equal((rows[0]?.vas as any).services[0].slug,"xl");
 assert.equal((rows[0]?.cpx as any).manualRecommendedBidRub,250);
});

test("integrated promotion history preserves missing sources as unknown, not zero",async()=>{
 const store=new PostgresPromotionRankObservationStore({async query(){return{rows:[{id:"obs-2",listing_id:"l2",external_item_id:"123",search_query:"x",city:"Москва",property_type:"apartment",rooms:1,area_sqm:40,price_rub:5000000,search_position:10,spend_kopecks:0,spend_source:"MANUAL_ACCOUNT",spend_window_from:"2026-11-01T00:00:00Z",spend_window_to:"2026-11-02T00:00:00Z",observed_at:"2026-11-02T00:00:00Z",placement_type:"UNKNOWN",device_type:"UNKNOWN",sort_order:"OTHER",search_filters:"",avito_quote_kopecks:null,stats_captured_at:null,crm_event_count:0,deal_count:0,vas_fetched_at:null,cpx_fetched_at:null}]};}});
 const row=(await store.listIntegratedObservations())[0]!;
 assert.equal(row.avitoStats,null);assert.equal(row.crm,null);assert.equal(row.finance,undefined);assert.equal(row.vas,null);assert.equal(row.cpx,null);
});
