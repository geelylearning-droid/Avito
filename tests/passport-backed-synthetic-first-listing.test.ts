import assert from "node:assert/strict";
import test from "node:test";
import mammoth from "mammoth";
import { validatePropertyPassportVersion } from "../src/domain/property-passport.js";
import {
  createSyntheticFirstListingPassport,
  runPassportBackedSyntheticFirstListing,
} from "../src/application/content/passport-backed-synthetic-first-listing.js";

test("synthetic first listing uses the canonical passport hierarchy and explicit fact applicability", () => {
  const version = createSyntheticFirstListingPassport();
  const report = validatePropertyPassportVersion(version, "2026-12-19T10:00:00.000Z");

  assert.equal(report.status, "VALID", report.issues.map((issue) => issue.code).join(", "));
  assert.equal(version.snapshot.complex.id, "synthetic-complex-north-garden");
  assert.equal(version.snapshot.buildings[0]!.complexId, version.snapshot.complex.id);
  assert.equal(version.snapshot.lots[0]!.buildingId, version.snapshot.buildings[0]!.id);
  assert.equal(version.snapshot.facts.some((fact) => fact.scope === "COMPLEX" && fact.subjectId === version.snapshot.complex.id), true);
  assert.equal(version.snapshot.facts.some((fact) => fact.scope === "BUILDING" && fact.subjectId === version.snapshot.buildings[0]!.id), true);
  assert.equal(version.snapshot.facts.some((fact) => fact.scope === "LOT" && fact.subjectId === version.snapshot.lots[0]!.id), true);
  assert.equal(version.snapshot.applicability?.length, 2);
});

// This fixture intentionally supplies a fictional named broker to exercise the persona contract end to end.
// The fixture also records which owner-supplied reference method shaped the adviser/trust layer.
test("passport-backed synthetic walkthrough prepares, reviews, and exports one selected lot without persistence or publication", async () => {
  const result = await runPassportBackedSyntheticFirstListing();

  assert.match(result.label, /СИНТЕТИЧЕСКИЕ ДАННЫЕ.*НЕ ДЛЯ ПУБЛИКАЦИИ/u);
  assert.equal(result.passport.status, "DRAFT");
  assert.equal(result.passport.version, 1);
  assert.equal(result.selectedLotId, "synthetic-lot-42");
  assert.equal(result.persisted, false);
  assert.equal(result.published, false);
  assert.ok(result.factLineage.length >= 7);
  assert.ok(result.factLineage.every((fact) =>
    fact.passportId === result.passport.id &&
    fact.passportVersion === 1 &&
    !!fact.sourceRecordId &&
    !!fact.passportScope &&
    !!fact.passportSubjectId,
  ));
  assert.equal(result.listing.variants.length, 2);
  assert.deepEqual(result.listing.variants.map((variant) => variant.angle), ["FACT_FIRST", "LIFESTYLE"]);
  assert.match(result.listing.description, /подробную презентацию ЖК/iu);
  assert.ok(result.listing.variants.every((variant) => variant.strategyMap?.referencePattern === "CONCISE_FACTUAL" && variant.strategyMap?.trustPattern === "CIAN_EXPERT"),
    "the property narrative method and adviser trust layer must survive as separate metadata");
  assert.match(result.listing.description, /Анна Соколова, брокер по новостройкам/u);
  assert.match(result.listing.description, /За разбор планировок и сопоставление требований покупателя с характеристиками квартиры отвечает Анна Соколова, брокер по новостройкам/u);
  assert.ok(result.listing.description.endsWith("Запросите подробную презентацию ЖК в чате Авито."),
    "the presentation CTA must remain the single final action after the broker paragraph");
  assert.doesNotMatch(result.listing.title + result.listing.description, /54[,.]6\s*м²|7 этаж|2-комнатн|\d[\d\s,.]*\s*(?:₽|руб)/iu,
    "structured characteristics such as area, floor, room count and price must not be duplicated in public copy");
  assert.equal(result.export.filename, "synthetic-first-listing.docx");
  assert.equal(result.export.bytes.readUInt32LE(0), 0x04034b50);

  const extracted = await mammoth.extractRawText({ buffer: result.export.bytes });
  assert.match(extracted.value, /ЖК «Северный сад»/u);
  assert.match(extracted.value, /подробную презентацию ЖК/iu);
  assert.match(extracted.value, /Анна Соколова/u);
  assert.match(extracted.value, /54,6 м²/u);
  assert.match(extracted.value, /7 этаж/u);
  assert.doesNotMatch(extracted.value, /I квартал 2028/u, "handover timing is not duplicated in the copy or export fixture");
  assert.match(extracted.value, /СИНТЕТИЧЕСКИЕ ДАННЫЕ/u);

  const maleBrokerResult = await runPassportBackedSyntheticFirstListing({
    fullName: "Илья Воронов",
    role: "брокер по новостройкам",
    responsibility: "сверку планировки с требованиями покупателя",
  });
  assert.match(maleBrokerResult.listing.description, /За сверку планировки с требованиями покупателя отвечает Илья Воронов, брокер по новостройкам/u);
  assert.doesNotMatch(maleBrokerResult.listing.description, /(?:он|она) отвечает|(?:он|она) сверяет/u,
    "broker personification must not guess grammatical gender or insert a mismatched pronoun");
  assert.ok(maleBrokerResult.listing.description.endsWith("Запросите подробную презентацию ЖК в чате Авито."));
});
