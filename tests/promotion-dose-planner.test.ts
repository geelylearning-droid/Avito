import { strict as assert } from "node:assert";
import test from "node:test";
import type { ContentVersion, Listing, Property } from "../src/domain/model.js";
import { findPromotionDoseCohorts, doseTargets, promotionDoseScopeKey } from "../src/application/experiments/promotion-dose-planner.js";

const id=(n:number)=>`00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
const dataset=(count:number)=>{
  const properties: Property[]=Array.from({length:count},(_,i)=>({
    id:id(i+1),complex:"ЖК Северный",propertyType:"APARTMENT",rooms:2,
    priceKopecks:850_000_000,areaM2:62,status:"AVAILABLE" as const,available:true,
    features:[],advantages:[],disadvantages:[],infrastructureFacts:[],transportFacts:[],
    targetAudiences:[],provenance:{},createdAt:"2026-10-30T00:00:00Z",updatedAt:"2026-10-30T00:00:00Z",
  }));
  const items: Array<{listing: Listing; currentContent: ContentVersion; facts: []}> = properties.map((p,i)=>({
    listing:{id:id(i+1),propertyId:p.id,platform:"avito" as const,state:"ACTIVE" as const,autonomyLevel:"L1" as const,createdAt:"2026-10-30T00:00:00Z",updatedAt:"2026-10-30T00:00:00Z"},
    currentContent:{id:id(i+100),propertyId:p.id,title:"t",description:"d",sellingPoints:[],claims:[],complianceStatus:"PASSED" as const,createdAt:"2026-10-30T00:00:00Z",updatedAt:"2026-10-30T00:00:00Z"},
    facts:[],
  }));
  return {items,properties,windows:[],leads:[]};
};
const policy={minimumListingsPerArm:10,incrementalSpendKopecks:10000,measurementDays:7};

test("creates an exact comparable-property cohort only when all four arms have enough listings",()=>{
  const cohorts=findPromotionDoseCohorts(dataset(40),policy);
  assert.equal(cohorts.length,1);
  assert.match(cohorts[0]!.scopeKey,/COMPARABLE_PROPERTY/);
  assert.equal(cohorts[0]!.listingIds.length,40);
  assert.deepEqual(doseTargets(10000),{CONTROL:0,LOW:10000,MEDIUM:20000,HIGH:30000});
});

test("splits properties by complex, rooms, price band and area band",()=>{
  const d=dataset(200);
  d.properties.forEach((p,i)=>{
    if(i>=80) p.complex="ЖК Южный";
    if(i>=40&&i<80) p.rooms=3;
    if(i>=120&&i<160) p.priceKopecks=1_050_000_000;
    if(i>=160) p.areaM2=72;
  });
  const cohorts=findPromotionDoseCohorts(d,policy);
  assert.equal(cohorts.length,5);
  assert.ok(cohorts.every((cohort)=>cohort.listingIds.length===40));
});

test("does not mix property types inside a comparable cohort",()=>{
  const d=dataset(80);
  d.properties.forEach((p,i)=>{if(i>=40)p.propertyType="STUDIO"});
  const cohorts=findPromotionDoseCohorts(d,policy);
  assert.equal(cohorts.length,2);
  assert.ok(cohorts.every((cohort)=>cohort.listingIds.length===40));
});

test("excludes properties without verified comparison dimensions",()=>{
  const d=dataset(80);
  d.properties.forEach((p,i)=>{
    if(i===0)p.complex=undefined;
    if(i===1)p.rooms=undefined;
    if(i===2)p.priceKopecks=undefined;
    if(i===3)p.areaM2=undefined;
  });
  const cohorts=findPromotionDoseCohorts(d,policy);
  assert.equal(cohorts.length,1);
  assert.equal(cohorts[0]!.listingIds.length,76);
});

test("excludes non-live listings and unavailable properties",()=>{
  const d=dataset(80);
  d.items.forEach((item,i)=>{if(i<20)item.listing.state="EXPIRED"});
  d.properties.forEach((property,i)=>{if(i>=20&&i<40)property.status="RESERVED"});
  const cohorts=findPromotionDoseCohorts(d,policy);
  assert.equal(cohorts.length,1);
  assert.equal(cohorts[0]!.listingIds.length,40);
});

test("excludes every listing for a property with multiple live Avito ads",()=>{
  const d=dataset(80);
  const duplicate={...d.items[0]!,listing:{...d.items[0]!.listing,id:id(999)}};
  d.items.push(duplicate);
  const cohorts=findPromotionDoseCohorts(d,policy);
  assert.equal(cohorts.length,1);
  assert.equal(cohorts[0]!.listingIds.length,79);
  assert.ok(!cohorts[0]!.listingIds.includes(id(1)));
});

test("deduplicates repeated listing records and rejects undersized comparable cohorts",()=>{
  const d=dataset(39);
  d.items.push(d.items[0]!);
  assert.deepEqual(findPromotionDoseCohorts(d,policy),[]);
});

test("rejects dose targets that overflow safe integer accounting",()=>{
  assert.throws(()=>doseTargets(Math.floor(Number.MAX_SAFE_INTEGER/2)),/safe integer range/);
});


test("daily optimizer scope key is identical to the randomized cohort scope",()=>{
  const d=dataset(40);
  const cohort=findPromotionDoseCohorts(d,policy)[0]!;
  const property=d.properties[0]!;
  assert.equal(promotionDoseScopeKey(property),cohort.scopeKey);
  assert.match(cohort.scopeKey,/COMPARABLE_PROPERTY/);
});
