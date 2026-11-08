import test from "node:test";
import assert from "node:assert/strict";
import { analyzeMarketContentPatterns, type MarketContentRow } from "../src/application/competitive-intelligence/market-content-patterns.js";
const make=(id:string):MarketContentRow=>({id,city:"Казань",propertyType:"apartment",rooms:2,title:"2-комнатная квартира 54 м² в центре, светлая рядом с метро",description:"Планировка:\nКухня 12 м².\n\nПреимущества:\nРядом метро 5 минут. Звоните.",photoCount:10,areaSqm:54,priceRub:9000000});
test("does not promote repeated phrases from three listings to market patterns",()=>{
 const reports=analyzeMarketContentPatterns(["1","2","3"].map(make));
 assert.equal(reports[0]!.evidence,"INSUFFICIENT_DATA");
 assert.equal(reports[0]!.recurringTitlePhrases.length,0);
 assert.ok(reports[0]!.limitations.some(x=>x.includes("минимум 20")));
});
test("reports recurring title and description structures only after sufficient independent listings",()=>{
 const reports=analyzeMarketContentPatterns(Array.from({length:20},(_,i)=>make(String(i))));
 const report=reports[0]!;
 assert.equal(report.evidence,"REPEATED_OBSERVATION");
 assert.equal(report.titlePatterns.find(x=>x.key==="ROOM_AREA")!.evidence,"REPEATED_OBSERVATION");
 assert.equal(report.descriptionPatterns.find(x=>x.key==="HEADINGS")!.evidence,"REPEATED_OBSERVATION");
 assert.ok(report.recurringTitlePhrases.some(x=>x.label.includes("светлая рядом")));
 assert.ok(report.limitations.some(x=>x.includes("не эффективность")));
});
test("does not claim competitor photo sequence or visual analysis from photo counts",()=>{
 const report=analyzeMarketContentPatterns(Array.from({length:20},(_,i)=>make(String(i))))[0]!;
 assert.equal(report.photoEvidence.sequenceAndVisualAnalysis,"NOT_AVAILABLE");
 assert.equal(report.photoEvidence.medianPhotoCount,10);
});
test("deduplicates repeated snapshots by listing id",()=>{
 const row=make("same");
 const report=analyzeMarketContentPatterns([row,{...row,title:"Другой заголовок" },...Array.from({length:18},(_,i)=>make("other-"+i))])[0]!;
 assert.equal(report.uniqueListings,19);
 assert.equal(report.evidence,"INSUFFICIENT_DATA");
});
