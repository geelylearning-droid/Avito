import assert from "node:assert/strict";
import test from "node:test";
import { buildNewBuildBatchCsvExport, buildNewBuildBatchCsvExportFromPersisted } from "../src/application/content/newbuild-batch-csv-export.js";

const ready = {
  id: "version-1",
  title: "Квартира 48 м²",
  description: "Отдельная спальня.\nПодробная презентация ЖК — в чате.",
  angle: "FACT_FIRST",
  complianceStatus: "READY",
  displayedCharacteristics: ["48 м²", "2 комнаты"],
  newBuildAcceptance: { status: "READY" },
};

test("batch CSV exports every generated primary draft regardless of editorial status", () => {
  const result = buildNewBuildBatchCsvExport({
    complexName: "ЖК Северный парк",
    passportVersion: 7,
    lots: [
      { lotId: "lot-1", status: "GENERATED", buildingName: "Корпус 1", unitReference: "101", primaryVariant: ready },
      { lotId: "lot-2", status: "GENERATED", primaryVariant: { ...ready, id: "version-2", complianceStatus: "REVIEW", newBuildAcceptance: { status: "BLOCKED" } } },
      { lotId: "lot-3", status: "BLOCKED", primaryVariant: ready },
      { lotId: "lot-4", status: "GENERATED", primaryVariant: { ...ready, id: "version-4", description: " " } },
      { lotId: "lot-5", status: "GENERATED", primaryVariant: { ...ready, id: "version-5", newBuildAcceptance: { status: "NOT_READY" } } },
    ],
  });

  assert.equal(result.exportedCount, 3);
  assert.equal(result.excludedCount, 2);
  assert.ok(result.csv.startsWith("\uFEFF"));
  assert.ok(result.csv.includes('"ЖК Северный парк";"7";"Корпус 1";"101";"lot-1"'));
  assert.ok(result.csv.includes('"Отдельная спальня.\nПодробная презентация ЖК — в чате."'));
  assert.ok(result.csv.includes('"DRAFT";"BLOCKED"'));
  assert.ok(result.csv.includes('"DRAFT";"NOT_READY"'));
  assert.ok(!result.csv.includes("version-3"));
  assert.ok(!result.csv.includes("version-4"));
});

test("batch CSV quotes cells and neutralizes spreadsheet formulas", () => {
  const result = buildNewBuildBatchCsvExport({
    complexName: "ЖК; =1+1",
    passportVersion: 1,
    lots: [{
      lotId: "lot-1",
      status: "GENERATED",
      primaryVariant: { ...ready, title: '=HYPERLINK("https://example.com")' },
    }],
  });

  assert.equal(result.exportedCount, 1);
  assert.ok(result.csv.includes('"ЖК; =1+1"'));
  assert.ok(result.csv.includes('"\'=HYPERLINK(""https://example.com"")"'));
});

test("batch CSV with no generated primary drafts returns a header-only file and exact exclusion count", () => {
  const result = buildNewBuildBatchCsvExport({
    complexName: "ЖК",
    passportVersion: 2,
    lots: [{ lotId: "lot-1", status: "PENDING" }],
  });

  assert.equal(result.exportedCount, 0);
  assert.equal(result.excludedCount, 1);
  assert.equal(result.csv.split("\r\n").length, 2);
});


test("persisted batch checkpoints map mixed editorial states into the downloadable CSV", () => {
  const result = buildNewBuildBatchCsvExportFromPersisted({
    passport: {
      complex: { name: "ЖК Речной квартал" },
      buildings: [{ id: "building-1", name: "Корпус 1" }],
      lots: [
        { id: "lot-1", buildingId: "building-1", unitReference: "42" },
        { id: "lot-2", buildingId: "building-1", unitReference: "43" },
        { id: "lot-3", buildingId: "building-1", unitReference: "44" },
        { id: "lot-4", buildingId: "building-1", unitReference: "45" },
        { id: "lot-5", buildingId: "building-1", unitReference: "46" },
      ],
    },
    passportVersion: 7,
    checkpoints: [
      { lotId: "lot-1", status: "GENERATED", contentVersionIds: ["version-ready"] },
      { lotId: "lot-2", status: "GENERATED", contentVersionIds: ["version-not-ready"] },
      { lotId: "lot-3", status: "GENERATED", contentVersionIds: ["version-editorial-blocked"] },
      { lotId: "lot-4", status: "BLOCKED", contentVersionIds: ["version-blocked-worker"] },
      { lotId: "lot-5", status: "GENERATED", contentVersionIds: ["missing-version"] },
    ],
    contentVersions: [
      { ...ready, id: "version-ready", newBuildAcceptance: { status: "READY" } },
      { ...ready, id: "version-not-ready", title: "Квартира 49 м²", newBuildAcceptance: { status: "NOT_READY" } },
      { ...ready, id: "version-editorial-blocked", title: "Квартира 50 м²", newBuildAcceptance: { status: "BLOCKED" } },
      { ...ready, id: "version-blocked-worker", title: "Не экспортировать", newBuildAcceptance: { status: "READY" } },
    ],
  });

  assert.equal(result.exportedCount, 3);
  assert.equal(result.excludedCount, 2);
  assert.ok(result.csv.includes('"ЖК Речной квартал";"7";"Корпус 1";"42";"lot-1"'));
  assert.ok(result.csv.includes('"Квартира 49 м²"'));
  assert.ok(result.csv.includes('"Квартира 50 м²"'));
  assert.ok(result.csv.includes('"DRAFT";"NOT_READY"'));
  assert.ok(result.csv.includes('"DRAFT";"BLOCKED"'));
  assert.equal(result.csv.includes("Не экспортировать"), false);
});
