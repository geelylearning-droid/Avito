import assert from "node:assert/strict";
import test from "node:test";
import { PostgresListingConversionIntelligenceStore } from "../src/infrastructure/db/postgres-listing-conversion-intelligence-store.js";

test("conversion intelligence store upserts an evidence snapshot by listing/content/time key",async()=>{
 const calls:Array<{sql:string;params?:unknown[]}>=[],db={query:async(sql:string,params?:unknown[])=>{calls.push({sql,params});return {rows:[]};}};
 const store=new PostgresListingConversionIntelligenceStore(db);
 await store.save({listingId:"listing-1",capturedAt:"2026-10-30T00:00:00Z",features:{listingId:"listing-1",contentVersionId:"content-1",titleLength:10,titleTokenCount:2,descriptionLength:20,descriptionTokenCount:3,semanticTokenCount:4,descriptionParagraphs:2,hasCta:true,hasHook:false,hasStructure:true,hasNumericTitleDetail:true,hasLocationSignal:true,mediaCount:5,coverStrong:true,photoCountHigh:false,featureFlags:{TITLE_HAS_NUMERIC_DETAIL:true,TITLE_HAS_LOCATION_SIGNAL:true,DESCRIPTION_HAS_CTA:true,DESCRIPTION_HAS_HOOK:false,DESCRIPTION_HAS_STRUCTURE:true,SEMANTIC_DIVERSITY_HIGH:false,VERIFIED_FACT_COVERAGE_HIGH:undefined,COVER_STRONG:true,PHOTO_COUNT_HIGH:false,FAST_RESPONSE:true},source:"observed"},performance:{views:100,contacts:10,viewToContactRate:.1,source:"avito+crm"},evidence:"OBSERVATIONAL"});
 assert.equal(calls.length,1);
 assert.match(calls[0]!.sql,/ON CONFLICT/);
 assert.equal(calls[0]!.params?.[5],"OBSERVATIONAL");
});

test("conversion intelligence store reads historical snapshots",async()=>{
 const db={query:async(sql:string)=>({rows:sql.startsWith("SELECT")?[{listing_id:"listing-1",captured_at:"2026-10-30T00:00:00Z",features:{listingId:"listing-1",contentVersionId:"content-1",featureFlags:{},source:"observed"},performance:{source:"avito+crm"},evidence:"INSUFFICIENT_DATA"}]:[]})};
 const store=new PostgresListingConversionIntelligenceStore(db);
 const rows=await store.loadRecent(10);
 assert.equal(rows.length,1);
 assert.equal(rows[0]!.listingId,"listing-1");
});