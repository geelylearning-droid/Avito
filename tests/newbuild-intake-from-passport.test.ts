import assert from "node:assert/strict";
import test from "node:test";
import { buildNewBuildIntakeFromApprovedPassport } from "../src/application/content/newbuild-intake-from-passport.js";
import { addPassportFact } from "../src/application/property/add-passport-fact.js";
import { reviewPassportFact } from "../src/application/property/review-passport-fact.js";
import { updatePassportFactApplicability } from "../src/application/property/update-passport-fact-applicability.js";
import type { PropertyPassportDraft, PropertyPassportVersion, PassportFactObservation } from "../src/domain/property-passport.js";

const asOf="2026-12-23T12:00:00.000Z";

function makeFact(input:{
  id:string;key:string;scope:"COMPLEX"|"BUILDING"|"LOT";subjectId:string;
  value:string|number;sourceId:string;evidenceId:string;checked?:boolean;
}):PassportFactObservation {
  return {
    id:input.id,
    factKey:input.key,
    scope:input.scope,
    subjectId:input.subjectId,
    rawValue:input.value,
    normalizedValue:input.value,
    sourceId:input.sourceId,
    evidenceId:input.evidenceId,
    status:input.checked?"OPERATOR_CONFIRMED":"VERIFIED",
    extractionMethod:"MANUAL",
    confidence:1,
    observedAt:asOf,
    reviewedBy:"manager-1",
    reviewedAt:asOf,
    ...(input.checked?{
      checkedAt:asOf,
      checkedBy:"manager-1",
      checkEvidenceId:input.key==="lot.price"?"evidence-price-check":"evidence-availability-check",
    }:{}),
  };
}

function makeVersion(status:"APPROVED"|"DRAFT"="APPROVED"):PropertyPassportVersion {
  const facts=[
    makeFact({id:"fact-availability",key:"lot.availability",scope:"LOT",subjectId:"lot-1",value:"в продаже",sourceId:"inventory",evidenceId:"evidence-inventory",checked:true}),
    makeFact({id:"fact-price",key:"lot.price",scope:"LOT",subjectId:"lot-1",value:12_500_000,sourceId:"inventory",evidenceId:"evidence-inventory",checked:true}),
    makeFact({id:"fact-area",key:"lot.total_area",scope:"LOT",subjectId:"lot-1",value:65.5,sourceId:"inventory",evidenceId:"evidence-inventory"}),
    makeFact({id:"fact-rooms",key:"lot.rooms",scope:"LOT",subjectId:"lot-1",value:2,sourceId:"inventory",evidenceId:"evidence-inventory"}),
    makeFact({id:"fact-floor",key:"lot.floor",scope:"LOT",subjectId:"lot-1",value:10,sourceId:"inventory",evidenceId:"evidence-inventory"}),
    makeFact({id:"fact-floors",key:"lot.floors_total",scope:"LOT",subjectId:"lot-1",value:20,sourceId:"inventory",evidenceId:"evidence-inventory"}),
    makeFact({id:"fact-house",key:"avito.HouseType",scope:"BUILDING",subjectId:"building-1",value:"Монолитный",sourceId:"developer",evidenceId:"evidence-developer"}),
    makeFact({id:"fact-market",key:"avito.MarketType",scope:"COMPLEX",subjectId:"complex-1",value:"Новостройка",sourceId:"developer",evidenceId:"evidence-developer"}),
  ];
  return {
    id:"version-1",
    passportId:"passport-1",
    version:1,
    status,
    createdAt:asOf,
    createdBy:"manager-1",
    ...(status==="APPROVED"?{approvedBy:"manager-1",approvedAt:asOf}:{}),
    snapshot:{
      schemaVersion:"1.1",
      passportId:"passport-1",
      createdAt:asOf,
      complex:{id:"complex-1",name:"ЖК Северный",city:"Воронеж"},
      buildings:[{id:"building-1",complexId:"complex-1",name:"Корпус 1"}],
      lots:[{id:"lot-1",buildingId:"building-1",unitReference:"Кв. 101"}],
      sources:[
        {id:"inventory",kind:"AUTHORIZED_INVENTORY",authority:"AUTHORIZED_INVENTORY",evidenceClass:"A",title:"Утверждённая выгрузка лотов",url:"https://developer.example.test/inventory",accessStatus:"ALLOWED",registeredAt:asOf},
        {id:"developer",kind:"DEVELOPER_WEBSITE",authority:"OFFICIAL_DEVELOPER",evidenceClass:"A",title:"Официальный сайт застройщика",url:"https://developer.example.test",accessStatus:"ALLOWED",registeredAt:asOf},
      ],
      artifacts:[
        {id:"artifact-plan",sourceId:"developer",url:"https://cdn.example.test/plan.jpg",mediaType:"image/jpeg",sha256:"a".repeat(64),byteSize:1024,capturedAt:asOf},
        {id:"artifact-visual",sourceId:"developer",url:"https://cdn.example.test/visual.jpg",mediaType:"image/jpeg",sha256:"b".repeat(64),byteSize:1024,capturedAt:asOf},
      ],
      evidence:[
        {id:"evidence-inventory",sourceId:"inventory",locatorKind:"MANUAL_CONFIRMATION",locator:"inventory row 101",excerpt:"Lot 101 facts"},
        {id:"evidence-availability-check",sourceId:"inventory",locatorKind:"MANUAL_CONFIRMATION",locator:"availability check 2026-12-23",excerpt:"Confirmed available"},
        {id:"evidence-price-check",sourceId:"inventory",locatorKind:"MANUAL_CONFIRMATION",locator:"price check 2026-12-23",excerpt:"Confirmed current lot price"},
        {id:"evidence-developer",sourceId:"developer",locatorKind:"TEXT_EXCERPT",locator:"project/building details",excerpt:"Official project characteristics"},
      ],
      facts,
      applicability:[
        {id:"app-house",factId:"fact-house",targetScope:"LOT",targetSubjectIds:["lot-1"],evidenceId:"evidence-developer",rationale:"Building characteristic applies to this lot",reviewedBy:"manager-1",reviewedAt:asOf},
        {id:"app-market",factId:"fact-market",targetScope:"LOT",targetSubjectIds:["lot-1"],evidenceId:"evidence-developer",rationale:"Complex market type applies to this lot",reviewedBy:"manager-1",reviewedAt:asOf},
      ],
      media:[
        {id:"media-plan",subjectScope:"LOT",subjectId:"lot-1",kind:"UNIT_PLAN",sourceId:"developer",artifactId:"artifact-plan",rightsStatus:"CONFIRMED",rightsConfirmedBy:"manager-1",rightsConfirmedAt:asOf,capturedAt:asOf,displayLabel:"План квартиры"},
        {id:"media-visual",subjectScope:"LOT",subjectId:"lot-1",kind:"VISUALIZATION",sourceId:"developer",artifactId:"artifact-visual",rightsStatus:"CONFIRMED",rightsConfirmedBy:"manager-1",rightsConfirmedAt:asOf,capturedAt:asOf,displayLabel:"Визуализация"},
      ],
    },
  };
}

test("builds a trusted new-build intake only from an approved passport and explicit lot applicability",()=>{
  const result=buildNewBuildIntakeFromApprovedPassport(makeVersion(), "lot-1", asOf);
  assert.equal(result.valid,true);
  assert.equal(result.complete,true);
  assert.equal(result.profile?.marketType,"NEW_BUILD");
  assert.equal(result.profile?.city,"Воронеж");
  assert.equal(result.profile?.lots[0]?.facts.find(item=>item.key==="lot.price")?.verified,true);
  assert.equal(result.profile?.buildingFacts?.[0]?.facts[0]?.appliesTo?.targetSubjectId,"lot-1");
  assert.equal(result.profile?.complexFacts[0]?.appliesTo?.targetSubjectId,"lot-1");
  assert.deepEqual(result.imageUrls,["https://cdn.example.test/plan.jpg"]);
  assert.ok(result.profile?.media.some(item=>item.kind==="VISUALIZATION"&&item.displayLabel==="Визуализация"));
  const price=result.profile?.lots[0]?.facts.find(item=>item.key==="lot.price");
  assert.equal(price?.checkedAt,asOf);
  assert.equal(price?.checkedBy,"manager-1");
  assert.equal(price?.checkEvidenceReference,"price check 2026-12-23");
});

test("warns when an applicable building or complex fact has an unsupported normalized value",()=>{
  const base=makeVersion();
  const buildingFact:PassportFactObservation={
    id:"fact-building-elevator-boolean",factKey:"building.has_elevator",scope:"BUILDING",subjectId:"building-1",
    rawValue:true,normalizedValue:true,sourceId:"developer",evidenceId:"evidence-developer",
    status:"VERIFIED",extractionMethod:"MANUAL",confidence:1,observedAt:asOf,reviewedBy:"manager-1",reviewedAt:asOf,
  };
  const complexFact:PassportFactObservation={
    id:"fact-complex-parking-boolean",factKey:"complex.has_parking",scope:"COMPLEX",subjectId:"complex-1",
    rawValue:false,normalizedValue:false,sourceId:"developer",evidenceId:"evidence-developer",
    status:"VERIFIED",extractionMethod:"MANUAL",confidence:1,observedAt:asOf,reviewedBy:"manager-1",reviewedAt:asOf,
  };
  const version:PropertyPassportVersion={
    ...base,
    snapshot:{
      ...base.snapshot,
      facts:[...base.snapshot.facts,buildingFact,complexFact],
      applicability:[
        ...(base.snapshot.applicability??[]),
        {id:"app-building-boolean",factId:buildingFact.id,targetScope:"LOT",targetSubjectIds:["lot-1"],evidenceId:"evidence-developer",rationale:"Lift applies to selected lot",reviewedBy:"manager-1",reviewedAt:asOf},
        {id:"app-complex-boolean",factId:complexFact.id,targetScope:"LOT",targetSubjectIds:["lot-1"],evidenceId:"evidence-developer",rationale:"Parking applies to selected lot",reviewedBy:"manager-1",reviewedAt:asOf},
      ],
    },
  };
  const result=buildNewBuildIntakeFromApprovedPassport(version,"lot-1",asOf);
  assert.equal(result.valid,true,JSON.stringify(result.issues));
  assert.equal(result.complete,false);
  assert.ok(result.issues.some(item=>item.code==="PASSPORT_FACT_VALUE_UNSUPPORTED"&&item.subjectId==="lot-1"));
  assert.equal(result.issues.filter(item=>item.code==="PASSPORT_FACT_VALUE_UNSUPPORTED").length,2);
  assert.equal(result.profile?.buildingFacts?.[0]?.facts.some(item=>item.key===buildingFact.factKey),false);
  assert.equal(result.profile?.complexFacts.some(item=>item.key===complexFact.factKey),false);
});

test("refuses draft passport versions and unknown lots",()=>{
  const draft=buildNewBuildIntakeFromApprovedPassport(makeVersion("DRAFT"),"lot-1",asOf);
  assert.equal(draft.valid,false);
  assert.ok(draft.issues.some(item=>item.code==="PASSPORT_VERSION_NOT_APPROVED"));
  const missing=buildNewBuildIntakeFromApprovedPassport(makeVersion(),"lot-missing",asOf);
  assert.equal(missing.valid,false);
  assert.ok(missing.issues.some(item=>item.code==="PASSPORT_LOT_NOT_FOUND"));
});


test("manual Avito directory ID must pass candidate review and exact-lot applicability before reaching trusted intake",()=>{
  const base=makeVersion();
  const draft=structuredClone(base.snapshot) as unknown as PropertyPassportDraft;
  const operatorSource={
    id:"operator-source",kind:"OPERATOR" as const,authority:"OPERATOR_CONFIRMATION" as const,evidenceClass:"C" as const,
    title:"Подтверждение менеджера",accessStatus:"ALLOWED" as const,registeredAt:asOf,
  };
  const passportWithOperatorSource={...draft,sources:[...draft.sources,operatorSource]};
  const added=addPassportFact({
    passport:passportWithOperatorSource,scope:"COMPLEX",factKey:"avito.NewDevelopmentId",
    subjectId:"complex-1",value:"directory-123",
    rationale:"ID получен из справочника Avito для ЖК Северный.",
    reviewerId:"manager-1",observedAt:asOf,createId:(kind)=>"manual-"+kind,
  });
  assert.equal(added.fact.status,"CANDIDATE");

  const reviewed=reviewPassportFact({
    passport:added.passport,factId:added.fact.id,decision:{action:"APPROVE"},
    reviewerId:"manager-1",reviewedAt:asOf,createId:(kind)=>"review-"+kind,
  });
  assert.equal(reviewed.reviewedFact.status,"OPERATOR_CONFIRMED");

  const linked=updatePassportFactApplicability({
    passport:reviewed.passport,
    decision:{
      action:"CREATE",factId:added.fact.id,targetScope:"LOT",targetSubjectIds:["lot-1"],
      rationale:"ID справочника подтверждён для квартиры 101 в корпусе 1.",
    },
    reviewerId:"manager-1",reviewedAt:asOf,createId:()=>"applicability-evidence",
  });
  const approvedVersion:PropertyPassportVersion={
    ...base,status:"APPROVED",approvedBy:"manager-1",approvedAt:asOf,snapshot:linked.passport,
  };
  const intake=buildNewBuildIntakeFromApprovedPassport(approvedVersion,"lot-1",asOf);
  assert.equal(intake.valid,true,JSON.stringify(intake.issues));
  const mapped=intake.profile?.complexFacts.find(item=>item.key==="avito.NewDevelopmentId");
  assert.equal(mapped?.value,"directory-123");
  assert.equal(mapped?.verified,true);
  assert.equal(mapped?.appliesTo?.targetScope,"LOT");
  assert.equal(mapped?.appliesTo?.targetSubjectId,"lot-1");
});
