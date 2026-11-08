import test from "node:test";
import assert from "node:assert/strict";
import { buildManagementIntelligenceReport } from "../src/application/agent/management-intelligence-report.js";

const shadow:any={generatedAt:"2026-10-30T00:00:00Z",mode:"SHADOW",profitabilityRanking:{basis:"OBSERVED_FULL_ROMI_COHORTS_NOT_MARGINAL_CAUSAL",eligibleListings:1,excludedListings:2,rows:[{rank:1,listingId:"best",spendKopecks:10000,marginKopecks:30000,netContributionAfterAvitoSpendKopecks:20000,romi:2}]},economics:{portfolioRomi:-.2},managementSummary:{moneyAtRiskKopecks:50000,provenLossKopecks:10000,unprovenSpendKopecks:40000},moneyLeaks:[{listingId:"loss",spendKopecks:10000,marginKopecks:0,romi:-1,status:"FULL_ROMI",limitations:[]},{listingId:"unknown",spendKopecks:40000,status:"PLATFORM_ONLY",limitations:["margin_unknown"]}],dataReadiness:{score:40,grade:"POOR"},blockers:["financial_attribution_not_fully_direct"]};
const quality:any={total:3,evaluated:0};

test("management report separates proven negative contribution from unattributed spend",()=>{
 const r=buildManagementIntelligenceReport({shadow,decisionQuality:quality,opportunities:[{listingId:"grow",evidence:"CAUSAL_VALIDATED",currentSpendKopecks:10000,proposedAdditionalSpendKopecks:5000,confidence:"HIGH",executable:false,expectedAdditionalMarginKopecks:20000,marginalRomI:3,reason:"x"}]});
 assert.equal(r.priorities[0]?.listingId,"loss");
 assert.equal(r.priorities[0]?.kind,"STOP_LOSS");
 assert.match(r.priorities[0]?.action ?? "",/marginal causal evidence/);
 assert.equal(r.priorities[1]?.listingId,"grow");
 assert.equal(r.priorities[1]?.kind,"GROWTH");
 const unattributed=r.priorities.find(x=>x.listingId==="unknown");
 assert.equal(unattributed?.kind,"DATA_QUALITY");
 assert.ok(r.priorities.every(x=>x.executable===false));
});
test("management report exposes data and measurement bottlenecks",()=>{
 const r=buildManagementIntelligenceReport({shadow,decisionQuality:quality});
 assert.ok(r.priorities.some(x=>x.kind==="DATA_QUALITY"));
 assert.ok(r.priorities.some(x=>x.kind==="DECISION_PROCESS"));
 assert.equal(r.headline.moneyAtRiskKopecks,50000);
 assert.equal(r.agencyEconomics,shadow.agencyEconomics);
 assert.equal(r.profitabilityRanking,shadow.profitabilityRanking);
});


test("management report turns reconciliation blockers into listing-specific actions",()=>{
 const reconciliation:any={
  portfolio:{listings:2,listingsBlocked:1,listingsObservationOnly:1,listingsWithFullRomi:0},
  listings:[
   {listingId:"blocked-1",readiness:"BLOCKED",blockers:[{code:"NO_AVITO_EVIDENCE",message:"missing"}]},
   {listingId:"observe-1",readiness:"OBSERVATION_ONLY",blockers:[{code:"CONTACT_ID_MISSING",message:"missing IDs"}]},
  ],
 };
 const r=buildManagementIntelligenceReport({shadow,decisionQuality:quality,dataReconciliation:reconciliation});
 const blocked=r.priorities.find(x=>x.listingId==="blocked-1");
 const observe=r.priorities.find(x=>x.listingId==="observe-1");
 assert.equal(blocked?.kind,"DATA_QUALITY");
 assert.equal(blocked?.action,"Подключить или синхронизировать статистику Avito");
 assert.equal(observe?.action,"Восстановить стабильные ID обращений в CRM");
 assert.equal(r.dataQuality?.blocked,1);
 assert.equal(r.dataQuality?.observationOnly,1);
 assert.equal(r.dataQuality?.diagnostics.length,2);
 assert.ok(r.priorities.every(x=>x.executable===false));
});


test("management report prioritizes unresolved property-only CRM attribution at portfolio level",()=>{
 const reconciliation:any={
  portfolio:{
   listings:2,listingsBlocked:2,listingsObservationOnly:0,listingsWithFullRomi:0,
   ambiguousPropertyOnlyContacts:3,ambiguousPropertyOnlyFinancialOutcomes:1,
   ambiguousPropertyAttribution:[{propertyId:"property-1",listingIds:["listing-1","listing-2"],contactEvents:3,financialOutcomes:1}],
  },
  listings:[],
 };
 const r=buildManagementIntelligenceReport({shadow,decisionQuality:quality,dataReconciliation:reconciliation});
 const priority=r.priorities.find(x=>x.reason.includes("Неоднозначная привязка"));
 assert.equal(priority?.kind,"DATA_QUALITY");
 assert.equal(priority?.listingId,undefined);
 assert.match(priority?.action ?? "",/listingId/);
 assert.equal(r.dataQuality?.ambiguousPropertyOnlyContacts,3);
 assert.equal(r.dataQuality?.ambiguousPropertyOnlyFinancialOutcomes,1);
 assert.equal(r.dataQuality?.ambiguousPropertyAttribution[0]?.propertyId,"property-1");
 assert.ok(r.priorities.every(x=>x.executable===false));
});


test("management report surfaces accounting source authority and reconciliation status",()=>{
 const report:any={sourceKey:"ledger",sourceName:"ledger",authorityStatus:"UNVERIFIED",completeness:"COMPLETE",
  status:"NOT_AUTHORIZED",crmDealCount:4,accountingDealCount:4,matchedDealCount:4,missingInAccounting:0,
  missingInCrm:0,amountMismatches:0,dateMismatches:0,duplicateIdentityGroups:0,rows:[]};
 const r=buildManagementIntelligenceReport({shadow,decisionQuality:quality,accountingReconciliation:[report]});
 assert.equal(r.accountingReconciliation?.status,"NOT_AUTHORIZED");
 assert.equal(r.accountingReconciliation?.sources[0]?.matchedDealCount,4);
 assert.ok(r.priorities.some(x=>x.kind==="DATA_QUALITY" && x.reason.includes("NOT_AUTHORIZED")));
});

test("management report explicitly says when no accounting source is configured",()=>{
 const r=buildManagementIntelligenceReport({shadow,decisionQuality:quality,accountingReconciliation:[]});
 assert.equal(r.accountingReconciliation?.status,"NO_SOURCE_CONFIGURED");
 assert.equal(r.accountingReconciliation?.sources.length,0);
});
