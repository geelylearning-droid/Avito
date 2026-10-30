import assert from "node:assert/strict";
import test from "node:test";
import { decomposePromotionPortfolioPlan } from "../src/application/promotion/portfolio-execution-batch.js";

const plan:any={id:"p1",decisionId:"d1",actionType:"AVITO_REALLOCATE_PROMOTION_BUDGET",target:{scope:"listings"},payload:{cuts:[{listingId:"l1",reduceSpendKopecks:2000}],allocations:[{listingId:"l2",additionalSpendKopecks:1500}]},payloadHash:"h",preconditions:{platformMutationContract:"VERIFIED",requiresAtomicReconciliation:true},maxCommitmentKopecks:1500,idempotencyKey:"i",requiresApproval:true,expiresAt:"2026-10-30T14:00:00Z",createdAt:"2026-10-30T13:00:00Z"};
const states:any[]=[
 {listingId:"l1",itemId:101,actionTypeId:7,currentMode:"manual",currentBidKopecks:500,currentLimitKopecks:10000},
 {listingId:"l2",itemId:102,actionTypeId:7,currentMode:"manual",currentBidKopecks:600,currentLimitKopecks:5000},
];

test("portfolio decomposition emits cuts before additions and preserves exact manual targets",()=>{
 const batch=decomposePromotionPortfolioPlan({plan,states});
 assert.deepEqual(batch.blockers,[]);
 assert.equal(batch.executable,false);
 assert.equal(batch.children[0]?.phase,"CUT");
 assert.equal(batch.children[0]?.limitPenny,8000);
 assert.equal(batch.children[1]?.phase,"ADD");
 assert.equal(batch.children[1]?.limitPenny,6500);
 assert.equal(batch.maximumAdditionalCommitmentKopecks,1500);
});

test("portfolio decomposition fails closed while platform mutation contract is unverified",()=>{
 const batch=decomposePromotionPortfolioPlan({plan:{...plan,preconditions:{...plan.preconditions,platformMutationContract:"UNVERIFIED"}},states});
 assert.ok(batch.blockers.includes("platform_mutation_contract_unverified"));
});

test("portfolio decomposition refuses to guess non-manual promotion semantics",()=>{
 const batch=decomposePromotionPortfolioPlan({plan,states:[states[0],{...states[1],currentMode:"auto"}]});
 assert.ok(batch.blockers.includes("manual_current_state_required:l2"));
});

test("portfolio decomposition enforces parent financial cap",()=>{
 const batch=decomposePromotionPortfolioPlan({plan:{...plan,maxCommitmentKopecks:1000},states});
 assert.ok(batch.blockers.includes("child_commitment_exceeds_parent_cap"));
});

test("portfolio decomposition blocks a cut larger than the current limit",()=>{
 const batch=decomposePromotionPortfolioPlan({plan:{...plan,payload:{...plan.payload,cuts:[{listingId:"l1",reduceSpendKopecks:12000}]}},states});
 assert.ok(batch.blockers.includes("cut_exceeds_current_limit:l1"));
});
