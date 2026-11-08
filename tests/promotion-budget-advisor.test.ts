import test from "node:test";
import assert from "node:assert/strict";
import { buildPromotionDecisions, type PromotionDecisionInput } from "../src/application/promotion/promotion-budget-advisor.js";
const base=(listingId:string,window:number,spendRub:number,qualifiedLeads:number|null,stats:PromotionDecisionInput["avitoStats"]):PromotionDecisionInput=>({
 id:listingId+"-"+window,listingId,searchQuery:"купить квартиру",city:"Москва",propertyType:"apartment",rooms:2,
 placementType:"PROMOTED",deviceType:"MOBILE",sortOrder:"RELEVANCE",searchFilters:"",
 spendWindowFrom:new Date(Date.UTC(2026,9,1+window*7)).toISOString(),spendWindowTo:new Date(Date.UTC(2026,9,8+window*7)).toISOString(),
 spendRub,avitoStats:stats,crm:qualifiedLeads===null?null:{contacts:qualifiedLeads,qualifiedLeads,avgFirstResponseSeconds:120}
});
const stats=(impressions:number,views:number,contacts:number)=>({impressions,views,contacts,promoSpendRub:100});
test("advisor suggests a cautious scale test only against at least two other comparable listings",()=>{
 const rows=[
  base("own",0,1000,3,stats(1000,100,12)),base("own",1,1000,3,stats(1000,110,13)),base("own",2,1000,4,stats(1200,120,15)),
  base("peer-a",0,1500,2,stats(900,80,8)),base("peer-a",1,1500,3,stats(1000,90,9)),
  base("peer-b",0,1800,2,stats(900,75,7)),base("peer-b",1,1800,3,stats(1000,90,8))
 ];
 const own=buildPromotionDecisions(rows).find(x=>x.listingId==="own");
 assert.equal(own?.action,"SCALE_CANDIDATE");
 assert.equal(own?.windows,3);
 assert.ok((own?.costPerQualifiedLeadRub??Infinity)<(own?.cohortMedianCostPerQualifiedLeadRub??0)*0.8);
});
test("advisor flags repeated visibility with no contacts for human review, never an automatic pause",()=>{
 const rows=[base("weak",0,500,0,stats(120,20,0)),base("weak",1,500,0,stats(140,18,0))];
 const decision=buildPromotionDecisions(rows)[0]!;
 assert.equal(decision.action,"REVIEW_REDUCTION");
 assert.equal(decision.contacts,0);
 assert.equal(decision.confidence,"LOW");
});
test("missing Avito or CRM data remains unknown and blocks unsupported recommendations",()=>{
 const rows=[base("unknown",0,500,null,null),base("unknown",1,500,null,null)];
 const decision=buildPromotionDecisions(rows)[0]!;
 assert.equal(decision.action,"REVIEW_TRACKING");
 assert.equal(decision.impressions,null);
 assert.equal(decision.contacts,null);
 assert.equal(decision.qualifiedLeads,null);
 assert.equal(decision.costPerContactRub,null);
 assert.equal(decision.costPerQualifiedLeadRub,null);
});
test("same listing with different search contexts receives separate decisions",()=>{
 const a=base("one",0,500,1,stats(100,20,2));
 const b={...base("one",0,500,1,stats(100,20,2)),searchQuery:"квартира рядом с метро"};
 const decisions=buildPromotionDecisions([a,b]);
 assert.equal(decisions.length,2);
});

test("advisor never recommends paid budget changes for organic or unknown placement",()=>{
 const organic=base("organic",0,500,0,stats(500,50,0));
 organic.placementType="ORGANIC";
 const unknown=base("unknown-placement",0,500,0,stats(500,50,0));
 unknown.placementType="UNKNOWN";
 const decisions=buildPromotionDecisions([organic,unknown]);
 assert.ok(decisions.every(x=>x.action==="COLLECT_DATA"));
 assert.ok(decisions.every(x=>x.reason.includes("органической или неопределённой")));
});

test("one comparable peer is not enough to recommend scaling",()=>{
 const rows=[
  base("own",0,100,2,stats(500,60,5)),base("own",1,100,2,stats(500,60,5)),base("own",2,100,2,stats(500,60,5)),
  base("peer",0,500,1,stats(500,60,4)),base("peer",1,500,1,stats(500,60,4))
 ];
 const own=buildPromotionDecisions(rows).find(x=>x.listingId==="own")!;
 assert.notEqual(own.action,"SCALE_CANDIDATE");
 assert.equal(own.cohortMedianCostPerQualifiedLeadRub,null);
});
