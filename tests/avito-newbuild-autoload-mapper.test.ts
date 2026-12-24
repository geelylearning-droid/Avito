import assert from "node:assert/strict";
import test from "node:test";
import {
  mapNewBuildLotToAvitoAutoloadRecord,
} from "../src/application/ingestion/avito-newbuild-autoload-mapper.js";
import type { NewBuildFact, NewBuildIntakeProfile } from "../src/application/content/newbuild-intake.js";
import type { AvitoAutoloadField, AvitoAutoloadFieldContent } from "../src/integrations/avito/autoload-category-schema.js";

const asOf="2026-12-23T12:00:00.000Z";

function fact(key:string,value:string|number,scope:NewBuildFact["scope"],extra:Partial<NewBuildFact>={}):NewBuildFact {
  return {key,value,scope,verified:true,...extra};
}
function appliesTo(lotId:string) {
  return {
    relationId:"approved-relation-1",
    targetScope:"LOT" as const,
    targetSubjectId:lotId,
    rationale:"This building/complex fact explicitly applies to the selected lot",
    evidenceReference:"passport-evidence-1",
    reviewedBy:"operator-1",
    reviewedAt:asOf,
  };
}
function rule(input:Partial<AvitoAutoloadFieldContent>={}):AvitoAutoloadFieldContent {
  return {values:[],dependencies:[],dependenciesText:[],warnings:[],raw:{},...input};
}
function field(tag:string):AvitoAutoloadField {
  return {tag,feedFormats:["xml"],content:[rule({fieldType:"input",dataType:"string"})],children:[],raw:{}};
}
function makeProfile(overrides:Partial<NewBuildIntakeProfile>={}):NewBuildIntakeProfile {
  return {
    marketType:"NEW_BUILD",
    listingScope:"LOT",
    constructionStage:"UNDER_CONSTRUCTION",
    city:"Воронеж",
    complexName:"ЖК Северный",
    lots:[{
      id:"lot-1",
      buildingId:"building-1",
      facts:[
        fact("availability","в продаже","LOT",{
          checkedAt:asOf,checkedBy:"manager-1",checkEvidenceReference:"availability-check-1",
        }),
        fact("lot.price",12_500_000,"LOT",{
          checkedAt:asOf,checkedBy:"manager-1",checkEvidenceReference:"price-check-1",
        }),
        fact("lot.total_area",65.5,"LOT"),
        fact("lot.rooms",2,"LOT"),
        fact("lot.floor",10,"LOT"),
        fact("lot.floors_total",20,"LOT"),
      ],
    }],
    buildingFacts:[{
      buildingId:"building-1",
      facts:[fact("avito.HouseType","Монолитный","BUILDING",{
        buildingId:"building-1",appliesTo:appliesTo("lot-1"),
      })],
    }],
    complexFacts:[fact("avito.MarketType","Новостройка","COMPLEX",{
      appliesTo:appliesTo("lot-1"),
    })],
    media:[],
    ...overrides,
  };
}

test("maps verified lot facts and explicitly approved building/complex facts to exact Avito fields",()=>{
  const result=mapNewBuildLotToAvitoAutoloadRecord({
    profile:makeProfile(),
    lotId:"lot-1",
    category:"Квартиры",
    title:"2-комнатная квартира в ЖК Северный",
    description:"Готовое описание объявления",
    images:["https://cdn.example.test/plan.jpg"],
    fields:["Title","Description","City","NewDevelopmentName","Price","Square","Rooms","Floor","Floors","HouseType","MarketType","OperationType"].map(field),
    configuredValues:{OperationType:"Продам"},
    asOf,
  });
  assert.equal(result.valid,true);
  assert.equal(result.complete,true);
  assert.deepEqual(result.record?.values,{
    Title:"2-комнатная квартира в ЖК Северный",
    Description:"Готовое описание объявления",
    City:"Воронеж",
    NewDevelopmentName:"ЖК Северный",
    OperationType:"Продам",
    Price:12_500_000,
    Square:65.5,
    Rooms:2,
    Floor:10,
    Floors:20,
    HouseType:"Монолитный",
    MarketType:"Новостройка",
  });
  assert.deepEqual(result.factKeysUsed,[
    "lot.price","lot.total_area","lot.rooms","lot.floor","lot.floors_total","avito.HouseType","avito.MarketType",
  ]);
  assert.equal(result.record?.id,"lot-1");
  assert.equal(result.record?.category,"Квартиры");
});

test("excludes unverified facts and does not invent missing Avito values",()=>{
  const profile=makeProfile();
  const lot=profile.lots[0]!;
  const changed:NewBuildIntakeProfile={
    ...profile,
    lots:[{...lot,facts:lot.facts.map(item=>item.key==="lot.price"?{...item,verified:false}:item)}],
  };
  const result=mapNewBuildLotToAvitoAutoloadRecord({
    profile:changed,lotId:"lot-1",category:"Квартиры",title:"Заголовок",description:"Описание",
    fields:["Title","Description","Price","Square"].map(field),asOf,
  });
  assert.equal(result.valid,false,"an unverified price cannot be published even when other fields map");
  assert.equal(result.complete,false);
  assert.equal(result.record,undefined);
  assert.ok(result.errors.some(item=>item.code==="lot_price_unconfirmed"));
  assert.ok(result.warnings.some(item=>item.code==="FACT_NOT_VERIFIED"));
});

test("blocks a lot when its price check is stale, future-dated or lacks evidence",()=>{
  const profile=makeProfile();
  const lot=profile.lots[0]!;
  const stale:NewBuildIntakeProfile={
    ...profile,
    lots:[{...lot,facts:lot.facts.map(item=>item.key==="lot.price"?{...item,checkedAt:"2026-12-20T10:00:00.000Z"}:item)}],
  };
  const staleResult=mapNewBuildLotToAvitoAutoloadRecord({
    profile:stale,lotId:"lot-1",category:"Квартиры",title:"Заголовок",description:"Описание",
    fields:["Title","Description","Price"].map(field),asOf,
  });
  assert.equal(staleResult.valid,false);
  assert.ok(staleResult.errors.some(item=>item.code==="lot_price_unconfirmed"));

  const future:NewBuildIntakeProfile={
    ...profile,
    lots:[{...lot,facts:lot.facts.map(item=>item.key==="lot.price"?{...item,checkedAt:"2026-12-23T13:00:00.000Z"}:item)}],
  };
  const futureResult=mapNewBuildLotToAvitoAutoloadRecord({
    profile:future,lotId:"lot-1",category:"Квартиры",title:"Заголовок",description:"Описание",
    fields:["Title","Description","Price"].map(field),asOf,
  });
  assert.equal(futureResult.valid,false);
  assert.ok(futureResult.errors.some(item=>item.code==="lot_price_unconfirmed"));

  const noEvidence:NewBuildIntakeProfile={
    ...profile,
    lots:[{...lot,facts:lot.facts.map(item=>item.key==="lot.price"?{...item,checkEvidenceReference:undefined}:item)}],
  };
  const noEvidenceResult=mapNewBuildLotToAvitoAutoloadRecord({
    profile:noEvidence,lotId:"lot-1",category:"Квартиры",title:"Заголовок",description:"Описание",
    fields:["Title","Description","Price"].map(field),asOf,
  });
  assert.equal(noEvidenceResult.valid,false);
  assert.ok(noEvidenceResult.errors.some(item=>item.code==="lot_price_unconfirmed"));
});

test("blocks a lot without fresh, confirmed availability",()=>{
  const profile=makeProfile();
  const lot=profile.lots[0]!;
  const changed:NewBuildIntakeProfile={
    ...profile,
    lots:[{...lot,facts:lot.facts.filter(item=>item.key!=="availability")}],
  };
  const result=mapNewBuildLotToAvitoAutoloadRecord({
    profile:changed,lotId:"lot-1",category:"Квартиры",title:"Заголовок",description:"Описание",
    fields:["Title","Description","Price"].map(field),asOf,
  });
  assert.equal(result.valid,false);
  assert.ok(result.errors.some(item=>item.code==="lot_availability_unconfirmed"));
  assert.equal(result.record,undefined);
});

test("rejects conflicting fact and owner-config values for the same Avito field",()=>{
  const result=mapNewBuildLotToAvitoAutoloadRecord({
    profile:makeProfile(),lotId:"lot-1",category:"Квартиры",title:"Заголовок",description:"Описание",
    fields:["Title","Description","Price"].map(field),
    configuredValues:{Price:13_000_000},
    asOf,
  });
  assert.equal(result.valid,false);
  assert.ok(result.errors.some(item=>item.code==="FIELD_MAPPING_CONFLICT"&&item.tag==="Price"));
});

test("does not inherit a complex fact unless its applicability targets this exact lot",()=>{
  const profile=makeProfile({
    complexFacts:[fact("avito.MarketType","Новостройка","COMPLEX",{appliesTo:appliesTo("another-lot")})],
  });
  const result=mapNewBuildLotToAvitoAutoloadRecord({
    profile,lotId:"lot-1",category:"Квартиры",title:"Заголовок",description:"Описание",
    fields:["Title","Description","MarketType","Price","Square","Rooms","Floor","Floors"].map(field),asOf,
  });
  assert.equal(result.valid,true);
  assert.equal(result.record?.values.MarketType,undefined);
  assert.deepEqual(result.factKeysUsed,["lot.price","lot.total_area","lot.rooms","lot.floor","lot.floors_total"]);
});


test("maps configured values to nested XML category fields",()=>{
  const base=makeProfile();
  const profile:NewBuildIntakeProfile={
    ...base,
    lots:base.lots.map(lot=>({...lot,facts:lot.facts.filter(item=>item.key==="availability")})),
    buildingFacts:[],
    complexFacts:[],
  };
  const nestedGroup:AvitoAutoloadField={
    ...field("Development"),
    feedFormats:[],
    children:[field("NewDevelopmentId")],
  };
  const result=mapNewBuildLotToAvitoAutoloadRecord({
    profile,
    lotId:"lot-1",
    category:"Квартиры",
    title:"Заголовок квартиры",
    description:"Описание квартиры",
    fields:[field("Title"),field("Description"),nestedGroup],
    configuredValues:{NewDevelopmentId:"directory-123"},
    asOf,
  });
  assert.equal(result.valid,true);
  assert.equal(result.complete,true);
  assert.equal(result.record?.values.NewDevelopmentId,"directory-123");
  assert.deepEqual(result.warnings,[]);
});


test("maps a reviewed Avito development directory ID only to its explicitly linked lot",()=>{
  const base=makeProfile();
  const profile:NewBuildIntakeProfile={
    ...base,
    lots:base.lots.map(lot=>({...lot,facts:lot.facts.filter(item=>item.key==="availability")})),
    buildingFacts:[],
    complexFacts:[fact("avito.NewDevelopmentId","directory-123","COMPLEX",{appliesTo:appliesTo("lot-1")})],
  };
  const nestedGroup:AvitoAutoloadField={
    ...field("Development"),
    feedFormats:[],
    children:[field("NewDevelopmentId")],
  };
  const result=mapNewBuildLotToAvitoAutoloadRecord({
    profile,lotId:"lot-1",category:"Квартиры",
    title:"Заголовок квартиры",description:"Описание квартиры",
    fields:[field("Title"),field("Description"),nestedGroup],asOf,
  });
  assert.equal(result.valid,true);
  assert.equal(result.complete,true);
  assert.equal(result.record?.values.NewDevelopmentId,"directory-123");
  assert.deepEqual(result.factKeysUsed,["avito.NewDevelopmentId"]);
  assert.deepEqual(result.warnings,[]);
});


test("does not map an Avito development directory ID when its reviewed relation targets another lot",()=>{
  const base=makeProfile();
  const profile:NewBuildIntakeProfile={
    ...base,
    lots:base.lots.map(lot=>({...lot,facts:lot.facts.filter(item=>item.key==="availability")})),
    buildingFacts:[],
    complexFacts:[fact("avito.NewDevelopmentId","directory-123","COMPLEX",{appliesTo:appliesTo("lot-2")})],
  };
  const nestedGroup:AvitoAutoloadField={
    ...field("Development"),
    feedFormats:[],
    children:[field("NewDevelopmentId")],
  };
  const result=mapNewBuildLotToAvitoAutoloadRecord({
    profile,lotId:"lot-1",category:"Квартиры",
    title:"Заголовок квартиры",description:"Описание квартиры",
    fields:[field("Title"),field("Description"),nestedGroup],asOf,
  });
  assert.equal(result.valid,true);
  assert.equal(result.complete,true);
  assert.equal(result.record?.values.NewDevelopmentId,undefined);
  assert.deepEqual(result.factKeysUsed,[]);
  assert.deepEqual(result.warnings,[]);
});

test("does not export an unreviewed Avito development directory ID candidate",()=>{
  const base=makeProfile();
  const profile:NewBuildIntakeProfile={
    ...base,
    lots:base.lots.map(lot=>({...lot,facts:lot.facts.filter(item=>item.key==="availability")})),
    buildingFacts:[],
    complexFacts:[fact("avito.NewDevelopmentId","directory-123","COMPLEX",{
      verified:false,appliesTo:appliesTo("lot-1"),
    })],
  };
  const nestedGroup:AvitoAutoloadField={
    ...field("Development"),feedFormats:[],children:[field("NewDevelopmentId")],
  };
  const result=mapNewBuildLotToAvitoAutoloadRecord({
    profile,lotId:"lot-1",category:"Квартиры",
    title:"Заголовок квартиры",description:"Описание квартиры",
    fields:[field("Title"),field("Description"),nestedGroup],asOf,
  });
  assert.equal(result.valid,true);
  assert.equal(result.complete,false);
  assert.equal(result.record?.values.NewDevelopmentId,undefined);
  assert.ok(result.warnings.some(item=>item.code==="FACT_NOT_VERIFIED"&&item.tag==="NewDevelopmentId"));
});

test("does not export a reviewed Avito development directory ID linked to another apartment",()=>{
  const base=makeProfile();
  const profile:NewBuildIntakeProfile={
    ...base,
    lots:base.lots.map(lot=>({...lot,facts:lot.facts.filter(item=>item.key==="availability")})),
    buildingFacts:[],
    complexFacts:[fact("avito.NewDevelopmentId","directory-123","COMPLEX",{
      appliesTo:appliesTo("another-lot"),
    })],
  };
  const nestedGroup:AvitoAutoloadField={
    ...field("Development"),feedFormats:[],children:[field("NewDevelopmentId")],
  };
  const result=mapNewBuildLotToAvitoAutoloadRecord({
    profile,lotId:"lot-1",category:"Квартиры",
    title:"Заголовок квартиры",description:"Описание квартиры",
    fields:[field("Title"),field("Description"),nestedGroup],asOf,
  });
  assert.equal(result.valid,true);
  assert.equal(result.complete,true);
  assert.equal(result.record?.values.NewDevelopmentId,undefined);
  assert.deepEqual(result.factKeysUsed,[]);
  assert.deepEqual(result.warnings,[]);
});



test("does not leak a direct lot fact whose explicit subject ID belongs to another lot",()=> {
  const profile=makeProfile();
  const lot=profile.lots[0]!;
  const changed:NewBuildIntakeProfile={
    ...profile,
    lots:[{...lot,facts:lot.facts.map(item=>item.key==="lot.total_area"?{...item,subjectId:"another-lot"}:item)}],
  };
  const result=mapNewBuildLotToAvitoAutoloadRecord({
    profile:changed,lotId:"lot-1",category:"Квартиры",title:"Заголовок",description:"Описание",
    fields:["Title","Description","Price","Square","Rooms","Floor","Floors"].map(field),asOf,
  });
  assert.equal(result.valid,true);
  assert.equal(result.record?.values.Square,undefined);
  assert.ok(result.warnings.some(item=>item.code==="LOT_FACT_SUBJECT_MISMATCH"&&item.tag==="lot.total_area"));
  assert.ok(!result.factKeysUsed.includes("lot.total_area"));
});
