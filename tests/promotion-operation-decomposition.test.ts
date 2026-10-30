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
