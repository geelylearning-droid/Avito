import test from "node:test";
import assert from "node:assert/strict";
import { analyzeTitlePerformance, type TitlePerformanceObservation } from "../src/application/competitive-intelligence/title-performance-intelligence.js";
const make=(id:string,hasNumber:boolean):TitlePerformanceObservation=>({id,city:"Казань",district:"Центр",propertyType:"apartment",rooms:2,areaSqm:54,priceRub:9000000,searchQuery:"2-комнатная квартира центр",title:hasNumber?"2-комнатная квартира 54 м² в центре":"Квартира с ремонтом рядом с парком",impressions:1000,views:hasNumber?100:50,contacts:hasNumber?5:4,metricsWindowDays:7,metricsSourceVerified:true});
test("three competitor listings cannot establish title effectiveness",()=>{
 const r=analyzeTitlePerformance([make("1",true),make("2",true),make("3",false)])[0]!;
 assert.equal(r.status,"INSUFFICIENT_DATA");
 assert.equal(r.features.find(x=>x.key==="NUMERIC_DETAIL")!.medianCtrWith,null);
 assert.ok(r.overallLimitations.some(x=>x.includes("меньше 20")));
});
test("compares title hooks on CTR separately from views and contact conversion when evidence threshold is met",()=>{
 const rows=Array.from({length:20},(_,i)=>make(String(i),i<10));
 const r=analyzeTitlePerformance(rows)[0]!;
 const f=r.features.find(x=>x.key==="NUMERIC_DETAIL")!;
 assert.equal(r.status,"OBSERVATIONAL");
 assert.equal(f.evidence,"OBSERVATIONAL");
 assert.equal(f.medianCtrWith,0.1);
 assert.equal(f.medianCtrWithout,0.05);
 assert.equal(f.medianViewsPerDayWith,100/7);
 assert.equal(f.medianContactRateWith,0.05);
 assert.ok(f.limitations.some(x=>x.includes("не доказывает")));
});
test("unverified or non-comparable metric windows do not enter performance arms",()=>{
 const rows=Array.from({length:20},(_,i)=>({...make(String(i),i<10),metricsSourceVerified:false}));
 const r=analyzeTitlePerformance(rows)[0]!;
 assert.equal(r.verifiedMetricListings,0);
 assert.equal(r.status,"INSUFFICIENT_DATA");
});
test("separates search queries and property segments",()=>{
 const rows=[...Array.from({length:20},(_,i)=>make(String(i),i<10)),...Array.from({length:20},(_,i)=>({...make("other-"+i,i<10),searchQuery:"квартира у метро"}))];
 assert.equal(analyzeTitlePerformance(rows).length,2);
});
