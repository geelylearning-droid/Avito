import assert from "node:assert/strict";
import test from "node:test";
import { decomposePromotionPortfolioPlan } from "../src/application/promotion/portfolio-execution-batch.js";

const plan:any={id:"p1",decisionId:"d1",actionType:"AVITO_REALLOCATE_PROMOTION_BUDGET",target:{scope:"listings"},payload:{cuts:[{listingId:"l1",reduceSpendKopecks:2000}],allocations:[{listingId:"l2",additionalSpendKopecks:1500}]},payloadHash:"h",preconditions:{platformMutationContract:"VERIFIED",requiresAtomicReconciliation:true},maxCommitmentKopecks:1500,idempotencyKey:"i",requiresApproval:true,expiresAt:"2026-10-30T14:00:00Z",createdAt:"2026-10-30T13:00:00Z"};
const targets:any[]=[
 {listingId:"l1",phase:"CUT",itemID:101,mode:"manual",actionTypeID:7,bidPenny:500,limitPenny:8000},
 {listingId:"l2",phase:"ADD",itemID:102,mode:"auto",actionTypeID:8,budgetPenny:6500,budgetType:"7d"},
];

test("portfolio decomposition uses explicit CPX targets without deriving platform fields from spend deltas",()=>{
 const batch=decomposePromotionPortfolioPlan({plan,targets});
 assert.deepEqual(batch.blockers,[]);
 assert.equal(batch.executable,false);
 assert.equal(batch.children[0]?.operation,"SET_MANUAL");
 assert.deepEqual(batch.children[0]?.payload,{itemID:101,actionTypeID:7,bidPenny:500,limitPenny:8000});
 assert.equal(batch.children[1]?.operation,"SET_AUTO");
 assert.deepEqual(batch.children[1]?.payload,{itemID:102,actionTypeID:8,budgetPenny:6500,budgetType:"7d"});
 assert.equal(batch.maximumAdditionalCommitmentKopecks,1500);
});

test("portfolio decomposition fails closed when a generic allocation has no explicit CPX target",()=>{
 const batch=decomposePromotionPortfolioPlan({plan,targets:[targets[0]]});
 assert.ok(batch.blockers.includes("explicit_cpx_target_required:ADD:l2"));
});

test("portfolio decomposition rejects explicit targets that do not correspond to a parent portfolio change",()=>{
 const batch=decomposePromotionPortfolioPlan({plan,targets:[...targets,{listingId:"l3",phase:"ADD",itemID:103,mode:"removed"}]});
 assert.ok(batch.blockers.includes("unexpected_explicit_target:ADD:l3"));
});

test("portfolio decomposition validates exact CPX target contract",()=>{
 const batch=decomposePromotionPortfolioPlan({plan,targets:[targets[0],{...targets[1],budgetType:"forever"}]});
 assert.ok(batch.blockers.includes("invalid_explicit_cpx_target:ADD:l2"));
});

test("portfolio decomposition remains fail closed while platform mutation contract is unverified",()=>{
 const batch=decomposePromotionPortfolioPlan({plan:{...plan,preconditions:{...plan.preconditions,platformMutationContract:"UNVERIFIED"}},targets});
 assert.ok(batch.blockers.includes("platform_mutation_contract_unverified"));
});


test("portfolio decomposition rejects duplicate generic budget rows instead of overwriting their deltas",()=>{
 const duplicatePlan={...plan,payload:{...plan.payload,cuts:[
  {listingId:"l1",reduceSpendKopecks:1000},{listingId:"l1",reduceSpendKopecks:2000}
 ]}};
 const batch=decomposePromotionPortfolioPlan({plan:duplicatePlan,targets});
 assert.ok(batch.blockers.includes("duplicate_generic_cut:l1"));
 assert.ok(batch.blockers.includes("unexpected_explicit_target:ADD:l2")===false);
});

test("portfolio decomposition rejects parent commitment overflow and malformed cap",()=>{
 const huge={...plan,payload:{...plan.payload,allocations:[{listingId:"l2",additionalSpendKopecks:Number.MAX_SAFE_INTEGER}]}};
 const hugeTargets:any[]=[targets[0],{...targets[1]}];
 const batch=decomposePromotionPortfolioPlan({plan:huge,targets:hugeTargets});
 assert.ok(batch.blockers.includes("child_commitment_exceeds_parent_cap"));
 const malformed=decomposePromotionPortfolioPlan({plan:{...plan,maxCommitmentKopecks:-1},targets});
 assert.ok(malformed.blockers.includes("invalid_parent_financial_commitment"));
});
