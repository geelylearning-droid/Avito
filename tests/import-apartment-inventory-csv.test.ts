import assert from "node:assert/strict";
import test from "node:test";
import { importApartmentInventoryCsv, importApartmentInventoryXlsx } from "../src/application/property/import-apartment-inventory-csv.js";
import { makeXlsxFixture } from "./helpers/xlsx-fixture.js";
import type { PropertyPassportDraft } from "../src/domain/property-passport.js";

function passport(): PropertyPassportDraft {
  return {
    schemaVersion: "1.1",
    passportId: "passport-1",
    createdAt: "2026-12-22T10:00:00.000Z",
    complex: { id: "complex-1", name: "Тестовый ЖК", city: "Воронеж" },
    buildings: [],
    lots: [],
    sources: [],
    artifacts: [],
    evidence: [],
    facts: [],
    applicability: [],
    media: [],
  };
}

function run(csv: string, current = passport()) {
  let sequence = (current.sources.length + current.artifacts.length + current.evidence.length + current.facts.length + current.buildings.length + current.lots.length) * 1000;
  const bytes = new TextEncoder().encode(csv);
  return importApartmentInventoryCsv({
    passport: current,
    versionNumber: 1,
    fileName: "inventory.csv",
    uploadedBy: "operator",
    bytes,
    capturedAt: "2026-12-22T10:00:00.000Z",
    createId: (kind) => `${kind}-${++sequence}`,
  });
}

test("imports semicolon-delimited Russian inventory and retains per-cell evidence", () => {
  const result = run("Корпус;Квартира;Комнаты;Площадь;Этаж;Цена\nКорпус 1;101;2;54,5;3;12500000\nКорпус 1;102;1;38,2;4;8900000");
  assert.equal(result.importedRows, 2);
  assert.equal(result.createdBuildings, 1);
  assert.equal(result.createdLots, 2);
  assert.deepEqual(result.changedLotIds, result.passport.lots.map((lot) => lot.id));
  assert.deepEqual(result.unchangedLotIds, []);
  assert.equal(result.errors.length, 0);
  assert.equal(result.passport.facts.length, 8);
  assert.ok(result.passport.facts.every((fact) => fact.status === "OPERATOR_CONFIRMED"));
  assert.ok(result.passport.facts.every((fact) => fact.reviewedBy === "operator" && fact.reviewedAt === "2026-12-22T10:00:00.000Z"));
  const importedPrice = result.passport.facts.find((fact) => fact.factKey === "lot.price");
  assert.equal(importedPrice?.checkedBy, "operator");
  assert.equal(importedPrice?.checkedAt, "2026-12-22T10:00:00.000Z");
  assert.equal(importedPrice?.checkEvidenceId, importedPrice?.evidenceId);
  assert.ok(result.passport.facts.every((fact) => result.passport.evidence.some((evidence) => evidence.id === fact.evidenceId && evidence.artifactId === result.artifactId)));
  assert.equal(result.passport.lots[0]?.unitReference, "101");
});

test("supports quoted delimiters, escaped quotes, BOM and UTF-8", () => {
  const result = run('\uFEFFbuilding,unit,property_type,area\n"Корпус, А",1,"Квартира ""евро""",42.5');
  assert.equal(result.importedRows, 1);
  assert.equal(result.passport.buildings[0]?.name, "Корпус, А");
  assert.equal(result.passport.facts[0]?.normalizedValue, "Квартира \"евро\"");
});

test("row-level validation skips malformed rows without creating partial lots", () => {
  const result = run("building,unit,rooms,area\nBlock A,1,2,48\nBlock A,2,one,52\nBlock A,3,1,39");
  assert.equal(result.importedRows, 2);
  assert.equal(result.createdLots, 2);
  assert.equal(result.skippedRows, 1);
  assert.deepEqual(result.errors.map((error) => error.row), [3]);
  assert.deepEqual(result.passport.lots.map((lot) => lot.unitReference), ["1", "3"]);
});

test("requires explicit building and unit columns and rejects malformed CSV quoting", () => {
  assert.throws(() => run("unit,price\n1,100"), /Обязательные колонки/);
  assert.throws(() => run('building,unit\nA,1\nB,"2'), /незакрытую кавычку/);
});

test("re-import resolves existing lots by stable external key and updates owner-confirmed facts", () => {
  const first = run("building,unit,external_id,area\nA,101,developer-1,45");
  const second = run("building,unit,external_id,area\nA,101,developer-1,47", first.passport);
  assert.equal(second.createdLots, 0);
  assert.equal(second.updatedLots, 1);
  assert.equal(second.passport.lots.length, 1);
  assert.equal(second.passport.lots[0]?.externalPropertyKey, "developer-1");
  const areaFacts = second.passport.facts.filter((fact) => fact.factKey === "lot.total_area");
  assert.equal(areaFacts.filter((fact) => fact.status === "OPERATOR_CONFIRMED").length, 1);
  assert.equal(areaFacts.filter((fact) => fact.status === "STALE").length, 1);
  assert.equal(areaFacts.find((fact) => fact.status === "OPERATOR_CONFIRMED")?.normalizedValue, 47);
  assert.equal(areaFacts.find((fact) => fact.status === "STALE")?.normalizedValue, 45);
});

test("re-import identifies only apartments with semantic fact changes", () => {
  const first = run("building,unit,external_id,area,price\nA,101,developer-1,45,10000000\nA,102,developer-2,50,11000000");
  const firstId = first.passport.lots.find((lot) => lot.unitReference === "101")!.id;
  const secondId = first.passport.lots.find((lot) => lot.unitReference === "102")!.id;
  const second = run("building,unit,external_id,area,price,comment\nA,101,developer-1,45,10000000,same\nA,102,developer-2,52,11000000,changed", first.passport);

  assert.deepEqual(second.changedLotIds, [secondId]);
  assert.deepEqual(second.unchangedLotIds, [firstId]);
  assert.equal(second.updatedLots, 1);
  assert.equal(second.unchangedLots, 1);
  const firstLotArea = second.passport.facts.filter((fact) => fact.subjectId === firstId && fact.factKey === "lot.total_area");
  const secondLotArea = second.passport.facts.filter((fact) => fact.subjectId === secondId && fact.factKey === "lot.total_area");
  assert.equal(firstLotArea.length, 1);
  assert.equal(firstLotArea[0]?.status, "OPERATOR_CONFIRMED");
  assert.equal(secondLotArea.filter((fact) => fact.status === "STALE").length, 1);
  assert.equal(secondLotArea.find((fact) => fact.status === "OPERATOR_CONFIRMED")?.normalizedValue, 52);
});

test("price and availability changes target only affected lots and refresh check provenance", () => {
  const first=run("building,unit,external_id,price,availability\nA,101,developer-1,10000000,в продаже\nA,102,developer-2,11000000,в продаже\nA,103,developer-3,12000000,в продаже");
  const firstLot=first.passport.lots.find((lot)=>lot.unitReference==="101")!;
  const secondLot=first.passport.lots.find((lot)=>lot.unitReference==="102")!;
  const unchangedLot=first.passport.lots.find((lot)=>lot.unitReference==="103")!;
  const second=run("building,unit,external_id,price,availability\nA,101,developer-1,10500000,в продаже\nA,102,developer-2,11000000,забронирована\nA,103,developer-3,12000000,в продаже",first.passport);

  assert.deepEqual(second.changedLotIds,[firstLot.id,secondLot.id]);
  assert.deepEqual(second.unchangedLotIds,[unchangedLot.id]);
  assert.equal(second.updatedLots,2);
  const currentPrice=second.passport.facts.find((fact)=>fact.subjectId===firstLot.id&&fact.factKey==="lot.price"&&fact.status==="OPERATOR_CONFIRMED");
  const oldPrice=second.passport.facts.find((fact)=>fact.subjectId===firstLot.id&&fact.factKey==="lot.price"&&fact.status==="STALE");
  const currentAvailability=second.passport.facts.find((fact)=>fact.subjectId===secondLot.id&&fact.factKey==="lot.availability"&&fact.status==="OPERATOR_CONFIRMED");
  const oldAvailability=second.passport.facts.find((fact)=>fact.subjectId===secondLot.id&&fact.factKey==="lot.availability"&&fact.status==="STALE");
  assert.equal(currentPrice?.normalizedValue,10500000);
  assert.equal(currentPrice?.checkedAt,"2026-12-22T10:00:00.000Z");
  assert.equal(currentPrice?.checkEvidenceId,currentPrice?.evidenceId);
  assert.equal(oldPrice?.normalizedValue,10000000);
  assert.equal(currentAvailability?.normalizedValue,"забронирована");
  assert.equal(currentAvailability?.checkedAt,"2026-12-22T10:00:00.000Z");
  assert.equal(currentAvailability?.checkEvidenceId,currentAvailability?.evidenceId);
  assert.equal(oldAvailability?.normalizedValue,"в продаже");
});

test("identical file hash is idempotent and does not append another artifact", () => {
  const first = run("building,unit\nA,1");
  const second = run("building,unit\nA,1", first.passport);
  assert.equal(second.duplicateFile, true);
  assert.equal(second.passport.artifacts.length, 1);
  assert.equal(second.importedRows, 0);
  assert.deepEqual(second.changedLotIds, []);
  assert.deepEqual(second.unchangedLotIds, []);
});

test("owner-uploaded inventory facts are operator-confirmed without asserting agency ownership", () => {
  const result = run("building,unit,price\nA,1,10000000");
  assert.equal(result.passport.sources[0]?.authority, "OPERATOR_CONFIRMATION");
  assert.equal(result.passport.sources[0]?.evidenceClass, "C");
  assert.equal(result.passport.facts[0]?.status, "OPERATOR_CONFIRMED");
  assert.equal(result.passport.facts[0]?.reviewedBy, "operator");
  assert.equal(result.passport.facts[0]?.checkedBy, "operator");
  assert.equal(result.passport.facts[0]?.checkEvidenceId, result.passport.facts[0]?.evidenceId);
  assert.equal(result.passport.sources[0]?.title.includes("inventory.csv"), true);
});

test("accepts 500 apartment rows and rejects the 501st", () => {
  const header = "building,unit";
  const rows = Array.from({ length: 500 }, (_, index) => `Block A,${index + 1}`);
  const result = run([header, ...rows].join("\n"));
  assert.equal(result.importedRows, 500);
  assert.throws(() => run([header, ...rows, "Block A,501"].join("\n")), /более 500 квартир/);
});

test("imports XLSX cached formula values as owner-confirmed with workbook cell provenance", async () => {
  const bytes = makeXlsxFixture();
  let sequence = 0;
  const result = await importApartmentInventoryXlsx({
    passport: passport(),
    versionNumber: 1,
    fileName: "inventory.xlsx",
    uploadedBy: "operator",
    bytes,
    capturedAt: "2026-12-22T10:00:00.000Z",
    createId: (kind) => `${kind}-xlsx-${++sequence}`,
  });
  assert.equal(result.importedRows, 2);
  assert.equal(result.createdLots, 2);
  const price = result.passport.facts.find((fact) => fact.factKey === "lot.price" && fact.subjectId === result.passport.lots[0]?.id);
  assert.equal(price?.normalizedValue, 10_500_000);
  assert.equal(price?.rawValue, "=SUM(10000000,500000)");
  const evidence = result.passport.evidence.find((item) => item.id === price?.evidenceId);
  assert.match(evidence?.locator ?? "", /XLSX sheet «Квартиры» row 2 cell D2/);
  assert.ok(result.warnings.some((warning) => warning.includes("первый лист")));
  assert.ok(result.warnings.some((warning) => warning.includes("не содержит сохранённого результата")));
  assert.equal(result.passport.artifacts[0]?.mediaType, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
});

test("imports XLSX inventory through the same passport model and retains formula provenance", async () => {
  let sequence = 0;
  const bytes = makeXlsxFixture();
  const result = await importApartmentInventoryXlsx({
    passport: passport(),
    versionNumber: 1,
    fileName: "inventory.xlsx",
    uploadedBy: "operator",
    bytes,
    capturedAt: "2026-12-22T10:00:00.000Z",
    createId: (kind) => `${kind}-xlsx-${++sequence}`,
  });
  assert.equal(result.importedRows, 2);
  assert.equal(result.createdBuildings, 1);
  assert.equal(result.createdLots, 2);
  assert.equal(result.passport.lots[0]?.unitReference, "101");
  const price = result.passport.facts.find((fact) => fact.factKey === "lot.price");
  assert.equal(price?.normalizedValue, 10_500_000);
  assert.equal(price?.rawValue, "=SUM(10000000,500000)");
  const evidence = result.passport.evidence.find((item) => item.id === price?.evidenceId);
  assert.match(evidence?.locator ?? "", /XLSX sheet «Квартиры» row 2 cell D2/);
  assert.ok(result.warnings.some((warning) => warning.includes("первый лист")));
  assert.ok(result.warnings.some((warning) => warning.includes("не содержит сохранённого результата")));
});


test("invalid rows do not reserve lot or external identities against later valid rows", () => {
  const duplicateLocation = run("building,unit,rooms\nA,1,invalid\nA,1,2");
  assert.equal(duplicateLocation.importedRows, 1);
  assert.equal(duplicateLocation.skippedRows, 1);
  assert.deepEqual(duplicateLocation.passport.lots.map((lot) => lot.unitReference), ["1"]);
  assert.equal(duplicateLocation.passport.facts.find((fact) => fact.factKey === "lot.rooms")?.normalizedValue, 2);

  const existing = run("building,unit,external_id\nB,2,developer-1");
  const duplicateExternal = run("building,unit,external_id,rooms\nA,1,developer-1,2\nB,2,developer-1,2", existing.passport);
  assert.equal(duplicateExternal.importedRows, 1);
  assert.equal(duplicateExternal.skippedRows, 1);
  assert.deepEqual(duplicateExternal.passport.lots.map((lot) => lot.unitReference), ["2"]);
  assert.equal(duplicateExternal.passport.lots[0]?.externalPropertyKey, "developer-1");
  assert.equal(duplicateExternal.updatedLots, 1);
});
