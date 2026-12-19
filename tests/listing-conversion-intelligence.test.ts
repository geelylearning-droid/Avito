import assert from "node:assert/strict";
import test from "node:test";
import { buildConversionHypotheses, buildListingConversionObservation, buildListingPerformanceDiagnostics, compareConversionFeatures, compareConversionInteractions, extractListingConversionFeatures, filterListingConversionObservations } from "../src/application/content/listing-conversion-intelligence.js";

const content=(id:string,title:string,description:string)=>({id,propertyId:"property-1",listingId:"listing-1",title,description,sellingPoints:[],claims:[],complianceStatus:"PASSED",createdAt:"2026-10-01T00:00:00Z"} as any);
const windowFor=(listingId:string,views:number,contacts:number)=>({id:"window-"+listingId,listingId,from:"2026-10-01T00:00:00Z",to:"2026-10-02T00:00:00Z",views,contacts,impressions:views*3,source:"avito",capturedAt:"2026-10-02T00:00:00Z"} as any);


test("per-listing diagnostics compare conversion stages only with fully matched peers",()=>{
 const make=(id:string,views:number,contacts:number)=>buildListingConversionObservation({
  listingId:"listing-"+id,
  content:content("content-"+id,"2-комн. 50 м² центр","Преимущества: светлая. Покажем объект."),
  property:{id:"property-"+id,propertyType:"apartment",complex:"ЖК Тест",rooms:2,areaM2:55,priceKopecks:10_000_000_00,status:"AVAILABLE",features:[],advantages:[],disadvantages:[],infrastructureFacts:[],transportFacts:[],targetAudiences:[],provenance:{},createdAt:"2026-10-01T00:00:00Z",updatedAt:"2026-10-01T00:00:00Z"} as any,
  windows:[windowFor("listing-"+id,views,contacts)],
  capturedAt:"2026-10-30T00:00:00Z",
 });
 const rows=[make("a",100,6),make("b",100,6),make("c",100,5),make("d",100,6),make("e",100,1)];
 const result=buildListingPerformanceDiagnostics(rows);
 const weak=result.find(x=>x.listingId==="listing-e")!;
 assert.equal(weak.evidence,"MATCHED_DESCRIPTIVE");
 assert.equal(weak.weakestStage,"VIEW_TO_CONTACT");
 assert.equal(weak.peerListings,4);
 assert.equal(weak.causalClaimAllowed,false);
 assert.equal(result.find(x=>x.listingId==="listing-a")!.weakestStage,"NO_CLEAR_GAP");
 const lowVolume=buildListingPerformanceDiagnostics([make("low",10,1),...rows.slice(0,4)]).find(x=>x.listingId==="listing-low")!;
 assert.equal(lowVolume.weakestStage,"INSUFFICIENT_DATA");
});

test("extracts deterministic conversion features without claiming SEO or causality",()=>{
 const f=extractListingConversionFeatures({listingId:"listing-1",content:content("content-1","2-комн. 54 м² в центре","Светлая квартира с панорамным видом. Покажем объект по записи.\nПреимущества:\nРядом метро."),media:[{id:"m1",position:0,kind:"PHOTO",qualityScore:.9,attractivenessScore:.9,informationScore:.9}],leads:[{listingId:"listing-1",stage:"CONTACT",firstResponseSeconds:120,id:"lead-1",personKey:"p1",occurredAt:"2026-10-01T01:00:00Z",source:"crm"} as any]});
 assert.equal(f.hasNumericTitleDetail,true); assert.equal(f.hasLocationSignal,true); assert.equal(f.hasCta,true); assert.equal(f.hasHook,true); assert.equal(f.medianFirstResponseSeconds,120); assert.equal(f.source,"observed");
});

test("observation is insufficient without view-to-contact evidence",()=>{
 const o=buildListingConversionObservation({listingId:"listing-1",content:content("content-1","Квартира","Площадь 50 м²"),windows:[],capturedAt:"2026-10-30T00:00:00Z"});
 assert.equal(o.evidence,"INSUFFICIENT_DATA");
});

test("feature comparison stays observational",()=>{
 const rows=["1","2","3","4","5","6"].map((id,i)=>buildListingConversionObservation({listingId:"listing-"+id,content:content("content-"+id,i<3?"2-комн. 50 м² центр":"Квартира","Преимущества: светлая. Покажем объект."),windows:[windowFor("listing-"+id,100,i<3?10:5)],capturedAt:"2026-10-30T00:00:00Z"}));
 const signal=compareConversionFeatures(rows,3).find(x=>x.feature==="TITLE_HAS_NUMERIC_DETAIL")!;
 assert.equal(signal.evidence,"OBSERVATIONAL"); assert.equal(signal.causalClaimAllowed,false); assert.ok(Math.abs(signal.delta!-.05)<1e-10);
});


test("historical comparison deduplicates repeated snapshots of the same listing/content version",()=>{
 const base=buildListingConversionObservation({listingId:"listing-repeat",content:content("content-repeat","2-комн. 50 м² центр","Преимущества: светлая. Покажем объект."),windows:[windowFor("listing-repeat",100,10)],capturedAt:"2026-10-29T00:00:00Z"});
 const newer={...base,capturedAt:"2026-10-30T00:00:00Z",performance:{...base.performance,viewToContactRate:.2}};
 const controls=["c1","c2","c3"].map((id)=>buildListingConversionObservation({listingId:"listing-"+id,content:content("content-"+id,"Квартира","Преимущества: светлая. Покажем объект."),windows:[windowFor("listing-"+id,100,5)],capturedAt:"2026-10-30T00:00:00Z"}));
 const signal=compareConversionFeatures([base,newer,...controls]).find((x)=>x.feature==="TITLE_HAS_NUMERIC_DETAIL")!;
 assert.equal(signal.listingsWithFeature,1);
 assert.equal(signal.listingsWithoutFeature,3);
 assert.equal(signal.evidence,"INSUFFICIENT_DATA");
});


test("interaction signals remain observational",()=>{
 const rows=["1","2","3","4","5","6"].map((id,i)=>buildListingConversionObservation({listingId:"listing-"+id,content:content("content-"+id,i<3?"2-комн. 50 м² центр":"Квартира","Преимущества: светлая. Покажем объект."),windows:[windowFor("listing-"+id,100,i<3?10:5)],capturedAt:"2026-10-30T00:00:00Z"}));
 const interactions=compareConversionInteractions(rows,3);
 const signal=interactions.find((x)=>x.features[0]==="TITLE_HAS_NUMERIC_DETAIL"&&x.features[1]==="TITLE_HAS_LOCATION_SIGNAL")!;
 assert.equal(signal.evidence,"OBSERVATIONAL");
 assert.equal(signal.causalClaimAllowed,false);
 assert.equal(signal.listingsWithInteraction,3);
 assert.equal(signal.listingsWithoutInteraction,3);
 assert.ok(Math.abs(signal.delta!-.05)<1e-10);
});


test("default evidence policy refuses to infer a market pattern from three listings per arm",()=>{
 const rows=["1","2","3","4","5","6"].map((id,i)=>buildListingConversionObservation({listingId:"listing-"+id,content:content("content-"+id,i<3?"2-комн. 50 м² центр":"Квартира","Преимущества: светлая. Покажем объект."),windows:[windowFor("listing-"+id,100,i<3?10:5)],capturedAt:"2026-10-30T00:00:00Z"}));
 const signal=compareConversionFeatures(rows).find(x=>x.feature==="TITLE_HAS_NUMERIC_DETAIL")!;
 assert.equal(signal.evidence,"INSUFFICIENT_DATA");
 assert.equal(signal.adjustedDelta,undefined);
});
test("observational signals can become non-executable hypotheses",()=>{
 const signal={feature:"TITLE_HAS_NUMERIC_DETAIL" as const,listingsWithFeature:18,listingsWithoutFeature:17,withRate:.12,withoutRate:.08,delta:.04,adjustedDelta:.03,matchedCohorts:3,matchedListingsWithFeature:15,matchedListingsWithoutFeature:15,unmatchedListings:5,evidence:"OBSERVATIONAL" as const,causalClaimAllowed:false as const};
 const hypothesis=buildConversionHypotheses([signal])[0]!;
 assert.equal(hypothesis.evidence,"OBSERVATIONAL_HYPOTHESIS");
 assert.equal(hypothesis.executable,false);
 assert.equal(hypothesis.causalClaimAllowed,false);
 assert.equal(hypothesis.confidence,"MEDIUM");
});


test("verified semantic coverage is distinct from unverified SEO claims",()=>{
 const facts=[{key:"areaM2",value:50,provenance:{source:"operator",observedAt:"2026-10-01T00:00:00Z"}} as any,{key:"complex",value:"ЖК Солнечный",provenance:{source:"operator",observedAt:"2026-10-01T00:00:00Z"}} as any];
 const f=extractListingConversionFeatures({listingId:"listing-1",content:content("content-facts","Квартира 50 м²","Площадь 50 м². ЖК Солнечный. Покажем объект."),facts});
 assert.equal(f.featureFlags.VERIFIED_FACT_COVERAGE_HIGH,true);
});

test("multiple historical content versions from one listing count as one observational unit",()=>{
 const earlier=buildListingConversionObservation({listingId:"listing-repeat",content:content("content-old","2-комн. 50 м² центр","Преимущества: светлая. Покажем объект."),windows:[windowFor("listing-repeat",100,20)],capturedAt:"2026-10-29T00:00:00Z"});
 const latest=buildListingConversionObservation({listingId:"listing-repeat",content:content("content-new","Квартира","Преимущества: светлая. Покажем объект."),windows:[windowFor("listing-repeat",100,2)],capturedAt:"2026-10-30T00:00:00Z"});
 const controls=["c1","c2","c3"].map(id=>buildListingConversionObservation({listingId:"listing-"+id,content:content("content-"+id,"Квартира","Преимущества: светлая. Покажем объект."),windows:[windowFor("listing-"+id,100,5)],capturedAt:"2026-10-30T00:00:00Z"}));
 const signal=compareConversionFeatures([earlier,latest,...controls]).find(x=>x.feature==="TITLE_HAS_NUMERIC_DETAIL")!;
 assert.equal(signal.listingsWithFeature,0);
 assert.equal(signal.listingsWithoutFeature,4);
 assert.equal(signal.evidence,"INSUFFICIENT_DATA");
});

test("interaction comparisons count one latest observation per listing",()=>{
 const earlier=buildListingConversionObservation({listingId:"listing-repeat",content:content("content-old","2-комн. 50 м² центр","Преимущества: светлая. Покажем объект."),windows:[windowFor("listing-repeat",100,20)],capturedAt:"2026-10-29T00:00:00Z"});
 const latest=buildListingConversionObservation({listingId:"listing-repeat",content:content("content-new","Квартира","Преимущества: светлая. Покажем объект."),windows:[windowFor("listing-repeat",100,2)],capturedAt:"2026-10-30T00:00:00Z"});
 const controls=["c1","c2","c3"].map(id=>buildListingConversionObservation({listingId:"listing-"+id,content:content("content-"+id,"Квартира","Преимущества: светлая. Покажем объект."),windows:[windowFor("listing-"+id,100,5)],capturedAt:"2026-10-30T00:00:00Z"}));
 const signal=compareConversionInteractions([earlier,latest,...controls]).find(x=>x.features[0]==="TITLE_HAS_NUMERIC_DETAIL"&&x.features[1]==="TITLE_HAS_LOCATION_SIGNAL")!;
 assert.equal(signal.listingsWithInteraction,0);
 assert.equal(signal.listingsWithoutInteraction,4);
 assert.equal(signal.evidence,"INSUFFICIENT_DATA");
});

test("conversion evidence excludes metric windows that predate the current content version",()=>{
 const current=content("content-current","2-комн. 50 м² центр","Преимущества: светлая. Покажем объект.");
 current.createdAt="2026-10-02T00:00:00Z";
 const observation=buildListingConversionObservation({
  listingId:"listing-1",content:current,
  windows:[windowFor("listing-1",100,10)],
  leads:[{listingId:"listing-1",stage:"CONTACT",firstResponseSeconds:60,id:"lead-old",personKey:"p1",occurredAt:"2026-10-01T12:00:00Z",source:"crm"} as any],
  capturedAt:"2026-10-03T00:00:00Z",
 });
 assert.equal(observation.evidence,"INSUFFICIENT_DATA");
 assert.equal(observation.performance.viewToContactRate,undefined);
 assert.equal(observation.features.medianFirstResponseSeconds,undefined);
 assert.equal(observation.features.featureFlags.FAST_RESPONSE,undefined);
});

test("overlapping Avito windows cannot be summed into conversion evidence",()=>{
 const observation=buildListingConversionObservation({
  listingId:"listing-1",content:content("content-1","2-комн. 50 м² центр","Преимущества: светлая. Покажем объект."),
  windows:[
   windowFor("listing-1",100,10),
   {...windowFor("listing-1",80,8),id:"overlap",from:"2026-10-01T12:00:00Z",to:"2026-10-02T12:00:00Z"},
  ],
  capturedAt:"2026-10-03T00:00:00Z",
 });
 assert.equal(observation.evidence,"INSUFFICIENT_DATA");
 assert.equal(observation.performance.views,undefined);
 assert.equal(observation.performance.viewToContactRate,undefined);
});

test("response-speed feature uses only contacts in the measured listing window",()=>{
 const observation=buildListingConversionObservation({
  listingId:"listing-1",content:content("content-1","2-комн. 50 м² центр","Преимущества: светлая. Покажем объект."),
  windows:[windowFor("listing-1",100,10)],
  leads:[
   {listingId:"listing-1",stage:"CONTACT",firstResponseSeconds:60,id:"lead-in",personKey:"p1",occurredAt:"2026-10-01T12:00:00Z",source:"crm"} as any,
   {listingId:"listing-1",stage:"CONTACT",firstResponseSeconds:3600,id:"lead-out",personKey:"p2",occurredAt:"2026-10-03T12:00:00Z",source:"crm"} as any,
  ],
  capturedAt:"2026-10-03T00:00:00Z",
 });
 assert.equal(observation.features.medianFirstResponseSeconds,60);
 assert.equal(observation.features.featureFlags.FAST_RESPONSE,true);
});

test("conversion evidence retains valid post-edit windows while excluding older windows",()=>{
 const current=content("content-current","2-комн. 50 м² центр","Преимущества: светлая. Покажем объект.");
 current.createdAt="2026-10-02T00:00:00Z";
 const observation=buildListingConversionObservation({
  listingId:"listing-1",content:current,
  windows:[
   windowFor("listing-1",100,20),
   {...windowFor("listing-1",80,8),id:"after-edit",from:"2026-10-02T00:00:00Z",to:"2026-10-03T00:00:00Z"},
  ],
  capturedAt:"2026-10-04T00:00:00Z",
 });
 assert.equal(observation.evidence,"OBSERVATIONAL");
 assert.equal(observation.performance.views,80);
 assert.equal(observation.performance.contacts,8);
 assert.equal(observation.performance.viewToContactRate,0.1);
});

test("response-speed feature ignores CRM contacts in gaps between measured windows",()=>{
 const observation=buildListingConversionObservation({
  listingId:"listing-1",content:content("content-1","2-комн. 50 м² центр","Преимущества: светлая. Покажем объект."),
  windows:[
   windowFor("listing-1",100,10),
   {...windowFor("listing-1",100,10),id:"later",from:"2026-10-03T00:00:00Z",to:"2026-10-04T00:00:00Z"},
  ],
  leads:[
   {listingId:"listing-1",stage:"CONTACT",firstResponseSeconds:60,id:"lead-in",personKey:"p1",occurredAt:"2026-10-01T12:00:00Z",source:"crm"} as any,
   {listingId:"listing-1",stage:"CONTACT",firstResponseSeconds:3600,id:"lead-gap",personKey:"p2",occurredAt:"2026-10-02T12:00:00Z",source:"crm"} as any,
   {listingId:"listing-1",stage:"CONTACT",firstResponseSeconds:7200,id:"lead-non-crm",personKey:"p3",occurredAt:"2026-10-03T12:00:00Z",source:"avito"} as any,
  ],
  capturedAt:"2026-10-05T00:00:00Z",
 });
 assert.equal(observation.features.medianFirstResponseSeconds,60);
});

test("conversion window membership compares timezone-aware instants rather than ISO text",()=>{
 const observation=buildListingConversionObservation({
  listingId:"listing-1",content:content("content-1","2-комн. 50 м² центр","Преимущества: светлая. Покажем объект."),
  windows:[{
   ...windowFor("listing-1",100,10),
   from:"2026-10-01T05:00:00+02:00",
   to:"2026-10-02T05:00:00+02:00",
  }],
  leads:[{
   listingId:"listing-1",stage:"CONTACT",firstResponseSeconds:60,id:"lead-offset",
   personKey:"p1",occurredAt:"2026-10-01T00:30:00-04:00",source:"crm",
  } as any],
  capturedAt:"2026-10-02T04:00:00Z",
 });
 assert.equal(observation.evidence,"OBSERVATIONAL");
 assert.equal(observation.features.medianFirstResponseSeconds,60);
});

test("partial impression coverage is not reported as a complete total",()=>{
 const observation=buildListingConversionObservation({
  listingId:"listing-1",content:content("content-1","2-комн. 50 м² центр","Преимущества: светлая. Покажем объект."),
  windows:[
   windowFor("listing-1",100,10),
   {...windowFor("listing-1",80,8),id:"without-impressions",from:"2026-10-02T00:00:00Z",to:"2026-10-03T00:00:00Z",impressions:undefined},
  ],
  capturedAt:"2026-10-04T00:00:00Z",
 });
 assert.equal(observation.performance.impressions,undefined);
 assert.equal(observation.performance.views,180);
 assert.equal(observation.performance.contacts,18);
 assert.equal(observation.evidence,"OBSERVATIONAL");
});


test("feature signal reports raw and property-segment-matched conversion separately",()=>{
 const make=(id:string,feature:boolean,rate:number,complex:string,price:number)=>({
  listingId:id,capturedAt:"2026-11-01T00:00:00Z",
  features:{...extractListingConversionFeatures({listingId:id,content:content("content-"+id,feature?"2-комн. 50 м² центр":"Квартира","Преимущества: светлая. Покажем объект."),property:{id:"p-"+id,propertyType:"apartment",rooms:2,areaM2:50,pricePerM2Kopecks:price,priceKopecks:price*50,complex,features:[],advantages:[],disadvantages:[],infrastructureFacts:[],transportFacts:[],targetAudiences:[],provenance:{},status:"AVAILABLE",createdAt:"2026-10-01T00:00:00Z",updatedAt:"2026-10-01T00:00:00Z"} as any}),featureFlags:{...extractListingConversionFeatures({listingId:id,content:content("content-"+id,feature?"2-комн. 50 м² центр":"Квартира","Преимущества: светлая. Покажем объект." )}).featureFlags,TITLE_HAS_NUMERIC_DETAIL:feature}},
  performance:{viewToContactRate:rate,source:"avito+crm" as const},evidence:"OBSERVATIONAL" as const,
 });
 const rows=[
  make("a1",true,.20,"ЖК А",10000000),make("a2",true,.18,"ЖК А",10500000),make("a3",false,.10,"ЖК А",10000000),
  make("b1",true,.15,"ЖК Б",20000000),make("b2",false,.08,"ЖК Б",20000000),make("b3",false,.09,"ЖК Б",20500000),
  make("c1",true,.90,"ЖК В",30000000),make("c2",true,.85,"ЖК В",30500000),
 ];
 const signal=compareConversionFeatures(rows as any,2).find(x=>x.feature==="TITLE_HAS_NUMERIC_DETAIL")!;
 assert.equal(signal.evidence,"OBSERVATIONAL");
 assert.ok(signal.delta!==undefined);
 assert.equal(signal.rawDelta,signal.delta);
 assert.equal(signal.matchedCohorts,2);
 assert.equal(signal.matchedListingsWithFeature,3);
 assert.equal(signal.matchedListingsWithoutFeature,3);
 assert.ok(signal.adjustedDelta!==undefined);
 assert.deepEqual(signal.matchingDimensions,["propertyType","complex","rooms","areaM2","pricePerM2Kopecks","priceKopecks"]);
 assert.equal(signal.unmatchedListings,2);
});


test("incomplete property dimensions cannot produce an adjusted conversion estimate",()=>{
 const row=buildListingConversionObservation({listingId:"missing-dimensions",content:content("content-missing","Квартира","Описание"),property:{id:"p",propertyType:"apartment",features:[],advantages:[],disadvantages:[],infrastructureFacts:[],transportFacts:[],targetAudiences:[],provenance:{},status:"AVAILABLE",createdAt:"2026-10-01T00:00:00Z",updatedAt:"2026-10-01T00:00:00Z"} as any,windows:[windowFor("missing-dimensions",100,10)],capturedAt:"2026-10-30T00:00:00Z"});
 assert.equal(row.features.marketSegmentBaseKey,undefined);
 const signal=compareConversionFeatures([row],1).find(x=>x.feature==="TITLE_HAS_NUMERIC_DETAIL")!;
 assert.equal(signal.adjustedDelta,undefined);
 assert.equal(signal.missingPropertyDimensions,1);
});

test("analytics filters support rooms, area, price per square metre and total price",()=>{
 const make=(id:string,rooms:number,area:number,total:number,sqm:number)=>({
  listingId:id,capturedAt:"2026-11-01T00:00:00Z",
  features:{listingId:id,contentVersionId:"c-"+id,titleLength:10,titleTokenCount:2,descriptionLength:20,descriptionTokenCount:3,semanticTokenCount:4,descriptionParagraphs:1,hasCta:false,hasHook:false,hasStructure:false,hasNumericTitleDetail:false,hasLocationSignal:false,mediaCount:0,coverStrong:false,photoCountHigh:false,propertyType:"apartment",complex:"жк тест",rooms,areaM2:area,priceKopecks:total,pricePerM2Kopecks:sqm,marketSegmentBaseKey:`apartment|rooms-${rooms}|area-${Math.floor(area/10)*10}-${Math.floor(area/10)*10+9}|жк тест`,featureFlags:{TITLE_HAS_NUMERIC_DETAIL:false,TITLE_HAS_LOCATION_SIGNAL:false,DESCRIPTION_HAS_CTA:false,DESCRIPTION_HAS_HOOK:false,DESCRIPTION_HAS_STRUCTURE:false,SEMANTIC_DIVERSITY_HIGH:false,VERIFIED_FACT_COVERAGE_HIGH:false,COVER_STRONG:false,PHOTO_COUNT_HIGH:false,FAST_RESPONSE:false},source:"observed" as const},
  performance:{viewToContactRate:.1,source:"avito+crm" as const},evidence:"OBSERVATIONAL" as const,
 });
 const rows=[
  make("one",1,35,600_000_000,17_142_857),
  make("three",3,85,1_100_000_000,12_941_176),
  make("one-high",1,35,900_000_000,25_714_286),
 ];
 const filtered=filterListingConversionObservations(rows as any,{rooms:1,minAreaM2:30,maxAreaM2:40,minPriceKopecks:550_000_000,maxPriceKopecks:650_000_000,minPricePerM2Kopecks:15_000_000,maxPricePerM2Kopecks:18_000_000});
 assert.deepEqual(filtered.map(x=>x.listingId),["one"]);
 const byRoom=filterListingConversionObservations(rows as any,{rooms:[1,3]});
 assert.equal(byRoom.length,3);
 const normalized={...rows[0]!,features:{...rows[0]!.features,propertyType:"APARTMENT",complex:"ЖК ТЕСТ"}};
 assert.equal(filterListingConversionObservations([normalized] as any,{propertyType:"apartment",complex:"жк тест"}).length,1);
});
