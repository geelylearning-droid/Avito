import assert from "node:assert/strict";
import test from "node:test";
import { addPassportSubject } from "../src/application/property/add-passport-subject.js";
import type { PropertyPassportDraft } from "../src/domain/property-passport.js";

const basePassport: PropertyPassportDraft = {
  schemaVersion: "1.1", passportId: "passport-1", createdAt: "2026-12-19T10:00:00.000Z",
  complex: { id: "complex-1", name: "ЖК Северный парк", city: "Воронеж" },
  buildings: [{ id: "building-1", complexId: "complex-1", name: "Корпус 1" }],
  lots: [{ id: "lot-1", buildingId: "building-1", unitReference: "101" }],
  sources: [{ id: "source-1", kind: "OPERATOR", authority: "OPERATOR_CONFIRMATION", evidenceClass: "C", title: "Документ менеджера", accessStatus: "ALLOWED", registeredAt: "2026-12-19T10:00:00.000Z" }],
  artifacts: [], evidence: [], facts: [], applicability: [], media: [],
};

test("adds an apartment to an existing building without mutating the source snapshot", () => {
  const result = addPassportSubject({ passport: basePassport, buildingId: "building-1", lotReference: "102", createId: () => "lot-2" });
  assert.equal(result.buildingId, "building-1"); assert.equal(result.lotId, "lot-2");
  assert.equal(result.passport.lots.length, 2); assert.equal(basePassport.lots.length, 1);
  assert.equal(result.passport.lots[1]?.unitReference, "102");
});

test("adds a new building and its first apartment in one operation", () => {
  const result = addPassportSubject({ passport: basePassport, buildingName: "Корпус 2", lotReference: "201", createId: () => "building-2" });
  assert.equal(result.passport.buildings.length, 2); assert.equal(result.passport.lots.length, 2);
  assert.equal(result.passport.lots[1]?.buildingId, "building-2"); assert.equal(result.passport.lots[1]?.unitReference, "201");
});

test("allows adding a building before its apartment inventory is known", () => {
  const result = addPassportSubject({ passport: basePassport, buildingName: "Корпус 2", createId: () => "building-2" });
  assert.equal(result.passport.buildings.length, 2); assert.equal(result.passport.lots.length, 1);
});

test("rejects duplicate apartment references within one building", () => {
  assert.throws(() => addPassportSubject({ passport: basePassport, buildingId: "building-1", lotReference: " 101 ", createId: () => "lot-2" }), /уже есть/);
});

test("rejects duplicate building names", () => {
  assert.throws(() => addPassportSubject({ passport: basePassport, buildingName: "корпус 1", lotReference: "102", createId: () => "building-2" }), /уже есть/);
});

test("rejects unknown buildings and incomplete additions", () => {
  assert.throws(() => addPassportSubject({ passport: basePassport, buildingId: "missing", lotReference: "102", createId: () => "lot-2" }), /не найден/);
  assert.throws(() => addPassportSubject({ passport: basePassport, buildingId: "building-1", createId: () => "lot-2" }), /номер новой квартиры/);
});
