import type { DailyAgentDataset } from "./daily-agent-data-provider.js";
import type { ShadowProductionReport } from "./shadow-production-report.js";
import { analyzeIngestionCoverage, type IngestionCoverage } from "../ingestion/ingestion-coverage.js";
import { assessAvitoStatsSyncHealth, type AvitoStatsSyncRun, type AvitoStatsSyncHealth } from "../ingestion/avito-stats-sync-health.js";

export interface ProductionReadiness {
 status:"READY_FOR_SHADOW"|"BLOCKED";
 score:number;
 checks:Array<{key:string;passed:boolean;critical:boolean;detail:string}>;
 blockers:string[];
 ingestion:IngestionCoverage;
 avitoSyncHealth:AvitoStatsSyncHealth;
}
export function assessProductionReadiness(input:{dataset:DailyAgentDataset;shadow?:ShadowProductionReport;capturedAt?:string;syncRuns?:readonly AvitoStatsSyncRun[]}):ProductionReadiness{
 const capturedAt=input.capturedAt??input.shadow?.generatedAt??input.dataset.windows.reduce((latest,w)=>w.capturedAt>latest?w.capturedAt:latest,"1970-01-01T00:00:00.000Z");
 const ingestion=analyzeIngestionCoverage({dataset:input.dataset,capturedAt});
 const avitoSyncHealth=assessAvitoStatsSyncHealth(input.syncRuns??[],capturedAt);
 const activeInventoryIds=input.dataset.inventory?.activeListingIds ?? input.dataset.items.map(x=>x.listing.id);
 const listingIds=new Set(activeInventoryIds);
 const contentMissing=input.dataset.inventory?.activeListingsMissingContentIds ?? [];
 const nonAvailablePropertyIds=input.dataset.inventory?.activeListingsWithNonAvailablePropertyIds ?? [];
 const missingPropertyIds=input.dataset.inventory?.activeListingsWithMissingPropertyIds ?? [];
 const avitoWindows=input.dataset.windows.filter(x=>x.source==="avito"&&listingIds.has(x.listingId));
 const listingsWithAvito=new Set(avitoWindows.map(x=>x.listingId));
 const windowsWithSpend=avitoWindows.filter(x=>x.spendKopecks!==undefined);
 const listingsWithSpend=new Set(windowsWithSpend.map(x=>x.listingId));
 const directFinance=(input.dataset.dealFinancialOutcomes??[]).filter(x=>x.listingId&&listingIds.has(x.listingId));
 const checks=[
  {key:"active_listings",passed:listingIds.size>0,critical:true,detail:`${listingIds.size} active inventory listings`},
  {key:"active_listing_content",passed:contentMissing.length===0,critical:true,detail:`${contentMissing.length} platform-active listings missing current content`},
  {key:"active_listing_property_link",passed:missingPropertyIds.length===0,critical:true,detail:`${missingPropertyIds.length} platform-active listings have no resolved property`},
  {key:"active_listing_property_availability",passed:nonAvailablePropertyIds.length===0,critical:true,detail:`${nonAvailablePropertyIds.length} platform-active listings belong to non-available properties`},
  {key:"avito_metric_coverage",passed:listingIds.size>0&&listingsWithAvito.size===listingIds.size,critical:true,detail:`${listingsWithAvito.size}/${listingIds.size} listings have Avito evidence`},
  {key:"spend_evidence",passed:listingIds.size>0&&listingsWithSpend.size===listingIds.size,critical:true,detail:`${listingsWithSpend.size}/${listingIds.size} listings have Avito spend evidence`},
  {key:"fresh_avito_capture",passed:listingIds.size>0&&ingestion.staleAvitoListings.length===0,critical:true,detail:`${ingestion.staleAvitoListings.length} listings have stale or invalid Avito capture`},
  {key:"continuous_avito_evidence",passed:listingIds.size>0&&ingestion.nonContiguousAvitoListings.length===0,critical:true,detail:`${ingestion.nonContiguousAvitoListings.length} listings have gapped or overlapping Avito windows`},
  {key:"avito_stats_sync_health",passed:avitoSyncHealth.status==="HEALTHY",critical:true,detail:avitoSyncHealth.reason},
  {key:"crm_events",passed:input.dataset.leads.length>0,critical:false,detail:`${input.dataset.leads.length} CRM/lead events`},
  {key:"direct_financial_outcomes",passed:directFinance.length>0,critical:false,detail:`${directFinance.length} direct listing financial outcomes`},
  {key:"economic_readiness",passed:input.shadow?.dataReadiness.grade==="READY",critical:false,detail:input.shadow?`${input.shadow.dataReadiness.score}/100`:"shadow report unavailable"},
 ];
 const blockers=checks.filter(x=>x.critical&&!x.passed).map(x=>x.key);
 const score=Math.round(100*checks.filter(x=>x.passed).length/checks.length);
 return{status:blockers.length?"BLOCKED":"READY_FOR_SHADOW",score,checks,blockers,ingestion,avitoSyncHealth};
}
