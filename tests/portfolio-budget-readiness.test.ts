import test from "node:test";
import assert from "node:assert/strict";
import type { ListingEconomicSnapshot } from "../src/application/analytics/economic-snapshot.js";
import { buildPortfolioBudgetReadiness } from "../src/application/promotion/portfolio-budget-readiness.js";

function listing(listingId:string,status:"FULL_ROMI"|"DOWNSTREAM_PROXY",romi:number|undefined,spendKopecks:number|undefined,marginKopecks:number|undefined):ListingEconomicSnapshot{
  return {
    listingId,
    funnel:{} as never,
    financialEvidence:status==="FULL_ROMI"?"DIRECT_ONLY":"INCOMPLETE_COHORT",
    unitEconomics:{
      listingId,status,romi,spendKopecks,marginKopecks,deals:status==="FULL_ROMI"?2:undefined,
      qualifiedLeads:4,contacts:8,limitations:[],
    },
  };
}

test("portfolio readiness ranks only listings with positive full ROMI and never authorizes budget mutation",()=>{
  const result=buildPortfolioBudgetReadiness([
    listing("high","FULL_ROMI",2,100000,300000),
    listing("low","FULL_ROMI",0.5,100000,150000),
    listing("loss","FULL_ROMI",-0.2,100000,80000),
    listing("unknown","DOWNSTREAM_PROXY",undefined,100000,undefined),
  ]);
  assert.equal(result.evaluatedListings,4);
  assert.equal(result.positiveFullRomi,2);
  assert.equal(result.nonPositiveFullRomi,1);
  assert.equal(result.incompleteFinancialEvidence,1);
  assert.deepEqual(result.historicalLeaders.map(x=>x.listingId),["high","low"]);
  assert.equal(result.items.find(x=>x.listingId==="unknown")?.romi,null);
  assert.equal(result.allocationStatus,"BLOCKED_WITHOUT_CAUSAL_DOSE_EVIDENCE");
  assert.equal(result.executable,false);
});

test("historical ROMI is not treated as marginal return or causal allocation evidence",()=>{
  const result=buildPortfolioBudgetReadiness([listing("winner","FULL_ROMI",4,10000,50000)]);
  assert.match(result.explanation,/предельную отдачу следующего рубля/);
  assert.match(result.historicalLeaders[0]!.reason,/контролируемый тест/);
  assert.equal(result.executable,false);
});
