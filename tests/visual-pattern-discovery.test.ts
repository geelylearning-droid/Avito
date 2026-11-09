import assert from "node:assert/strict";
import test from "node:test";
import { analyzeCompetitorVisualPatterns, type CompetitorVisualObservation } from "../src/application/competitive-intelligence/visual-pattern-discovery.js";

function observation(listing:number, photo:number, roomType:"KITCHEN"|"BEDROOM"|"LIVING_ROOM", overrides:Partial<CompetitorVisualObservation>={}):CompetitorVisualObservation {
 return {listingId:"listing-"+listing,city:"Казань",propertyType:"Квартира",rooms:2,district:"Центр",areaSqm:55,priceRub:9000000,
  observedAt:"2026-10-20T12:00:00.000Z",photoId:"photo-"+listing+"-"+photo,position:photo,isCover:photo===1,
  analysisStatus:"COMPLETED",roomType,scene:"INTERIOR",visualQualityScore:.8,brightnessScore:.7,clutterScore:.2,
  attractivenessScore:.75,informationScore:.8,hasTextOverlay:false,hasWatermark:false,...overrides};
}
test("finds repeated visual patterns only in sufficiently large aligned cohorts",()=>{
 const rows:CompetitorVisualObservation[]=[];
 for(let i=0;i<25;i++){rows.push(observation(i,1,"KITCHEN"));rows.push(observation(i,2,"BEDROOM"));}
 const report=analyzeCompetitorVisualPatterns(rows)[0]!;
 assert.equal(report.uniqueListings,25);
 assert.equal(report.evidence,"REPEATED_OBSERVATION");
 assert.equal(report.roomTypePatterns[0]?.listings,25);
 assert.equal(report.firstPositionPatterns[0]?.label,"Кухня");
 assert.equal(report.explicitCoverPatterns[0]?.label,"Кухня");
});
test("reports insufficient data for small samples",()=>{
 const report=analyzeCompetitorVisualPatterns([observation(1,1,"KITCHEN"),observation(2,1,"BEDROOM")])[0]!;
 assert.equal(report.evidence,"INSUFFICIENT_DATA");
 assert.ok(report.limitations.some(x=>x.includes("Недостаточно уникальных объявлений")));
 assert.equal(report.roomTypePatterns[0]?.evidence,"INSUFFICIENT_DATA");
});
test("does not treat a first gallery image as an explicitly selected cover",()=>{
 const rows=Array.from({length:25},(_,i)=>observation(i,1,"KITCHEN",{isCover:false}));
 const report=analyzeCompetitorVisualPatterns(rows)[0]!;
 assert.equal(report.firstPositionPatterns[0]?.label,"Кухня");
 assert.equal(report.explicitCoverPatterns.length,0);
});
test("separates property cohorts and does not infer outcomes",()=>{
 const rows=Array.from({length:25},(_,i)=>observation(i,1,"KITCHEN",{rooms:3}));
 const report=analyzeCompetitorVisualPatterns(rows)[0]!;
 assert.equal(report.dimensions.rooms,3);
 assert.ok(report.limitations.some(x=>x.includes("не их влияние")));
});
test("deduplicates repeated snapshots by retaining the latest gallery observation",()=>{
 const rows=Array.from({length:20},(_,i)=>observation(i,1,"KITCHEN"));
 rows.push(observation(0,1,"BEDROOM",{observedAt:"2026-10-22T12:00:00.000Z"}));
 const report=analyzeCompetitorVisualPatterns(rows)[0]!;
 assert.equal(report.uniqueListings,20);
});
