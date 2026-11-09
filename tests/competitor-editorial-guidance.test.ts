import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMarketContentPatterns, type MarketContentRow } from "../src/application/competitive-intelligence/market-content-patterns.js";
import { buildCompetitorEditorialGuidance } from "../src/application/content/competitor-editorial-guidance.js";

const row=(id:string,description="Просторная квартира подойдёт для семьи. Звоните.",observedAt="2026-11-09T10:00:00Z"):MarketContentRow=>({
 id,city:"Казань",district:"Центр",propertyType:"apartment",rooms:2,
 title:"2-комнатная квартира 54 м²",description,photoCount:8,areaSqm:54,priceRub:9000000,
 searchQuery:"2-комнатная квартира центр",observedAt,
});
const target={city:"Казань",district:"Центр",propertyType:"apartment",rooms:2,areaSqm:54,priceRub:9000000,searchQuery:"2-комнатная квартира центр"};

test("builds optional editorial hypotheses only from a sufficiently large exact cohort",()=>{
 const reports=analyzeMarketContentPatterns(Array.from({length:20},(_,i)=>row(String(i))));
 const result=buildCompetitorEditorialGuidance(reports,target);
 assert.equal(result.status,"MATCHED_EVIDENCE");
 assert.equal(result.assessedListings,20);
 assert.deepEqual(result.items.map(x=>x.code),["ADD_CONCRETE_PROOF","GROUND_BUYER_VALUE","CLARIFY_NEXT_STEP"]);
 assert.ok(result.items.every(x=>x.observationClass==="FREQUENCY_ONLY"));
 assert.ok(result.items.every(x=>x.evidenceClass==="EDITORIAL_HYPOTHESIS"));
 assert.ok(result.items.every(x=>x.effectiveness==="NOT_MEASURED"));
 assert.ok(result.items.every(x=>x.guardrail.length>20));
});

test("does not relax cohort matching when city, district, price band or query differs",()=>{
 const reports=analyzeMarketContentPatterns(Array.from({length:20},(_,i)=>row(String(i))));
 assert.equal(buildCompetitorEditorialGuidance(reports,{...target,district:"Другой район"}).status,"NO_COMPARABLE_COHORT");
 assert.equal(buildCompetitorEditorialGuidance(reports,{...target,city:"Самара"}).status,"NO_COMPARABLE_COHORT");
 assert.equal(buildCompetitorEditorialGuidance(reports,{...target,priceRub:14000000}).status,"NO_COMPARABLE_COHORT");
 assert.equal(buildCompetitorEditorialGuidance(reports,{...target,searchQuery:"другая фраза"}).status,"NO_COMPARABLE_COHORT");
});

test("requires enough descriptions and an aligned observation window",()=>{
 const small=analyzeMarketContentPatterns(Array.from({length:3},(_,i)=>row(String(i))));
 const result=buildCompetitorEditorialGuidance(small,target);
 assert.equal(result.status,"INSUFFICIENT_DATA");
 assert.equal(result.items.length,0);
 const wide=analyzeMarketContentPatterns(Array.from({length:20},(_,i)=>row(String(i),"Кухня 12 м² позволяет разместить стол. Напишите, пришлю планировку.",i===0?"2026-10-01T10:00:00Z":"2026-11-09T10:00:00Z")));
 assert.equal(buildCompetitorEditorialGuidance(wide,target).status,"INSUFFICIENT_DATA");
});

test("does not send a recommendation when the matched cohort has no strong editorial gap",()=>{
 const descriptions=Array.from({length:20},(_,i)=>row(String(i),"Кухня 12 м² позволяет разместить стол. Запишитесь на просмотр."));
 const reports=analyzeMarketContentPatterns(descriptions);
 const result=buildCompetitorEditorialGuidance(reports,target);
 assert.equal(result.status,"NO_ACTIONABLE_SIGNAL");
 assert.equal(result.items.length,0);
});
