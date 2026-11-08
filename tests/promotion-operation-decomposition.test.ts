import assert from "node:assert/strict";
import test from "node:test";
import { decomposePromotionBudgetPlan } from "../src/application/promotion/promotion-operation-decomposition.js";

const listing=(id:string,item:string):any=>({id,propertyId:"p"+id,platform:"avito",externalItemId:item,state:"ACTIVE",autonomyLevel:"L2",createdAt:"x",updatedAt:"x"});
const plan:any={id:"a",decisionId:"d",actionType:"AVITO_REALLOCATE_PROMOTION_BUDGET",target:{},payload:{
 cuts:[{listingId:"l1",reduceSpendKopecks:3000}],allocations:[{listingId:"l2",additionalSpendKopecks:2500}],
 releasedBudgetKopecks:3000,netNewBudgetKopecks:0
},payloadHash:"h",preconditions:{},maxCommitmentKopecks:2500,requiresApproval:true,expiresAt:"x",createdAt:"x"};

test("portfolio promotion plan decomposes cuts before additions with exact Avito item ids",()=>{
 const result=decomposePromotionBudgetPlan({plan,listings:[listing("l1","101"),listing("l2","202")],currentSpendKopecksByListing:{l1:10000,l2:5000}});
 assert.equal(result.ready,true);
 assert.deepEqual(result.operations.map(x=>[x.phase,x.itemId,x.targetSpendKopecks]),[["CUT",101,7000],["ADD",202,7500]]);
 assert.equal(result.releasedBudgetKopecks,3000);
 assert.equal(result.addedBudgetKopecks,2500);
});

test("decomposition fails closed when a listing has no valid external Avito id",()=>{
 const result=decomposePromotionBudgetPlan({plan,listings:[listing("l1","101"),listing("l2","bad")],currentSpendKopecksByListing:{l1:10000,l2:5000}});
 assert.equal(result.ready,false);
 assert.ok(result.blockers.includes("external_item_id_missing_or_invalid:l2"));
});

test("decomposition rejects a cut larger than observed current spend",()=>{
 const result=decomposePromotionBudgetPlan({plan:{...plan,payload:{...plan.payload,cuts:[{listingId:"l1",reduceSpendKopecks:11000}],releasedBudgetKopecks:11000}},listings:[listing("l1","101"),listing("l2","202")],currentSpendKopecksByListing:{l1:10000,l2:5000}});
 assert.equal(result.ready,false);
 assert.ok(result.blockers.includes("cut_exceeds_current_spend:l1"));
});

test("decomposition rejects portfolio accounting drift",()=>{
 const result=decomposePromotionBudgetPlan({plan:{...plan,payload:{...plan.payload,releasedBudgetKopecks:9999}},listings:[listing("l1","101"),listing("l2","202")],currentSpendKopecksByListing:{l1:10000,l2:5000}});
 assert.equal(result.ready,false);
 assert.ok(result.blockers.includes("released_budget_mismatch"));
});


test("budget decomposition blocks duplicate cuts and additions for the same listing",()=>{
 const duplicateCuts={...plan,payload:{...plan.payload,cuts:[{listingId:"l1",reduceSpendKopecks:1000},{listingId:"l1",reduceSpendKopecks:2000}],releasedBudgetKopecks:3000}};
 const cutResult=decomposePromotionBudgetPlan({plan:duplicateCuts,listings:[listing("l1","101"),listing("l2","202")],currentSpendKopecksByListing:{l1:10000,l2:5000}});
 assert.equal(cutResult.ready,false);
 assert.ok(cutResult.blockers.includes("duplicate_cut_listing:l1"));
 const duplicateAdds={...plan,payload:{...plan.payload,allocations:[{listingId:"l2",additionalSpendKopecks:1000},{listingId:"l2",additionalSpendKopecks:1500}]}};
 const addResult=decomposePromotionBudgetPlan({plan:duplicateAdds,listings:[listing("l1","101"),listing("l2","202")],currentSpendKopecksByListing:{l1:10000,l2:5000}});
 assert.equal(addResult.ready,false);
 assert.ok(addResult.blockers.includes("duplicate_add_listing:l2"));
});

test("budget decomposition rejects target spend overflow and malformed declared net budget",()=>{
 const overflow={...plan,payload:{...plan.payload,allocations:[{listingId:"l2",additionalSpendKopecks:Number.MAX_SAFE_INTEGER}]}};
 const overflowResult=decomposePromotionBudgetPlan({plan:overflow,listings:[listing("l1","101"),listing("l2","202")],currentSpendKopecksByListing:{l1:10000,l2:5000}});
 assert.equal(overflowResult.ready,false);
 assert.ok(overflowResult.blockers.includes("target_spend_exceeds_safe_money_range:l2"));
 const malformed={...plan,payload:{...plan.payload,netNewBudgetKopecks:"unlimited"}};
 const malformedResult=decomposePromotionBudgetPlan({plan:malformed,listings:[listing("l1","101"),listing("l2","202")],currentSpendKopecksByListing:{l1:10000,l2:5000}});
 assert.equal(malformedResult.ready,false);
 assert.ok(malformedResult.blockers.includes("invalid_net_new_budget"));
});
