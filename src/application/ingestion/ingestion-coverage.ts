import type { DailyAgentDataset } from "../agent/daily-agent-data-provider.js";
import { inspectMetricWindowIntegrity } from "./metric-window-integrity.js";

export interface IngestionCoverage {
 listings:number;
 avitoMetricCoverage:number;
 spendCoverage:number;
 crmListingCoverage:number;
 directFinanceListingCoverage:number;
 staleAvitoListings:string[];
 nonContiguousAvitoListings:string[];
 missingContentListings:string[];
 contentCoverage:number;
 issues:string[];
}
export function analyzeIngestionCoverage(input:{dataset:DailyAgentDataset;capturedAt:string;maxMetricAgeHours?:number}):IngestionCoverage{
 const ids=[...new Set(input.dataset.inventory?.activeListingIds ?? input.dataset.items.map(x=>x.listing.id))];
 const set=new Set(ids), total=ids.length;
 const missingContentListings=[...(input.dataset.inventory?.activeListingsMissingContentIds ?? [])];
 const avito=input.dataset.windows.filter(x=>x.source==="avito"&&set.has(x.listingId));
 const metricIds=new Set(avito.map(x=>x.listingId));
 const spendIds=new Set(avito.filter(x=>x.spendKopecks!==undefined).map(x=>x.listingId));
 const crmIds=new Set(input.dataset.leads.filter(x=>x.listingId&&set.has(x.listingId)).map(x=>x.listingId!));
 const financeIds=new Set((input.dataset.dealFinancialOutcomes??[]).filter(x=>x.listingId&&set.has(x.listingId)).map(x=>x.listingId!));
 const now=Date.parse(input.capturedAt), maxAge=(input.maxMetricAgeHours??36)*3600000;
 const latest=new Map<string,number>();
 for(const w of avito){const t=Date.parse(w.capturedAt);if(Number.isFinite(t))latest.set(w.listingId,Math.max(latest.get(w.listingId)??-Infinity,t));}
 const nonContiguousAvitoListings=ids.filter(id=>!inspectMetricWindowIntegrity(id,avito).contiguous);
 const staleAvitoListings=ids.filter(id=>{const t=latest.get(id);return t===undefined||!Number.isFinite(now)||now-t>maxAge||t>now;});
 const ratio=(n:number)=>total? n/total:0, issues:string[]=[];
 if(total===0)issues.push("no_active_listings");
 if(metricIds.size<total)issues.push("partial_avito_metric_coverage");
 if(spendIds.size<total)issues.push("partial_spend_coverage");
 if(staleAvitoListings.length)issues.push("stale_or_invalid_avito_capture");
 if(nonContiguousAvitoListings.length)issues.push("gapped_or_overlapping_avito_windows");
 if(crmIds.size===0&&total)issues.push("no_direct_listing_crm_events");
 if(financeIds.size===0&&total)issues.push("no_direct_listing_financial_outcomes");
 if(missingContentListings.length)issues.push("active_listings_missing_content");
 return{listings:total,avitoMetricCoverage:ratio(metricIds.size),spendCoverage:ratio(spendIds.size),crmListingCoverage:ratio(crmIds.size),directFinanceListingCoverage:ratio(financeIds.size),staleAvitoListings,nonContiguousAvitoListings,missingContentListings,contentCoverage:ratio(total-missingContentListings.length),issues};
}
