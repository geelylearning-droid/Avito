import test from "node:test";
import assert from "node:assert/strict";
import { analyzeMarketContentPatterns, type MarketContentRow } from "../src/application/competitive-intelligence/market-content-patterns.js";
const make=(id:string):MarketContentRow=>({id,observedAt:"2026-11-09T10:00:00Z",district:"Центр",searchQuery:"2-комнатная квартира центр",city:"Казань",propertyType:"apartment",rooms:2,title:"2-комнатная квартира 54 м² в центре, светлая рядом с метро",description:"Планировка:\nКухня 12 м².\n\nПреимущества:\nРядом метро 5 минут. Звоните.",photoCount:10,areaSqm:54,priceRub:9000000});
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
 assert.equal(report.titlePatterns.find(x=>x.key==="ROOM_AREA")!.denominator,20);
 assert.equal(report.descriptionPatterns.find(x=>x.key==="CTA")!.listings,20);
 assert.equal(report.descriptionPatterns.find(x=>x.key==="CTA")!.source,"FREQUENCY_ONLY");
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

test("uses only available descriptions as the pattern denominator",()=>{
 const rows=Array.from({length:20},(_,i)=>({...make(String(i)),description:i<10?make(String(i)).description:null}));
 const report=analyzeMarketContentPatterns(rows)[0]!;
 const cta=report.descriptionPatterns.find(x=>x.key==="CTA")!;
 assert.equal(report.descriptionAvailableListings,10);
 assert.equal(cta.denominator,10);
 assert.equal(cta.listings,10);
 assert.equal(cta.evidence,"INSUFFICIENT_DATA");
});
test("does not mix districts, search queries or price-per-square-metre bands",()=>{
 const rows=Array.from({length:20},(_,i)=>make(String(i)));
 const reports=analyzeMarketContentPatterns([
  ...rows,
  ...Array.from({length:20},(_,i)=>({...make("other-"+i),district:"Советский"})),
  ...Array.from({length:20},(_,i)=>({...make("query-"+i),searchQuery:"купить квартиру у метро"})),
  ...Array.from({length:20},(_,i)=>({...make("price-"+i),priceRub:18_000_000}))
 ]);
 assert.equal(reports.length,4);
 assert.ok(reports.every(x=>x.uniqueListings===20));
});
test("wide or missing observation periods cannot produce repeated market evidence",()=>{
 const wide=Array.from({length:20},(_,i)=>({...make(String(i)),observedAt:new Date(Date.parse("2026-10-01T10:00:00Z")+i*2*86400000).toISOString()}));
 const report=analyzeMarketContentPatterns(wide)[0]!;
 assert.equal(report.observationPeriod.aligned,false);
 assert.equal(report.evidence,"INSUFFICIENT_DATA");
 assert.ok(report.limitations.some(x=>x.includes("30 дней")));
});

test("assesses competitor argumentation separately from wording frequency",()=>{
 const rows=Array.from({length:20},(_,i)=>({
  ...make(String(i)),
  description:"Кухня 12 м² позволяет удобно разместить обеденную зону. Напишите, пришлю планировку. Уютная квартира."
 }));
 const report=analyzeMarketContentPatterns(rows)[0]!;
 assert.equal(report.descriptionQuality.assessedListings,20);
 assert.equal(report.descriptionQuality.evidence,"REPEATED_OBSERVATION");
 assert.equal(report.descriptionQuality.specificity.medium,20);
 assert.equal(report.descriptionQuality.argumentation.factToValueBridge,20);
 assert.equal(report.descriptionQuality.cta.specific,20);
 assert.equal(report.descriptionQuality.genericClaimMarkers,20);
 assert.equal(report.descriptionQuality.factualTruthfulness,"NOT_VERIFIABLE_FROM_PUBLIC_TEXT");
 assert.equal(report.descriptionQuality.method,"DETERMINISTIC_EDITORIAL_HEURISTICS");
});
test("distinguishes unsupported benefit language from fact-to-value bridges",()=>{
 const rows=Array.from({length:20},(_,i)=>({...make(String(i)),description:"Просторная квартира подойдёт для семьи. Звоните."}));
 const report=analyzeMarketContentPatterns(rows)[0]!;
 assert.equal(report.descriptionQuality.argumentation.benefitWithoutConcreteAnchor,20);
 assert.equal(report.descriptionQuality.argumentation.factToValueBridge,0);
 assert.equal(report.descriptionQuality.specificity.low,20);
 assert.equal(report.descriptionQuality.cta.generic,20);
});
test("does not claim quality evidence when the cohort is too small",()=>{
 const report=analyzeMarketContentPatterns(["1","2","3"].map(id=>({...make(id),description:"Кухня 12 м² позволяет удобно разместить стол. Напишите, пришлю видеообзор."})))[0]!;
 assert.equal(report.descriptionQuality.assessedListings,3);
 assert.equal(report.descriptionQuality.evidence,"INSUFFICIENT_DATA");
 assert.equal(report.descriptionQuality.specificity.medium,3);
 assert.ok(report.descriptionQuality.limitations.some(x=>x.includes("эвристическая")));
});
test("does not verify competitor facts or infer conversion from quality signals",()=>{
 const report=analyzeMarketContentPatterns(Array.from({length:20},(_,i)=>({...make(String(i)),description:"До метро 5 минут. Идеальная квартира. Звоните."})))[0]!;
 assert.equal(report.descriptionQuality.factualTruthfulness,"NOT_VERIFIABLE_FROM_PUBLIC_TEXT");
 assert.ok(report.descriptionQuality.limitations.some(x=>x.includes("не проверены")));
 assert.ok(report.descriptionQuality.limitations.some(x=>x.includes("не являются CTR")));
});

test("does not double-count the same metro travel-time detail",()=>{
 const rows=Array.from({length:20},(_,i)=>({...make(String(i)),description:"До метро 5 минут. Идеальная квартира. Звоните."}));
 const report=analyzeMarketContentPatterns(rows)[0]!;
 assert.equal(report.descriptionQuality.specificity.medium,20);
 assert.equal(report.descriptionQuality.specificity.high,0);
});
