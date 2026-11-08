import assert from "node:assert/strict";
import test from "node:test";
import { AvitoCpxMutationPreflight } from "../src/integrations/avito/cpx-mutation-preflight.js";

const bids:any={
 itemId:123,actionTypeId:5,selectedType:"manual",
 manual:{bidPenny:500,limitPenny:50000,minBidPenny:100,maxBidPenny:5000,minLimitPenny:1000,maxLimitPenny:100000,recBidPenny:700,bids:[]},
 auto:{budgetPenny:null,budgetType:null,minBudgetPenny:1000,maxBudgetPenny:100000,dailyBudget:{},weeklyBudget:{},monthlyBudget:{}},raw:{}
};
const promotions=(manual:any={bidPenny:500,limitPenny:50000},auto:any=null):any=>({items:[{itemId:123,actionTypeId:5,manualPromotion:manual,autoPromotion:auto}],raw:{}});

test("CPX mutation preflight binds live bid bounds and current promotion state",async()=>{
 const p=new AvitoCpxMutationPreflight({async cpxBids(){return bids;},async cpxPromotions(){return promotions();}},()=> "2026-10-30T13:00:00.000Z");
 const result=await p.check({itemId:"123",targetMode:"manual",targetBidKopecks:700,targetLimitKopecks:50000});
 assert.equal(result.ready,true);
 assert.equal(result.state?.minBidKopecks,100);
 assert.equal(result.state?.currentBidKopecks,500);
});

test("CPX mutation preflight blocks out-of-range bid from live platform bounds",async()=>{
 const p=new AvitoCpxMutationPreflight({async cpxBids(){return bids;},async cpxPromotions(){return promotions();}});
 const result=await p.check({itemId:"123",targetMode:"manual",targetBidKopecks:6000,targetLimitKopecks:50000});
 assert.equal(result.ready,false);
 assert.ok(result.blockers.includes("manual_bid_above_platform_maximum"));
});

test("CPX mutation preflight blocks inconsistent action type evidence",async()=>{
 const p=new AvitoCpxMutationPreflight({async cpxBids(){return bids;},async cpxPromotions(){return {items:[{...promotions().items[0],actionTypeId:6}],raw:{}};}});
 const result=await p.check({itemId:"123",targetMode:"manual",targetBidKopecks:700});
 assert.deepEqual(result.blockers,["cpx_action_type_mismatch"]);
});

test("CPX mutation preflight fails closed when live state cannot be read",async()=>{
 const p=new AvitoCpxMutationPreflight({async cpxBids(){throw new Error("network");},async cpxPromotions(){return promotions();}});
 const result=await p.check({itemId:"123",targetMode:"manual",targetBidKopecks:700});
 assert.deepEqual(result.blockers,["promotion_state_read_failed"]);
});

test("CPX mutation preflight refuses an unavailable strategy",async()=>{
 const p=new AvitoCpxMutationPreflight({async cpxBids(){return {...bids,manual:null};},async cpxPromotions(){return promotions(null,{budgetPenny:50000,budgetType:"7d"});}});
 const result=await p.check({itemId:"123",targetMode:"manual",targetBidKopecks:700});
 assert.equal(result.ready,false);
 assert.ok(result.blockers.includes("manual_promotion_not_available"));
});


test("CPX mutation preflight blocks a missing promotion row instead of assuming removed",async()=>{
 const p=new AvitoCpxMutationPreflight({async cpxBids(){return bids;},async cpxPromotions(){return {items:[],raw:{}};}});
 const result=await p.check({itemId:"123",targetMode:"manual",targetBidKopecks:700});
 assert.deepEqual(result.blockers,["promotion_state_row_missing"]);
});

test("CPX mutation preflight blocks contradictory active manual and auto strategies",async()=>{
 const p=new AvitoCpxMutationPreflight({async cpxBids(){return bids;},async cpxPromotions(){return promotions({bidPenny:500,limitPenny:50000},{budgetPenny:50000,budgetType:"7d"});}});
 const result=await p.check({itemId:"123",targetMode:"manual",targetBidKopecks:700});
 assert.deepEqual(result.blockers,["contradictory_promotion_strategies_active"]);
});

test("CPX mutation preflight validates auto budget and period using live bounds",async()=>{
 const p=new AvitoCpxMutationPreflight({async cpxBids(){return bids;},async cpxPromotions(){return promotions();}});
 const result=await p.check({itemId:"123",targetMode:"auto",targetBudgetKopecks:500,targetBudgetType:"forever"});
 assert.ok(result.blockers.includes("auto_budget_below_platform_minimum"));
 assert.ok(result.blockers.includes("auto_budget_period_invalid"));
});
