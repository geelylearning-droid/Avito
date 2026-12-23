import assert from "node:assert/strict";
import test from "node:test";
import { buildAvitoNewBuildBatchXmlFeed } from "../src/application/ingestion/avito-newbuild-batch-feed.js";
import type { PropertyPassportVersion, PassportFactObservation } from "../src/domain/property-passport.js";
import type { AvitoAutoloadField, AvitoAutoloadFieldContent } from "../src/integrations/avito/autoload-category-schema.js";

const asOf = "2026-12-23T12:00:00.000Z";

function fact(input: {
  id: string; key: string; scope: "LOT" | "BUILDING" | "COMPLEX"; subjectId: string;
  value: string | number; sourceId: string; evidenceId: string; checked?: boolean; checkedAt?: string;
}): PassportFactObservation {
  return {
    id: input.id, factKey: input.key, scope: input.scope, subjectId: input.subjectId,
    rawValue: input.value, normalizedValue: input.value, sourceId: input.sourceId,
    evidenceId: input.evidenceId, status: input.checked ? "OPERATOR_CONFIRMED" : "VERIFIED",
    extractionMethod: "MANUAL", confidence: 1, observedAt: asOf,
    reviewedBy: "operator-1", reviewedAt: asOf,
    ...(input.checked ? { checkedAt: input.checkedAt ?? asOf, checkedBy: "operator-1", checkEvidenceId: input.key === "lot.price" ? "price-check" : "availability-check" } : {}),
  };
}

function passport(status: "APPROVED" | "DRAFT" = "APPROVED"): PropertyPassportVersion {
  const facts = [
    fact({ id: "availability", key: "lot.availability", scope: "LOT", subjectId: "lot-1", value: "в продаже", sourceId: "inventory", evidenceId: "inventory-evidence", checked: true }),
    fact({ id: "price", key: "lot.price", scope: "LOT", subjectId: "lot-1", value: 12_500_000, sourceId: "inventory", evidenceId: "inventory-evidence", checked: true, checkedAt: asOf }),
    fact({ id: "area", key: "lot.total_area", scope: "LOT", subjectId: "lot-1", value: 65.5, sourceId: "inventory", evidenceId: "inventory-evidence" }),
    fact({ id: "rooms", key: "lot.rooms", scope: "LOT", subjectId: "lot-1", value: 2, sourceId: "inventory", evidenceId: "inventory-evidence" }),
    fact({ id: "floor", key: "lot.floor", scope: "LOT", subjectId: "lot-1", value: 10, sourceId: "inventory", evidenceId: "inventory-evidence" }),
    fact({ id: "floors", key: "lot.floors_total", scope: "LOT", subjectId: "lot-1", value: 20, sourceId: "inventory", evidenceId: "inventory-evidence" }),
  ];
  return {
    id: "version-1", passportId: "passport-1", version: 1, status,
    createdAt: asOf, createdBy: "operator-1",
    ...(status === "APPROVED" ? { approvedBy: "operator-1", approvedAt: asOf } : {}),
    snapshot: {
      schemaVersion: "1.1", passportId: "passport-1", createdAt: asOf,
      complex: { id: "complex-1", name: "ЖК Северный", city: "Воронеж" },
      buildings: [{ id: "building-1", complexId: "complex-1", name: "Корпус 1" }],
      lots: [{ id: "lot-1", buildingId: "building-1", unitReference: "101" }],
      sources: [
        { id: "inventory", kind: "AUTHORIZED_INVENTORY", authority: "AUTHORIZED_INVENTORY", evidenceClass: "A", title: "Inventory", url: "https://example.com/inventory.csv", accessStatus: "ALLOWED", registeredAt: asOf },
      ],
      artifacts: [],
      evidence: [
        { id: "inventory-evidence", sourceId: "inventory", locatorKind: "MANUAL_CONFIRMATION", locator: "row 101", excerpt: "Lot 101" },
        { id: "availability-check", sourceId: "inventory", locatorKind: "MANUAL_CONFIRMATION", locator: "availability checked", excerpt: "Available" },
        { id: "price-check", sourceId: "inventory", locatorKind: "MANUAL_CONFIRMATION", locator: "price checked", excerpt: "Current price" },
      ],
      facts, applicability: [], media: [],
    },
  };
}

function rule(input: Partial<AvitoAutoloadFieldContent> = {}): AvitoAutoloadFieldContent {
  return { values: [], dependencies: [], dependenciesText: [], warnings: [], raw: {}, ...input };
}
function field(tag: string, input: Partial<AvitoAutoloadFieldContent> = {}): AvitoAutoloadField {
  return { tag, feedFormats: ["xml"], content: [rule(input)], children: [], raw: {} };
}
const fields: AvitoAutoloadField[] = [
  field("Title", { fieldType: "input", dataType: "string", required: true }),
  field("Description", { fieldType: "input", dataType: "string", required: true }),
  field("City", { fieldType: "input", dataType: "string", required: true }),
  field("NewDevelopmentName", { fieldType: "input", dataType: "string", required: true }),
  field("Price", { fieldType: "input", dataType: "integer", required: true }),
  field("Square", { fieldType: "input", dataType: "float", required: true }),
  field("Rooms", { fieldType: "input", dataType: "integer", required: true }),
  field("Floor", { fieldType: "input", dataType: "integer", required: true }),
  field("Floors", { fieldType: "input", dataType: "integer", required: true }),
  field("OperationType", { fieldType: "select", dataType: "string", required: true, values: [{ value: "Продам" }] }),
];

test("builds a complete XML feed from the exact approved passport version and persisted primary draft", () => {
  const result = buildAvitoNewBuildBatchXmlFeed({
    passport: passport(),
    latestApprovedPassportVersion: 1,
    checkpoints: [{ lotId: "lot-1", status: "GENERATED", contentVersionIds: ["primary-1", "secondary-1"] }],
    contentVersions: [
      { id: "primary-1", complianceStatus: "PASSED" as const, newBuildAcceptance: { status: "READY" }, title: "2-комнатная квартира 65,5 м²", description: "Квартира в ЖК Северный. Подробная презентация — в чате." },
      { id: "secondary-1", complianceStatus: "PASSED" as const, newBuildAcceptance: { status: "READY" }, title: "Secondary", description: "Not exported" },
    ],
    category: "Квартиры",
    fields,
    configuredValues: { OperationType: "Продам" },
    asOf,
  });
  assert.equal(result.valid, true, JSON.stringify({ errors: result.errors, warnings: result.warnings }));
  assert.equal(result.complete, true, JSON.stringify({ errors: result.errors, warnings: result.warnings }));
  assert.equal(result.requestedCount, 1);
  assert.equal(result.generatedCount, 1);
  assert.equal(result.recordsValidated, 1);
  assert.match(result.xml ?? "", /<Title>2-комнатная квартира 65,5 м²<\/Title>/);
  assert.match(result.xml ?? "", /<Price>12500000<\/Price>/);
  assert.doesNotMatch(result.xml ?? "", /Secondary/);
});


test("blocks XML when primary draft compliance is not PASSED", () => {
  const result = buildAvitoNewBuildBatchXmlFeed({
    passport: passport(),
    latestApprovedPassportVersion: 1,
    checkpoints: [{ lotId: "lot-1", status: "GENERATED", contentVersionIds: ["primary-1"] }],
    contentVersions: [{
      id: "primary-1", title: "Квартира", description: "Описание",
      complianceStatus: "REVIEW" as const, newBuildAcceptance: { status: "READY" },
    }],
    category: "Квартиры",
    fields,
    configuredValues: { OperationType: "Продам" },
    asOf,
  });
  assert.equal(result.complete, false);
  assert.equal(result.xml, undefined);
  assert.ok(result.errors.some(issue => issue.code === "CONTENT_COMPLIANCE_NOT_PASSED" && issue.lotId === "lot-1"));
});

test("blocks XML unless the persisted new-build copy acceptance is READY", () => {
  for (const acceptance of [undefined, { status: "NOT_READY" }, { status: "NEEDS_DATA" }]) {
    const result = buildAvitoNewBuildBatchXmlFeed({
      passport: passport(),
    latestApprovedPassportVersion: 1,
      checkpoints: [{ lotId: "lot-1", status: "GENERATED", contentVersionIds: ["primary-1"] }],
      contentVersions: [{
        id: "primary-1", title: "Квартира", description: "Описание",
        complianceStatus: "PASSED" as const,
        ...(acceptance ? { newBuildAcceptance: acceptance } : {}),
      }],
      category: "Квартиры",
      fields,
      configuredValues: { OperationType: "Продам" },
      asOf,
    });
    assert.equal(result.complete, false);
    assert.equal(result.xml, undefined);
    assert.ok(result.errors.some(issue => issue.code === "NEWBUILD_COPY_NOT_READY" && issue.lotId === "lot-1"));
  }
});

test("does not silently omit blocked, failed or pending lots from a batch feed", () => {
  const result = buildAvitoNewBuildBatchXmlFeed({
    passport: passport(),
    latestApprovedPassportVersion: 1,
    checkpoints: [
      { lotId: "lot-1", status: "GENERATED", contentVersionIds: ["primary-1"] },
      { lotId: "lot-2", status: "FAILED", contentVersionIds: [] },
    ],
    contentVersions: [{ id: "primary-1", complianceStatus: "PASSED" as const, newBuildAcceptance: { status: "READY" }, title: "Квартира", description: "Описание" }],
    category: "Квартиры",
    fields,
    configuredValues: { OperationType: "Продам" },
    asOf,
  });
  assert.equal(result.complete, false);
  assert.equal(result.xml, undefined);
  assert.ok(result.errors.some(issue => issue.code === "BATCH_LOT_NOT_GENERATED" && issue.lotId === "lot-2"));
});

test("requires the exact passport version used for feed generation to be approved", () => {
  const result = buildAvitoNewBuildBatchXmlFeed({
    passport: passport("DRAFT"),
    latestApprovedPassportVersion: 1,
    checkpoints: [{ lotId: "lot-1", status: "GENERATED", contentVersionIds: ["primary-1"] }],
    contentVersions: [{ id: "primary-1", complianceStatus: "PASSED" as const, newBuildAcceptance: { status: "READY" }, title: "Квартира", description: "Описание" }],
    category: "Квартиры",
    fields,
    configuredValues: { OperationType: "Продам" },
    asOf,
  });
  assert.equal(result.valid, false);
  assert.equal(result.xml, undefined);
  assert.ok(result.errors.some(issue => issue.code === "PASSPORT_NOT_APPROVED"));
});

test("requires a persisted primary draft for every generated lot", () => {
  const result = buildAvitoNewBuildBatchXmlFeed({
    passport: passport(),
    latestApprovedPassportVersion: 1,
    checkpoints: [{ lotId: "lot-1", status: "GENERATED", contentVersionIds: [] }],
    contentVersions: [],
    category: "Квартиры",
    fields,
    configuredValues: { OperationType: "Продам" },
    asOf,
  });
  assert.equal(result.complete, false);
  assert.equal(result.xml, undefined);
  assert.ok(result.errors.some(issue => issue.code === "BATCH_PRIMARY_DRAFT_MISSING"));
});


function twoLotPassport(): PropertyPassportVersion {
  const base = passport();
  const secondLotFacts = [
    fact({ id: "availability-2", key: "lot.availability", scope: "LOT", subjectId: "lot-2", value: "в продаже", sourceId: "inventory", evidenceId: "inventory-evidence", checked: true }),
    fact({ id: "price-2", key: "lot.price", scope: "LOT", subjectId: "lot-2", value: 8_900_000, sourceId: "inventory", evidenceId: "inventory-evidence", checked: true }),
    fact({ id: "area-2", key: "lot.total_area", scope: "LOT", subjectId: "lot-2", value: 42.25, sourceId: "inventory", evidenceId: "inventory-evidence" }),
    fact({ id: "rooms-2", key: "lot.rooms", scope: "LOT", subjectId: "lot-2", value: 1, sourceId: "inventory", evidenceId: "inventory-evidence" }),
    fact({ id: "floor-2", key: "lot.floor", scope: "LOT", subjectId: "lot-2", value: 4, sourceId: "inventory", evidenceId: "inventory-evidence" }),
    fact({ id: "floors-2", key: "lot.floors_total", scope: "LOT", subjectId: "lot-2", value: 16, sourceId: "inventory", evidenceId: "inventory-evidence" }),
  ];
  return {
    ...base,
    snapshot: {
      ...base.snapshot,
      lots: [...base.snapshot.lots, { id: "lot-2", buildingId: "building-1", unitReference: "204" }],
      facts: [...base.snapshot.facts, ...secondLotFacts],
    },
  };
}

test("builds two distinct apartment records without cross-lot fact or copy contamination", () => {
  const result = buildAvitoNewBuildBatchXmlFeed({
    passport: twoLotPassport(),
    latestApprovedPassportVersion: 1,
    checkpoints: [
      { lotId: "lot-1", status: "GENERATED", contentVersionIds: ["primary-1"] },
      { lotId: "lot-2", status: "GENERATED", contentVersionIds: ["primary-2"] },
    ],
    contentVersions: [
      { id: "primary-1", complianceStatus: "PASSED" as const, newBuildAcceptance: { status: "READY" }, title: "Двухкомнатная квартира 65,5 м²", description: "Лот 101. Цена 12,5 млн ₽." },
      { id: "primary-2", complianceStatus: "PASSED" as const, newBuildAcceptance: { status: "READY" }, title: "Однокомнатная квартира 42,25 м²", description: "Лот 204. Цена 8,9 млн ₽." },
    ],
    category: "Квартиры",
    fields,
    configuredValues: { OperationType: "Продам" },
    asOf,
  });

  assert.equal(result.valid, true, JSON.stringify({ errors: result.errors, warnings: result.warnings }));
  assert.equal(result.complete, true, JSON.stringify({ errors: result.errors, warnings: result.warnings }));
  assert.equal(result.requestedCount, 2);
  assert.equal(result.generatedCount, 2);
  assert.equal(result.recordsValidated, 2);

  const ads = (result.xml ?? "").split(/(?=  <Ad>)/).filter(part => part.startsWith("  <Ad>"));
  assert.equal(ads.length, 2);
  const firstAd = ads[0] ?? "";
  const secondAd = ads[1] ?? "";
  assert.match(firstAd, /<Id>lot-1<\/Id>/);
  assert.match(firstAd, /<Title>Двухкомнатная квартира 65,5 м²<\/Title>/);
  assert.match(firstAd, /<Price>12500000<\/Price>/);
  assert.match(firstAd, /<Square>65\.5<\/Square>/);
  assert.match(firstAd, /<Rooms>2<\/Rooms>/);
  assert.doesNotMatch(firstAd, /8-комнат|8900000|42\.25|<Rooms>1<\/Rooms>/);

  assert.match(secondAd, /<Id>lot-2<\/Id>/);
  assert.match(secondAd, /<Title>Однокомнатная квартира 42,25 м²<\/Title>/);
  assert.match(secondAd, /<Price>8900000<\/Price>/);
  assert.match(secondAd, /<Square>42\.25<\/Square>/);
  assert.match(secondAd, /<Rooms>1<\/Rooms>/);
  assert.doesNotMatch(secondAd, /12500000|65\.5|<Rooms>2<\/Rooms>/);
});

test("isolates an unsupported applicable complex fact to its lot and withholds the whole feed",()=>{
  const base=twoLotPassport();
  const unsupported:PassportFactObservation={
    id:"complex-boolean-feature",factKey:"complex.has_parking",scope:"COMPLEX",subjectId:"complex-1",
    rawValue:true,normalizedValue:true,sourceId:"developer",evidenceId:"developer-evidence",
    status:"VERIFIED",extractionMethod:"MANUAL",confidence:1,observedAt:asOf,reviewedBy:"operator-1",reviewedAt:asOf,
  };
  const passportWithUnsupportedFact:PropertyPassportVersion={
    ...base,
    snapshot:{
      ...base.snapshot,
      sources:[...base.snapshot.sources,{
        id:"developer",kind:"DEVELOPER_WEBSITE",authority:"OFFICIAL_DEVELOPER",evidenceClass:"A",
        title:"Official developer source",url:"https://developer.example.test",accessStatus:"ALLOWED",registeredAt:asOf,
      }],
      evidence:[...base.snapshot.evidence,{
        id:"developer-evidence",sourceId:"developer",locatorKind:"TEXT_EXCERPT",locator:"parking feature",excerpt:"Developer-confirmed parking feature",
      }],
      facts:[...base.snapshot.facts,unsupported],
      applicability:[
        ...(base.snapshot.applicability??[]),
        {id:"complex-boolean-lot-2",factId:unsupported.id,targetScope:"LOT",targetSubjectIds:["lot-2"],evidenceId:"inventory-evidence",rationale:"This complex fact is explicitly linked to lot 2",reviewedBy:"operator-1",reviewedAt:asOf},
      ],
    },
  };
  const result=buildAvitoNewBuildBatchXmlFeed({
    passport:passportWithUnsupportedFact,
    latestApprovedPassportVersion:1,
    checkpoints:[
      {lotId:"lot-1",status:"GENERATED",contentVersionIds:["primary-1"]},
      {lotId:"lot-2",status:"GENERATED",contentVersionIds:["primary-2"]},
    ],
    contentVersions:[
      {id:"primary-1",complianceStatus:"PASSED",newBuildAcceptance:{status:"READY"},title:"Квартира 101",description:"Презентация — в чате."},
      {id:"primary-2",complianceStatus:"PASSED",newBuildAcceptance:{status:"READY"},title:"Квартира 204",description:"Презентация — в чате."},
    ],
    category:"Квартиры",fields,configuredValues:{OperationType:"Продам"},asOf,
  });
  assert.equal(result.valid,true,JSON.stringify(result.errors));
  assert.equal(result.complete,false);
  assert.equal(result.recordsValidated,2,"both lot records are evaluated; one warning must not corrupt the other lot");
  assert.equal(result.xml,undefined,"a feed with an unresolved fact warning must not be emitted");
  assert.ok(result.warnings.some(issue=>issue.code==="PASSPORT_FACT_VALUE_UNSUPPORTED"&&issue.lotId==="lot-2"));
  assert.equal(result.warnings.some(issue=>issue.code==="PASSPORT_FACT_VALUE_UNSUPPORTED"&&issue.lotId==="lot-1"),false);
  assert.deepEqual(result.errors,[]);
});

test("repeated batch preview is deterministic and duplicate lot checkpoints are rejected", () => {
  const input = {
    passport: passport(),
    latestApprovedPassportVersion: 1,
    checkpoints: [{ lotId: "lot-1", status: "GENERATED" as const, contentVersionIds: ["primary-1"] }],
    contentVersions: [{ id: "primary-1", complianceStatus: "PASSED" as const, newBuildAcceptance: { status: "READY" }, title: "Квартира 65,5 м²", description: "Подробная презентация — в чате." }],
    category: "Квартиры",
    fields,
    configuredValues: { OperationType: "Продам" },
    asOf,
  };
  const first = buildAvitoNewBuildBatchXmlFeed(input);
  const second = buildAvitoNewBuildBatchXmlFeed(input);
  assert.equal(first.complete, true, JSON.stringify({ errors: first.errors, warnings: first.warnings }));
  assert.equal(second.xml, first.xml);

  const duplicated = buildAvitoNewBuildBatchXmlFeed({
    ...input,
    checkpoints: [...input.checkpoints, ...input.checkpoints],
  });
  assert.equal(duplicated.complete, false);
  assert.equal(duplicated.xml, undefined);
  assert.ok(duplicated.errors.some(issue => issue.code === "FEED_ID_DUPLICATE"));
});


test("blocks a batch pinned to an older approved passport after a newer version is approved", () => {
  const result = buildAvitoNewBuildBatchXmlFeed({
    passport: passport(),
    latestApprovedPassportVersion: 2,
    checkpoints: [{ lotId: "lot-1", status: "GENERATED", contentVersionIds: ["primary-1"] }],
    contentVersions: [{ id: "primary-1", complianceStatus: "PASSED", newBuildAcceptance: { status: "READY" }, title: "Квартира", description: "Подробная презентация — в чате." }],
    category: "Квартиры",
    fields,
    configuredValues: { OperationType: "Продам" },
    asOf,
  });
  assert.equal(result.complete, false);
  assert.equal(result.xml, undefined);
  assert.ok(result.errors.some(issue => issue.code === "PASSPORT_VERSION_SUPERSEDED"));
});

test("allows the prior approved passport while a newer draft remains unapproved", () => {
  const result = buildAvitoNewBuildBatchXmlFeed({
    passport: passport(),
    latestApprovedPassportVersion: 1,
    checkpoints: [{ lotId: "lot-1", status: "GENERATED", contentVersionIds: ["primary-1"] }],
    contentVersions: [{ id: "primary-1", complianceStatus: "PASSED", newBuildAcceptance: { status: "READY" }, title: "Квартира", description: "Подробная презентация — в чате." }],
    category: "Квартиры",
    fields,
    configuredValues: { OperationType: "Продам" },
    asOf,
  });
  assert.equal(result.complete, true, JSON.stringify({ errors: result.errors, warnings: result.warnings }));
});

test("batch XML feed rejects a stale lot price even when the edited copy review is PASSED and READY", () => {
  const approvedPassport=passport();
  const stalePassport:PropertyPassportVersion={
    ...approvedPassport,
    snapshot:{
      ...approvedPassport.snapshot,
      facts:approvedPassport.snapshot.facts.map((item)=>item.id==="price"
        ?{...item,observedAt:"2026-12-20T12:00:00.000Z",checkedAt:"2026-12-20T12:00:00.000Z"}
        :item),
    },
  };
  const result=buildAvitoNewBuildBatchXmlFeed({
    passport:stalePassport,
    latestApprovedPassportVersion:1,
    checkpoints:[{lotId:"lot-1",status:"GENERATED",contentVersionIds:["primary-1"]}],
    contentVersions:[{id:"primary-1",complianceStatus:"PASSED",newBuildAcceptance:{status:"READY"},title:"Квартира",description:"Подробная презентация — в чате."}],
    category:"Квартиры",fields,configuredValues:{OperationType:"Продам"},asOf,
  });
  assert.equal(result.valid,false,JSON.stringify({valid:result.valid,complete:result.complete,errors:result.errors,warnings:result.warnings}));
  assert.equal(result.complete,false);
  assert.equal(result.xml,undefined);
  assert.ok(result.errors.some(issue=>issue.code==="lot_price_unconfirmed"),JSON.stringify(result.errors));
});

test("exports the edited batch version only after its own fresh review is READY", () => {
  const checkpoint = [{ lotId: "lot-1", status: "GENERATED" as const, contentVersionIds: ["edited-version"] }];
  const editedDraft = {
    id: "edited-version",
    title: "Обновлённый заголовок",
    description: "Обновлённый текст. Подробная презентация — по запросу.",
  };
  const blocked = buildAvitoNewBuildBatchXmlFeed({
    passport: passport(),
    latestApprovedPassportVersion: 1,
    checkpoints: checkpoint,
    contentVersions: [{
      ...editedDraft,
      complianceStatus: "REVIEW" as const,
    }],
    category: "Квартиры",
    fields,
    configuredValues: { OperationType: "Продам" },
    asOf,
  });
  assert.equal(blocked.complete, false);
  assert.equal(blocked.xml, undefined);
  assert.ok(blocked.errors.some(issue => issue.code === "CONTENT_COMPLIANCE_NOT_PASSED"));

  const reviewed = buildAvitoNewBuildBatchXmlFeed({
    passport: passport(),
    latestApprovedPassportVersion: 1,
    checkpoints: checkpoint,
    contentVersions: [{
      ...editedDraft,
      complianceStatus: "PASSED" as const,
      newBuildAcceptance: { status: "READY" },
    }],
    category: "Квартиры",
    fields,
    configuredValues: { OperationType: "Продам" },
    asOf,
  });
  assert.equal(reviewed.complete, true, JSON.stringify({ errors: reviewed.errors, warnings: reviewed.warnings }));
  assert.ok((reviewed.xml ?? "").includes("<Title>Обновлённый заголовок</Title>"));
  assert.match(reviewed.xml ?? "", /Обновлённый текст/);
  assert.doesNotMatch(reviewed.xml ?? "", /Исходный заголовок/);
});


function fiveHundredLotPassport(): PropertyPassportVersion {
  const base = passport();
  const lots = Array.from({ length: 500 }, (_, index) => {
    const number = index + 1;
    return { id: `lot-${number}`, buildingId: "building-1", unitReference: String(100 + number) };
  });
  const facts = lots.flatMap((lot, index) => {
    const number = index + 1;
    return [
      fact({ id: `availability-${number}`, key: "lot.availability", scope: "LOT", subjectId: lot.id, value: "в продаже", sourceId: "inventory", evidenceId: "inventory-evidence", checked: true }),
      fact({ id: `price-${number}`, key: "lot.price", scope: "LOT", subjectId: lot.id, value: 10_000_000 + number * 10_000, sourceId: "inventory", evidenceId: "inventory-evidence", checked: true }),
      fact({ id: `area-${number}`, key: "lot.total_area", scope: "LOT", subjectId: lot.id, value: 40 + number / 100, sourceId: "inventory", evidenceId: "inventory-evidence" }),
      fact({ id: `rooms-${number}`, key: "lot.rooms", scope: "LOT", subjectId: lot.id, value: number % 3 + 1, sourceId: "inventory", evidenceId: "inventory-evidence" }),
      fact({ id: `floor-${number}`, key: "lot.floor", scope: "LOT", subjectId: lot.id, value: number % 20 + 1, sourceId: "inventory", evidenceId: "inventory-evidence" }),
      fact({ id: `floors-${number}`, key: "lot.floors_total", scope: "LOT", subjectId: lot.id, value: 20, sourceId: "inventory", evidenceId: "inventory-evidence" }),
    ];
  });
  return {
    ...base,
    snapshot: { ...base.snapshot, lots, facts },
  };
}

test("builds a complete 500-lot XML preview with unique lot-scoped records", () => {
  const checkpoints = Array.from({ length: 500 }, (_, index) => {
    const number = index + 1;
    return { lotId: `lot-${number}`, status: "GENERATED" as const, contentVersionIds: [`primary-${number}`] };
  });
  const contentVersions = Array.from({ length: 500 }, (_, index) => {
    const number = index + 1;
    return {
      id: `primary-${number}`,
      complianceStatus: "PASSED" as const,
      newBuildAcceptance: { status: "READY" },
      title: `Квартира ${number} — ${40 + number / 100} м²`,
      description: `Объявление для квартиры ${number}. Подробная презентация — в чате.`,
    };
  });

  const result = buildAvitoNewBuildBatchXmlFeed({
    passport: fiveHundredLotPassport(),
    latestApprovedPassportVersion: 1,
    checkpoints,
    contentVersions,
    category: "Квартиры",
    fields,
    configuredValues: { OperationType: "Продам" },
    asOf,
  });

  assert.equal(result.valid, true, JSON.stringify(result.errors.slice(0, 10)));
  assert.equal(result.complete, true, JSON.stringify(result.errors.slice(0, 10)));
  assert.equal(result.requestedCount, 500);
  assert.equal(result.generatedCount, 500);
  assert.equal(result.recordsValidated, 500);
  const ads = (result.xml ?? "").match(/<Ad>/g) ?? [];
  assert.equal(ads.length, 500);
  for (const number of [1, 2, 250, 499, 500]) {
    assert.match(result.xml ?? "", new RegExp(`<Id>lot-${number}<\\/Id>`));
    assert.match(result.xml ?? "", new RegExp(`<Title>Квартира ${number} — ${40 + number / 100} м²<\\/Title>`));
  }
  assert.doesNotMatch(result.xml ?? "", /<Id>lot-0<\/Id>/);
});
