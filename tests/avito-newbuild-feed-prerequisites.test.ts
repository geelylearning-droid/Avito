import assert from "node:assert/strict";
import test from "node:test";
import {
  evaluateAvitoNewBuildFeedPrerequisites,
  type AvitoNewBuildFeedPrerequisitesInput,
} from "../src/application/content/avito-newbuild-feed-prerequisites.js";
import type { PropertyPassportDraft } from "../src/domain/property-passport.js";

const asOf = "2026-12-22T12:00:00.000Z";
const passport: PropertyPassportDraft = {
  schemaVersion: "1.1",
  passportId: "passport-1",
  createdAt: "2026-12-20T10:00:00.000Z",
  complex: { id: "complex-1", name: "ЖК Пример", city: "Воронеж" },
  buildings: [{ id: "building-1", complexId: "complex-1", name: "Корпус 1" }],
  lots: [{ id: "lot-1", buildingId: "building-1", unitReference: "Кв. 101", externalPropertyKey: "dev-lot-101" }],
  sources: [], artifacts: [], evidence: [], facts: [], applicability: [], media: [],
};

const complete: AvitoNewBuildFeedPrerequisitesInput = {
  passport,
  selectedLotId: "lot-1",
  asOf,
  directoryMapping: {
    avitoDirectoryId: "avito-directory-777",
    scope: "BUILDING",
    passportSubjectId: "building-1",
    source: "AVITO_ACCOUNT_DIRECTORY",
    retrievedAt: asOf,
    evidenceReference: "avito-account:directory/building-1",
  },
  agencyRelationship: {
    externalPropertyKey: "dev-lot-101",
    relationship: "EXCLUSIVE_MANDATE",
    sourceKey: "agency-inventory",
    sourceRecordId: "inventory-row-101",
    observedAt: asOf,
    evidenceReference: "inventory-snapshot:run-17/row-101",
  },
  sellerContact: {
    source: "AVITO_ACCOUNT_PROFILE",
    checkedAt: asOf,
    contactNameConfigured: true,
    contactPhoneConfigured: true,
    evidenceReference: "avito-account:profile/check-2",
  },
  categorySchema: {
    source: "AVITO_OFFICIAL_TEMPLATE",
    categoryPath: "Недвижимость / Продажа / Квартиры",
    categorySlug: "verified-category-slug",
    templateId: "verified-template-id",
    retrievedAt: asOf,
    sha256: "a".repeat(64),
    snapshotReference: "artifact:avito-category-schema-1",
  },
};

test("all evidence-backed prerequisites allow schema mapping but never claim publication readiness", () => {
  const report = evaluateAvitoNewBuildFeedPrerequisites(complete);
  assert.equal(report.status, "PREREQUISITES_MET");
  assert.equal(report.canBeginSchemaMapping, true);
  assert.equal(report.publicationReady, false);
  assert.equal(report.avitoDirectoryId, "avito-directory-777");
  assert.equal(report.schemaDependentFields, "NOT_EVALUATED");
  assert.ok(report.warnings.includes("official_xml_checker_not_run"));
});

test("missing account mapping, mandate, seller contact and official schema are explicit blockers", () => {
  const report = evaluateAvitoNewBuildFeedPrerequisites({
    passport, selectedLotId: "lot-1", asOf,
    agencyRelationship: { ...complete.agencyRelationship!, relationship: "UNVERIFIED" },
    sellerContact: { ...complete.sellerContact!, contactPhoneConfigured: false },
  });
  assert.equal(report.status, "BLOCKED");
  assert.ok(report.blockers.includes("directory_mapping_missing"));
  assert.ok(report.blockers.includes("agency_relationship_unverified"));
  assert.ok(report.blockers.includes("seller_contact_phone_missing"));
  assert.ok(report.blockers.includes("category_schema_missing"));
});

test("directory mapping must identify the selected building or an explicitly justified complex fallback", () => {
  const wrongBuilding = evaluateAvitoNewBuildFeedPrerequisites({
    ...complete,
    directoryMapping: { ...complete.directoryMapping!, passportSubjectId: "building-elsewhere" },
  });
  assert.ok(wrongBuilding.blockers.includes("directory_mapping_scope_mismatch"));

  const complexWithoutReason = evaluateAvitoNewBuildFeedPrerequisites({
    ...complete,
    directoryMapping: {
      ...complete.directoryMapping!,
      scope: "COMPLEX",
      passportSubjectId: "complex-1",
      complexFallbackReason: "",
    },
  });
  assert.ok(complexWithoutReason.blockers.includes("directory_mapping_scope_mismatch"));

  const explicitComplexFallback = evaluateAvitoNewBuildFeedPrerequisites({
    ...complete,
    directoryMapping: {
      ...complete.directoryMapping!,
      scope: "COMPLEX",
      passportSubjectId: "complex-1",
      complexFallbackReason: "В справочнике Авито отсутствует отдельная запись корпуса; подтверждено владельцем кабинета.",
    },
  });
  assert.equal(explicitComplexFallback.canBeginSchemaMapping, true);
});

test("agency relationship must match the selected external property identity", () => {
  const report = evaluateAvitoNewBuildFeedPrerequisites({
    ...complete,
    agencyRelationship: { ...complete.agencyRelationship!, externalPropertyKey: "different-lot" },
  });
  assert.ok(report.blockers.includes("agency_relationship_identity_mismatch"));
});

test("missing selected lot or external property identity cannot pass", () => {
  const missingLot = evaluateAvitoNewBuildFeedPrerequisites({ ...complete, selectedLotId: "missing" });
  assert.ok(missingLot.blockers.includes("selected_lot_missing"));
  assert.ok(missingLot.blockers.includes("building_identity_missing"));

  const noExternalKey = {
    ...passport,
    lots: [{ id: "lot-1", buildingId: "building-1", unitReference: "Кв. 101" }],
  } as PropertyPassportDraft;
  const report = evaluateAvitoNewBuildFeedPrerequisites({ ...complete, passport: noExternalKey });
  assert.ok(report.blockers.includes("lot_external_identity_missing"));
});

test("future or malformed evidence dates and invalid schema hashes block prerequisites", () => {
  const report = evaluateAvitoNewBuildFeedPrerequisites({
    ...complete,
    directoryMapping: { ...complete.directoryMapping!, retrievedAt: "2027-01-01T00:00:00.000Z" },
    sellerContact: { ...complete.sellerContact!, checkedAt: "not-a-date" },
    categorySchema: { ...complete.categorySchema!, sha256: "not-a-hash" },
  });
  assert.ok(report.blockers.includes("directory_mapping_date_invalid"));
  assert.ok(report.blockers.includes("seller_contact_check_invalid"));
  assert.ok(report.blockers.includes("category_schema_invalid"));
});

test("complex directory mapping is not silently treated as a building mapping", () => {
  const report = evaluateAvitoNewBuildFeedPrerequisites({
    ...complete,
    directoryMapping: {
      ...complete.directoryMapping!,
      scope: "COMPLEX",
      passportSubjectId: "complex-1",
    },
  });
  assert.ok(report.blockers.includes("directory_mapping_scope_mismatch"));
});


test("invalid evaluation timestamp and unrecognized relationship values fail closed", () => {
  const invalidDate = evaluateAvitoNewBuildFeedPrerequisites({ ...complete, asOf: "not-a-date" });
  assert.ok(invalidDate.blockers.includes("evaluation_date_invalid"));

  const invalidRelationship = evaluateAvitoNewBuildFeedPrerequisites({
    ...complete,
    agencyRelationship: { ...complete.agencyRelationship!, relationship: "SOME_OTHER_STATUS" as never },
  });
  assert.ok(invalidRelationship.blockers.includes("agency_relationship_unverified"));
});


test("account profile and category schema must retain evidence references", () => {
  const report = evaluateAvitoNewBuildFeedPrerequisites({
    ...complete,
    sellerContact: { ...complete.sellerContact!, evidenceReference: "" },
    categorySchema: { ...complete.categorySchema!, snapshotReference: "" },
  });
  assert.ok(report.blockers.includes("seller_contact_evidence_missing"));
  assert.ok(report.blockers.includes("category_schema_invalid"));
});
