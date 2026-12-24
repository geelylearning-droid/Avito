import assert from "node:assert/strict";
import test from "node:test";
import type { PropertyPassportDraft } from "../src/domain/property-passport.js";
import { toNewBuildIntakeProfile } from "../src/integrations/property-collector/passport-newbuild-intake-adapter.js";
import { buildDisplayedCharacteristics, generateNewBuildVariantsFromLatestPassport, preparePassportNewBuildCopywriterInput } from "../src/application/content/passport-newbuild-copywriter.js";
import type { CopywriterModel } from "../src/application/content/ai-copywriter.js";
import type { ReadyLeadMagnet } from "../src/application/content/description-intelligence.js";
import { OpenAICopywriterModel } from "../src/integrations/openai/openai-copywriter-model.js";
import type { PropertyPassportVersion } from "../src/domain/property-passport.js";

const timestamp = new Date(Date.now() - 60 * 60 * 1000).toISOString();

function passport(): PropertyPassportDraft {
  return {
    schemaVersion: "1.0",
    passportId: "passport-1",
    createdAt: timestamp,
    complex: { id: "complex-1", name: "ЖК Пример", city: "Воронеж" },
    buildings: [{ id: "building-1", complexId: "complex-1", name: "Корпус 1" }],
    lots: [
      { id: "lot-1", buildingId: "building-1", unitReference: "1-1204" },
      { id: "lot-2", buildingId: "building-1", unitReference: "1-1205" },
    ],
    sources: [{
      id: "source-1",
      kind: "PROJECT_DOCUMENT",
      authority: "OFFICIAL_PROJECT_DOCUMENT",
      evidenceClass: "A",
      title: "Проектная декларация",
      url: "https://developer.example/project/declaration.pdf",
      accessStatus: "ALLOWED",
      registeredAt: timestamp,
    }, {
      id: "source-2",
      kind: "AUTHORIZED_INVENTORY",
      authority: "AUTHORIZED_INVENTORY",
      evidenceClass: "C",
      title: "Подтверждённый реестр наличия",
      url: "https://agency.example/inventory",
      accessStatus: "ALLOWED",
      registeredAt: timestamp,
    }],
    artifacts: [{
      id: "artifact-1",
      sourceId: "source-1",
      url: "https://developer.example/project/declaration.pdf",
      mediaType: "application/pdf",
      sha256: "a".repeat(64),
      byteSize: 1024,
      capturedAt: timestamp,
    }],
    evidence: [{
      id: "evidence-1",
      sourceId: "source-1",
      artifactId: "artifact-1",
      locatorKind: "PDF_PAGE",
      locator: "page:4/table:2/row:3",
      excerpt: "Площадь квартиры 42,6 м²",
    }, {
      id: "evidence-2",
      sourceId: "source-2",
      locatorKind: "TEXT_EXCERPT",
      locator: "inventory/lot-1/status",
      excerpt: "Лот 1-1204 — в продаже",
    }, {
      id: "evidence-3",
      sourceId: "source-2",
      locatorKind: "TEXT_EXCERPT",
      locator: "inventory/lot-2/status",
      excerpt: "Лот 1-1205 — в продаже",
    }],
    facts: [
      {
        id: "fact-lot-1",
        factKey: "lot.total_area",
        scope: "LOT",
        subjectId: "lot-1",
        rawValue: "42,6 м²",
        normalizedValue: 42.6,
        unit: "m²",
        sourceId: "source-1",
        evidenceId: "evidence-1",
        status: "VERIFIED",
        extractionMethod: "DOCUMENT_PARSE",
        confidence: 0.99,
        observedAt: timestamp,
        reviewedBy: "manager-1",
        reviewedAt: timestamp,
      },
      {
        id: "fact-availability-1",
        factKey: "lot.availability",
        scope: "LOT",
        subjectId: "lot-1",
        rawValue: "В продаже",
        normalizedValue: "AVAILABLE",
        sourceId: "source-2",
        evidenceId: "evidence-2",
        status: "VERIFIED",
        extractionMethod: "MANUAL",
        confidence: 1,
        observedAt: timestamp,
        reviewedBy: "manager-1",
        reviewedAt: timestamp,
        checkedAt: timestamp,
        checkedBy: "manager-1",
        checkEvidenceId: "evidence-2",
      },
      {
        id: "fact-availability-2",
        factKey: "lot.availability",
        scope: "LOT",
        subjectId: "lot-2",
        rawValue: "В продаже",
        normalizedValue: "AVAILABLE",
        sourceId: "source-2",
        evidenceId: "evidence-3",
        status: "VERIFIED",
        extractionMethod: "MANUAL",
        confidence: 1,
        observedAt: timestamp,
        reviewedBy: "manager-1",
        reviewedAt: timestamp,
        checkedAt: timestamp,
        checkedBy: "manager-1",
        checkEvidenceId: "evidence-3",
      },
      {
        id: "fact-lot-2",
        factKey: "lot.total_area",
        scope: "LOT",
        subjectId: "lot-2",
        rawValue: "43,1 м²",
        normalizedValue: 43.1,
        unit: "m²",
        sourceId: "source-1",
        evidenceId: "evidence-1",
        status: "CANDIDATE",
        extractionMethod: "STRUCTURED_DATA",
        confidence: 0.8,
        observedAt: timestamp,
      },
      {
        id: "fact-complex-1",
        factKey: "complex.name",
        scope: "COMPLEX",
        subjectId: "complex-1",
        rawValue: "ЖК Пример",
        normalizedValue: "ЖК Пример",
        sourceId: "source-1",
        evidenceId: "evidence-1",
        status: "OPERATOR_CONFIRMED",
        extractionMethod: "MANUAL",
        confidence: 1,
        observedAt: timestamp,
        reviewedBy: "manager-1",
        reviewedAt: timestamp,
      },
      {
        id: "fact-building-1",
        factKey: "building.handover",
        scope: "BUILDING",
        subjectId: "building-1",
        rawValue: "IV квартал 2027",
        normalizedValue: "2027-Q4",
        sourceId: "source-1",
        evidenceId: "evidence-1",
        status: "VERIFIED",
        extractionMethod: "DOCUMENT_PARSE",
        confidence: 0.99,
        observedAt: timestamp,
        reviewedBy: "manager-1",
        reviewedAt: timestamp,
      },
    ],
    media: [{
      id: "plan-lot-1",
      subjectScope: "LOT",
      subjectId: "lot-1",
      kind: "UNIT_PLAN",
      sourceId: "source-1",
      rightsStatus: "CONFIRMED",
    }],
  };
}

test("availability recheck reviewer and evidence locator survive the passport adapter", () => {
  const input = passport();
  const result = toNewBuildIntakeProfile({
    ...input,
    sources: input.sources.map((source) => source.id === "source-1"
      ? { ...source, kind: "AUTHORIZED_INVENTORY" as const, authority: "AUTHORIZED_INVENTORY" as const }
      : source),
    facts: input.facts.map((fact) => fact.factKey === "lot.availability"
      ? { ...fact, checkedAt: timestamp, checkedBy: "manager-1", checkEvidenceId: fact.subjectId === "lot-1" ? "evidence-2" : "evidence-3" }
      : fact),
  }, {
    listingScope: "LOT",
    constructionStage: "UNDER_CONSTRUCTION",
    selectedLotIds: ["lot-1"],
  });
  const availability = result.profile.lots[0]?.facts.find((fact) => fact.key === "lot.availability");
  assert.equal(availability?.checkedBy, "manager-1");
  assert.equal(availability?.checkEvidenceReference, "inventory/lot-1/status");
  assert.equal(availability?.verified, true);
});

test("complex facts reach a selected lot only through an explicit reviewed applicability relation", () => {
  const input = passport();
  const result = toNewBuildIntakeProfile({
    ...input,
    facts: [
      ...input.facts,
      {
        id: "fact-complex-courtyard",
        factKey: "complex.courtyard",
        scope: "COMPLEX",
        subjectId: "complex-1",
        rawValue: "Двор без машин",
        normalizedValue: "Двор без машин",
        sourceId: "source-1",
        evidenceId: "evidence-1",
        status: "VERIFIED",
        extractionMethod: "DOCUMENT_PARSE",
        confidence: 0.99,
        observedAt: timestamp,
        reviewedBy: "manager-1",
        reviewedAt: timestamp,
      },
    ],
    applicability: [{
      id: "applicability-courtyard-lot-1",
      factId: "fact-complex-courtyard",
      targetScope: "LOT",
      targetSubjectIds: ["lot-1"],
      evidenceId: "evidence-1",
      rationale: "Документ прямо указывает, что двор без машин предусмотрен для всего проекта и корпуса 1.",
      reviewedBy: "manager-1",
      reviewedAt: timestamp,
    }],
  }, {
    listingScope: "LOT",
    constructionStage: "UNDER_CONSTRUCTION",
    selectedLotIds: ["lot-1"],
  });

  const inherited = result.profile.lots[0]?.facts.find((fact) => fact.key === "complex.courtyard");
  assert.deepEqual(inherited, {
    key: "complex.courtyard",
    value: "Двор без машин",
    scope: "COMPLEX",
    verified: true,
    passportFactId: "fact-complex-courtyard",
    observedAt: timestamp,
    reviewedAt: timestamp,
    confidence: 0.99,
    sourceKind: "PROJECT_DOCUMENT",
    subjectId: "complex-1",
    sourceReference: "https://developer.example/project/declaration.pdf",
    evidenceReference: "page:4/table:2/row:3",
    appliesTo: {
      relationId: "applicability-courtyard-lot-1",
      targetScope: "LOT",
      targetSubjectId: "lot-1",
      rationale: "Документ прямо указывает, что двор без машин предусмотрен для всего проекта и корпуса 1.",
      evidenceReference: "page:4/table:2/row:3",
      reviewedBy: "manager-1",
      reviewedAt: timestamp,
    },
  });
  assert.equal(result.intakeValidation.issues.some((issue) => issue.code === "lot_fact_scope_mismatch"), false);
});

test("building facts reach a selected lot only through explicit reviewed applicability", () => {
  const input = passport();
  const result = toNewBuildIntakeProfile({
    ...input,
    facts: [
      ...input.facts,
      {
        id: "fact-building-elevator",
        factKey: "building.elevator",
        scope: "BUILDING",
        subjectId: "building-1",
        rawValue: "Два пассажирских лифта",
        normalizedValue: "Два пассажирских лифта",
        sourceId: "source-1",
        evidenceId: "evidence-1",
        status: "VERIFIED",
        extractionMethod: "DOCUMENT_PARSE",
        confidence: 0.99,
        observedAt: timestamp,
        reviewedBy: "manager-1",
        reviewedAt: timestamp,
      },
    ],
    applicability: [{
      id: "applicability-elevator-lot-1",
      factId: "fact-building-elevator",
      targetScope: "LOT",
      targetSubjectIds: ["lot-1"],
      evidenceId: "evidence-1",
      rationale: "В проектной документации лифтовое оборудование указано для корпуса 1.",
      reviewedBy: "manager-1",
      reviewedAt: timestamp,
    }],
  }, {
    listingScope: "LOT",
    constructionStage: "UNDER_CONSTRUCTION",
    selectedLotIds: ["lot-1"],
  });

  const inherited = result.profile.lots[0]?.facts.find((fact) => fact.key === "building.elevator");
  assert.equal(inherited?.scope, "BUILDING");
  assert.equal(inherited?.buildingId, "building-1");
  assert.equal(inherited?.appliesTo?.targetSubjectId, "lot-1");
  assert.equal(inherited?.verified, true);
  assert.equal(result.adapterIssues.some((issue) => issue.severity === "BLOCK"), false);
});

test("does not silently choose between a direct lot fact and a different inherited value", () => {
  const input = passport();
  const result = toNewBuildIntakeProfile({
    ...input,
    facts: [
      ...input.facts,
      {
        id: "fact-complex-courtyard",
        factKey: "complex.courtyard",
        scope: "COMPLEX",
        subjectId: "complex-1",
        rawValue: "Двор без машин",
        normalizedValue: "Двор без машин",
        sourceId: "source-1",
        evidenceId: "evidence-1",
        status: "VERIFIED",
        extractionMethod: "DOCUMENT_PARSE",
        confidence: 0.99,
        observedAt: timestamp,
        reviewedBy: "manager-1",
        reviewedAt: timestamp,
      },
      {
        id: "fact-lot-courtyard",
        factKey: "complex.courtyard",
        scope: "LOT",
        subjectId: "lot-1",
        rawValue: "Двор с парковкой",
        normalizedValue: "Двор с парковкой",
        sourceId: "source-1",
        evidenceId: "evidence-1",
        status: "VERIFIED",
        extractionMethod: "DOCUMENT_PARSE",
        confidence: 0.99,
        observedAt: timestamp,
        reviewedBy: "manager-1",
        reviewedAt: timestamp,
      },
    ],
    applicability: [{
      id: "applicability-courtyard-lot-1",
      factId: "fact-complex-courtyard",
      targetScope: "LOT",
      targetSubjectIds: ["lot-1"],
      evidenceId: "evidence-1",
      rationale: "Документ прямо указывает, что двор без машин предусмотрен для всего проекта и корпуса 1.",
      reviewedBy: "manager-1",
      reviewedAt: timestamp,
    }],
  }, {
    listingScope: "LOT",
    constructionStage: "UNDER_CONSTRUCTION",
    selectedLotIds: ["lot-1"],
  });
  assert.ok(result.adapterIssues.some((issue) => issue.code === "applicable_fact_value_collision" && issue.severity === "BLOCK"));
});

test("maps only the explicitly selected lot and keeps candidate facts unverified", () => {
  const result = toNewBuildIntakeProfile(passport(), {
    listingScope: "LOT",
    constructionStage: "UNDER_CONSTRUCTION",
    selectedLotIds: ["lot-1"],
  });

  assert.equal(result.profile.lots.length, 1);
  assert.equal(result.profile.lots[0]?.id, "lot-1");
  assert.deepEqual(result.profile.lots[0]?.facts, [
    {
      key: "lot.total_area",
      value: 42.6,
      scope: "LOT",
      verified: true,
      passportFactId: "fact-lot-1",
      observedAt: timestamp,
      reviewedAt: timestamp,
      confidence: 0.99,
      sourceKind: "PROJECT_DOCUMENT",
      subjectId: "lot-1",
      sourceReference: "https://developer.example/project/declaration.pdf",
      evidenceReference: "page:4/table:2/row:3",
    },
    {
      key: "lot.availability",
      value: "AVAILABLE",
      scope: "LOT",
      verified: true,
      passportFactId: "fact-availability-1",
      observedAt: timestamp,
      reviewedAt: timestamp,
      confidence: 1,
      sourceKind: "AUTHORIZED_INVENTORY",
      subjectId: "lot-1",
      sourceReference: "https://agency.example/inventory",
      evidenceReference: "inventory/lot-1/status",
      checkedAt: timestamp,
      checkedBy: "manager-1",
      checkEvidenceReference: "inventory/lot-1/status",
    },
  ]);
  assert.deepEqual(result.profile.buildingFacts, [{
    buildingId: "building-1",
    facts: [{
      key: "building.handover",
      value: "2027-Q4",
      scope: "BUILDING",
      verified: true,
      passportFactId: "fact-building-1",
      observedAt: timestamp,
      reviewedAt: timestamp,
      confidence: 0.99,
      sourceKind: "PROJECT_DOCUMENT",
      subjectId: "building-1",
      sourceReference: "https://developer.example/project/declaration.pdf",
      evidenceReference: "page:4/table:2/row:3",
      buildingId: "building-1",
    }],
  }]);
});

test("does not promote candidate facts and does not leak another lot into a single-lot listing", () => {
  const result = toNewBuildIntakeProfile(passport(), {
    listingScope: "LOT",
    constructionStage: "UNDER_CONSTRUCTION",
    selectedLotIds: ["lot-2"],
  });

  assert.equal(result.profile.lots.length, 1);
  assert.deepEqual(result.profile.lots[0]?.facts, [
    {
      key: "lot.availability",
      value: "AVAILABLE",
      scope: "LOT",
      verified: true,
      passportFactId: "fact-availability-2",
      observedAt: timestamp,
      reviewedAt: timestamp,
      confidence: 1,
      sourceKind: "AUTHORIZED_INVENTORY",
      subjectId: "lot-2",
      sourceReference: "https://agency.example/inventory",
      evidenceReference: "inventory/lot-2/status",
      checkedAt: timestamp,
      checkedBy: "manager-1",
      checkEvidenceReference: "inventory/lot-2/status",
    },
    {
      key: "lot.total_area",
      value: 43.1,
      scope: "LOT",
      verified: false,
      passportFactId: "fact-lot-2",
      observedAt: timestamp,
      confidence: 0.8,
      sourceKind: "PROJECT_DOCUMENT",
      subjectId: "lot-2",
      sourceReference: "https://developer.example/project/declaration.pdf",
      evidenceReference: "page:4/table:2/row:3",
    },
  ]);
  assert.equal(result.intakeValidation.status, "NEEDS_HUMAN_REVIEW");
  assert.ok(result.intakeValidation.issues.some((issue) => issue.code === "lot_fact_unverified"));
  assert.equal(result.intakeValidation.issues.some((issue) => issue.code === "lot_availability_unconfirmed"), false);
});

test("requires explicit valid lot selection for lot and series scopes", () => {
  const lotResult = toNewBuildIntakeProfile(passport(), {
    listingScope: "LOT",
    constructionStage: "UNKNOWN",
  });
  assert.ok(lotResult.adapterIssues.some((issue) => issue.code === "lot_selection_required"));

  const seriesResult = toNewBuildIntakeProfile(passport(), {
    listingScope: "MULTI_LOT_SERIES",
    constructionStage: "UNDER_CONSTRUCTION",
    selectedLotIds: ["lot-1"],
  });
  assert.ok(seriesResult.adapterIssues.some((issue) => issue.code === "series_selection_required"));

  const missingResult = toNewBuildIntakeProfile(passport(), {
    listingScope: "LOT",
    constructionStage: "UNDER_CONSTRUCTION",
    selectedLotIds: ["missing-lot"],
  });
  assert.ok(missingResult.adapterIssues.some((issue) => issue.code === "selected_lot_not_found"));
});

test("complex card excludes lot facts and only passes complex-level facts", () => {
  const result = toNewBuildIntakeProfile(passport(), {
    listingScope: "COMPLEX_CARD",
    constructionStage: "UNDER_CONSTRUCTION",
  });

  assert.equal(result.profile.lots.length, 0);
  assert.deepEqual(result.profile.complexFacts, [{
    key: "complex.name",
    value: "ЖК Пример",
    scope: "COMPLEX",
    verified: true,
    passportFactId: "fact-complex-1",
    observedAt: timestamp,
    reviewedAt: timestamp,
    confidence: 1,
    sourceKind: "PROJECT_DOCUMENT",
    subjectId: "complex-1",
    sourceReference: "https://developer.example/project/declaration.pdf",
    evidenceReference: "page:4/table:2/row:3",
  }]);
});

test("maps building-level media without relabeling it as complex or lot media", () => {
  const input = passport();
  const result = toNewBuildIntakeProfile({
    ...input,
    media: [
      ...input.media,
      {
        id: "building-photo",
        subjectScope: "BUILDING",
        subjectId: "building-1",
        kind: "REAL_PHOTO",
        sourceId: "source-1",
        rightsStatus: "CONFIRMED",
      },
    ],
  }, {
    listingScope: "LOT",
    constructionStage: "UNDER_CONSTRUCTION",
    selectedLotIds: ["lot-1"],
  });

  assert.deepEqual(result.profile.media.map((item) => item.id), ["plan-lot-1", "building-photo"]);
  assert.equal(result.profile.media[1]?.subjectScope, "BUILDING");
  assert.equal(result.profile.media[1]?.buildingId, "building-1");
});

test("does not export a policy-disallowed confirmed price as trusted", () => {
  const input = passport();
  const result = toNewBuildIntakeProfile({
    ...input,
    sources: [
      {
        ...input.sources[0]!,
        kind: "PROJECT_DOCUMENT",
        authority: "OFFICIAL_PROJECT_DOCUMENT",
      },
      input.sources[1]!,
    ],
    facts: [
      ...input.facts.filter((fact) => fact.scope !== "BUILDING"),
      {
        id: "fact-price",
        factKey: "lot.price",
        scope: "LOT",
        subjectId: "lot-1",
        rawValue: "8 950 000 ₽",
        normalizedValue: 8950000,
        sourceId: "source-1",
        evidenceId: "evidence-1",
        status: "VERIFIED",
        extractionMethod: "MANUAL",
        confidence: 1,
        observedAt: timestamp,
        reviewedBy: "manager-1",
        reviewedAt: timestamp,
      },
    ],
  }, {
    listingScope: "LOT",
    constructionStage: "UNDER_CONSTRUCTION",
    selectedLotIds: ["lot-1"],
  });

  const price = result.profile.lots[0]?.facts.find((fact) => fact.key === "lot.price");
  assert.equal(price?.verified, false);
  assert.ok(result.passportValidation.issues.some((issue) => issue.code === "fact_authority_not_allowed" && issue.recordId === "fact-price"));
  assert.equal(result.intakeValidation.status, "NEEDS_HUMAN_REVIEW");
});

test("does not export stale confirmed price observations as trusted", () => {
  const input = passport();
  const result = toNewBuildIntakeProfile({
    ...input,
    sources: [
      {
        ...input.sources[0]!,
        kind: "AUTHORIZED_INVENTORY",
        authority: "AUTHORIZED_INVENTORY",
      },
      input.sources[1]!,
    ],
    facts: [
      ...input.facts.filter((fact) => fact.factKey === "lot.availability"),
      {
      id: "fact-price-stale",
      factKey: "lot.price",
      scope: "LOT",
      subjectId: "lot-1",
      rawValue: "8 950 000 ₽",
      normalizedValue: 8950000,
      sourceId: "source-1",
      evidenceId: "evidence-1",
      status: "VERIFIED",
      extractionMethod: "MANUAL",
      confidence: 1,
      observedAt: "2026-12-15T12:00:00.000Z",
      reviewedBy: "manager-1",
      reviewedAt: "2026-12-15T12:00:00.000Z",
      },
    ],
  }, {
    listingScope: "LOT",
    constructionStage: "UNDER_CONSTRUCTION",
    selectedLotIds: ["lot-1"],
  });

  const price = result.profile.lots[0]?.facts.find((fact) => fact.key === "lot.price");
  assert.equal(price?.verified, false);
  assert.ok(result.passportValidation.issues.some((issue) => issue.code === "fact_stale_by_policy" && issue.recordId === "fact-price-stale"));
  assert.equal(result.intakeValidation.status, "NEEDS_HUMAN_REVIEW");
});

function versionFromPassport(snapshot: PropertyPassportDraft): PropertyPassportVersion {
  const hasOwnerSelectedLeadMagnet = snapshot.media.some((media) => media.leadMagnet?.primary === true);
  const copywriterSnapshot = hasOwnerSelectedLeadMagnet ? snapshot : {
    ...snapshot,
    media: snapshot.media.map((media) => media.id === "plan-lot-1" ? {
      ...media,
      displayLabel: "План квартиры",
      leadMagnet: {
        primary: true,
        deliverableSummary: "планировку квартиры с размерами",
      },
    } : media),
  };
  return {
    id: "version-1",
    passportId: snapshot.passportId,
    version: 3,
    status: "DRAFT",
    snapshot: copywriterSnapshot,
    createdAt: timestamp,
    createdBy: "manager-1",
  };
}

test("passport copywriter preserves verified kitchen area as a distinct buyer argument fact", () => {
  const snapshot = passport();
  const version = versionFromPassport({
    ...snapshot,
    schemaVersion: "1.1",
    facts: [...snapshot.facts, {
      id: "fact-kitchen-area",
      factKey: "lot.kitchen_area",
      scope: "LOT",
      subjectId: "lot-1",
      rawValue: "13,4 м²",
      normalizedValue: 13.4,
      unit: "m²",
      sourceId: "source-1",
      evidenceId: "evidence-1",
      status: "VERIFIED",
      extractionMethod: "DOCUMENT_PARSE",
      confidence: 0.99,
      observedAt: timestamp,
      reviewedBy: "manager-1",
      reviewedAt: timestamp,
    }],
  });
  const result = preparePassportNewBuildCopywriterInput({
    version,
    selectedLotId: "lot-1",
    constructionStage: "UNDER_CONSTRUCTION",
  });
  assert.equal(result.status, "READY_TO_GENERATE");
  assert.equal(result.input?.facts.find((fact) => fact.key === "kitchenAreaM2")?.value, 13.4);
  assert.equal(result.issues.some((issue) => issue.code === "passport_fact_key_not_mapped"), false);
});

test("passport aliases select only the editorial angles supported by the selected lot and buyer task", () => {
  const snapshot = passport();
  const version = versionFromPassport({
    ...snapshot,
    schemaVersion: "1.1",
    evidence: [...snapshot.evidence, {
      id: "evidence-4",
      sourceId: "source-2",
      locatorKind: "TEXT_EXCERPT",
      locator: "inventory/lot-1/price",
      excerpt: "Лот 1-1204 — актуальная цена 12 400 000 ₽",
    }],
    facts: [...snapshot.facts,
      {
        id: "fact-lot-price",
        factKey: "lot.price",
        scope: "LOT",
        subjectId: "lot-1",
        rawValue: "12 400 000 ₽",
        normalizedValue: 12400000,
        unit: "RUB",
        sourceId: "source-2",
        evidenceId: "evidence-4",
        status: "VERIFIED",
        extractionMethod: "MANUAL",
        confidence: 1,
        observedAt: timestamp,
        reviewedBy: "manager-1",
        reviewedAt: timestamp,
        checkedAt: timestamp,
        checkedBy: "manager-1",
        checkEvidenceId: "evidence-4",
      },
      {
        id: "fact-lot-kitchen",
        factKey: "lot.kitchen_area",
        scope: "LOT",
        subjectId: "lot-1",
        rawValue: "18,2 м²",
        normalizedValue: 18.2,
        unit: "m²",
        sourceId: "source-1",
        evidenceId: "evidence-1",
        status: "VERIFIED",
        extractionMethod: "DOCUMENT_PARSE",
        confidence: 0.99,
        observedAt: timestamp,
        reviewedBy: "manager-1",
        reviewedAt: timestamp,
      },
    ],
  });

  const investment = preparePassportNewBuildCopywriterInput({
    version,
    selectedLotId: "lot-1",
    constructionStage: "UNDER_CONSTRUCTION",
    buyerBrief: { primaryGoal: "Оценить инвестиционную доходность и аренду" },
  });
  assert.equal(investment.status, "READY_TO_GENERATE");
  assert.equal(investment.input?.facts.find((fact) => fact.key === "priceRubles")?.value, 12400000);
  assert.equal(investment.input?.facts.find((fact) => fact.key === "kitchenAreaM2")?.value, 18.2);
  assert.deepEqual(investment.input?.requiredAngles, ["FACT_FIRST", "LIFESTYLE", "INVESTMENT"]);

  const ownerOccupier = preparePassportNewBuildCopywriterInput({
    version,
    selectedLotId: "lot-1",
    constructionStage: "UNDER_CONSTRUCTION",
    buyerBrief: { primaryGoal: "Найти квартиру для собственного проживания" },
  });
  assert.deepEqual(ownerOccupier.input?.requiredAngles, ["FACT_FIRST", "LIFESTYLE"]);
});

test("passport copywriter maps verified complex university distance to the selected lot", () => {
  const snapshot = passport();
  const version = versionFromPassport({
    ...snapshot,
    schemaVersion: "1.1",
    applicability: [{
      id: "app-university-distance-lot-1",
      factId: "fact-complex-university-distance",
      targetScope: "LOT",
      targetSubjectIds: ["lot-1"],
      evidenceId: "evidence-4",
      rationale: "Synthetic fixture: the verified university distance applies to the selected lot through its complex.",
      reviewedBy: "manager-1",
      reviewedAt: timestamp,
    }],
    sources: [...snapshot.sources, {
      id: "source-3",
      kind: "OPERATOR",
      authority: "OPERATOR_CONFIRMATION",
      evidenceClass: "B",
      title: "Подтверждение оператора",
      accessStatus: "ALLOWED",
      registeredAt: timestamp,
    }],
    evidence: [...snapshot.evidence, {
      id: "evidence-4",
      sourceId: "source-3",
      locatorKind: "TEXT_EXCERPT",
      locator: "operator-confirmation/university-distance",
      excerpt: "Оператор подтвердил расстояние до университета — 900 м от ЖК.",
    }],
    facts: [...snapshot.facts, {
      id: "fact-complex-university-distance",
      factKey: "complex.university_distance_m",
      scope: "COMPLEX",
      subjectId: "complex-1",
      rawValue: "900 м",
      normalizedValue: 900,
      unit: "m",
      sourceId: "source-3",
      evidenceId: "evidence-4",
      status: "VERIFIED",
      extractionMethod: "MANUAL",
      confidence: 1,
      observedAt: timestamp,
      reviewedBy: "manager-1",
      reviewedAt: timestamp,
    }],
  });

  const result = preparePassportNewBuildCopywriterInput({
    version,
    selectedLotId: "lot-1",
    constructionStage: "UNDER_CONSTRUCTION",
  });

  assert.equal(result.status, "READY_TO_GENERATE");
  assert.equal(result.input?.facts.find((fact) => fact.key === "universityDistanceM")?.value, 900, JSON.stringify({ issues: result.issues, intakeStatus: result.intakeStatus }));
  assert.equal(result.issues.some((issue) => issue.code === "passport_fact_key_not_mapped"), false);
});

test("passport generation does not request investment copy for an owner-occupier who rejects renting", async () => {
  const snapshot = passport();
  const version = versionFromPassport({
    ...snapshot,
    schemaVersion: "1.1",
    applicability: [{
      id: "app-complex-name-lot-1",
      factId: "fact-complex-1",
      targetScope: "LOT",
      targetSubjectIds: ["lot-1"],
      evidenceId: "evidence-1",
      rationale: "Synthetic fixture: complex identity is explicitly linked to this lot.",
      reviewedBy: "test-operator",
      reviewedAt: timestamp,
    }],
    evidence: [...snapshot.evidence, {
      id: "evidence-4",
      sourceId: "source-2",
      locatorKind: "TEXT_EXCERPT",
      locator: "inventory/lot-1/price",
      excerpt: "Лот 1-1204 — актуальная цена 12 400 000 ₽",
    }],
    facts: [...snapshot.facts,
      {
        id: "fact-lot-price",
        factKey: "lot.price",
        scope: "LOT",
        subjectId: "lot-1",
        rawValue: "12 400 000 ₽",
        normalizedValue: 12400000,
        unit: "RUB",
        sourceId: "source-2",
        evidenceId: "evidence-4",
        status: "VERIFIED",
        extractionMethod: "MANUAL",
        confidence: 1,
        observedAt: timestamp,
        reviewedBy: "test-operator",
        reviewedAt: timestamp,
        checkedAt: timestamp,
        checkedBy: "test-operator",
        checkEvidenceId: "evidence-4",
      },
      {
        id: "fact-lot-kitchen",
        factKey: "lot.kitchen_area",
        scope: "LOT",
        subjectId: "lot-1",
        rawValue: "18,2 м²",
        normalizedValue: 18.2,
        unit: "m²",
        sourceId: "source-1",
        evidenceId: "evidence-1",
        status: "VERIFIED",
        extractionMethod: "DOCUMENT_PARSE",
        confidence: 0.99,
        observedAt: timestamp,
        reviewedBy: "test-operator",
        reviewedAt: timestamp,
      },
    ],
  });
  const buyerBrief = {
    primaryGoal: "Найти квартиру для собственного проживания",
    concerns: ["Не хочу сдавать квартиру в аренду и заниматься арендаторами"],
  };
  let receivedAngles: readonly string[] = [];
  let receivedAllowedFacts: Readonly<Record<string, string | number>> = {};
  const model: CopywriterModel = {
    async generate(input) {
      receivedAngles = input.requiredAngles;
      receivedAllowedFacts = input.allowedFacts;
      // Deliberately return an extra angle to verify the shared pipeline
      // filters model output against the passport-derived required set.
      return [
        {
          angle: "FACT_FIRST",
          title: "Квартира площадью 42,6 м²",
          description: "Площадь квартиры — 42,6 м². Лот в продаже.",
          usedFactKeys: ["areaM2", "availability"],
        },
        {
          angle: "LIFESTYLE",
          title: "Кухня 18,2 м²",
          description: "Кухня площадью 18,2 м² позволяет организовать отдельную зону для приготовления еды.",
          usedFactKeys: ["kitchenAreaM2"],
        },
        {
          angle: "INVESTMENT",
          title: "Цена квартиры 12,4 млн ₽",
          description: "Цена квартиры — 12 400 000 ₽. Сопоставьте цену с будущим арендным доходом.",
          usedFactKeys: ["priceRubles"],
        },
      ];
    },
  };
  const result = await generateNewBuildVariantsFromLatestPassport(
    { async getLatestVersion() { return version; } },
    model,
    {
      passportId: version.passportId,
      selectedLotId: "lot-1",
      constructionStage: "UNDER_CONSTRUCTION",
      buyerBrief,
    },
  );

  assert.equal(result.status, "READY_TO_GENERATE");
  assert.deepEqual(receivedAngles, ["FACT_FIRST", "LIFESTYLE"]);
  assert.equal(receivedAllowedFacts.priceRubles, 12400000, "a verified current price may be present without implying investment intent");
  assert.deepEqual(result.variants.map((variant) => variant.angle).sort(), ["FACT_FIRST", "LIFESTYLE"]);
  assert.equal(result.variants.some((variant) => variant.angle === "INVESTMENT"), false);
});

test("passport copywriter preparation uses only approved selected-lot facts and preserves evidence lineage", () => {
  const snapshot = passport();
  const version = versionFromPassport({
    ...snapshot,
    schemaVersion: "1.1",
    facts: [...snapshot.facts, {
      id: "candidate-lot-layout",
      factKey: "lot.layout",
      scope: "LOT",
      subjectId: "lot-1",
      rawValue: "Евроформат",
      normalizedValue: "Евроформат",
      sourceId: "source-1",
      evidenceId: "evidence-1",
      status: "CANDIDATE",
      extractionMethod: "DOCUMENT_PARSE",
      confidence: 0.8,
      observedAt: timestamp,
    }],
    applicability: [{
      id: "app-complex-name-lot-1",
      factId: "fact-complex-1",
      targetScope: "LOT",
      targetSubjectIds: ["lot-1"],
      evidenceId: "evidence-1",
      rationale: "Подтверждена идентичность выбранного ЖК.",
      reviewedBy: "manager-1",
      reviewedAt: timestamp,
    }, {
      id: "app-building-handover-lot-1",
      factId: "fact-building-1",
      targetScope: "LOT",
      targetSubjectIds: ["lot-1"],
      evidenceId: "evidence-1",
      rationale: "Срок сдачи указан для корпуса, в котором находится выбранная квартира.",
      reviewedBy: "manager-1",
      reviewedAt: timestamp,
    }],
  });
  const result = preparePassportNewBuildCopywriterInput({
    version,
    selectedLotId: "lot-1",
    constructionStage: "UNDER_CONSTRUCTION",
  });
  assert.equal(result.status, "READY_TO_GENERATE", JSON.stringify(result, null, 2));
  assert.ok(result.input);
  assert.equal(result.input?.passportVersion, version, "the exact immutable version selected for intake must reach copy acceptance");
  assert.deepEqual(result.input?.facts.map((fact) => fact.key).sort(), ["areaM2", "availability", "complex", "deliveryDate"]);
  const handover = result.input?.facts.find((fact) => fact.key === "deliveryDate");
  assert.equal(handover?.value, "2027-Q4");
  assert.equal(handover?.provenance.passportScope, "BUILDING");
  assert.equal(handover?.provenance.passportSubjectId, "building-1");
  assert.equal(handover?.provenance.applicabilityRelationId, "app-building-handover-lot-1");
  const area = result.input?.facts.find((fact) => fact.key === "areaM2");
  assert.equal(area?.value, 42.6);
  assert.equal(area?.provenance.passportId, "passport-1");
  assert.equal(area?.provenance.passportVersion, 3);
  assert.equal(area?.provenance.sourceRecordId, "fact-lot-1");
  assert.equal(area?.provenance.sourceReference, "https://developer.example/project/declaration.pdf");
  assert.equal(area?.provenance.evidenceReference, "page:4/table:2/row:3");
  assert.equal(area?.provenance.passportScope, "LOT");
  assert.equal(area?.provenance.passportSubjectId, "lot-1");
  const complex = result.input?.facts.find((fact) => fact.key === "complex");
  assert.equal(complex?.provenance.applicabilityRelationId, "app-complex-name-lot-1");
  assert.equal(result.input?.facts.some((fact) => fact.key === "lot.layout"), false, "candidate fact from the selected lot must never enter model context");
  assert.equal(result.input?.facts.some((fact) => fact.value === 43.1), false, "candidate fact from another lot must never leak");
});

test("passport copywriter keeps availability advisory but rejects unknown lot IDs", () => {
  const snapshot = passport();
  const unavailable = {
    ...snapshot,
    facts: snapshot.facts.map((fact) => fact.factKey === "lot.availability"
      ? { ...fact, normalizedValue: "RESERVED" }
      : fact),
  };
  const unavailableResult = preparePassportNewBuildCopywriterInput({
    version: versionFromPassport(unavailable),
    selectedLotId: "lot-1",
    constructionStage: "UNDER_CONSTRUCTION",
  });
  assert.equal(unavailableResult.status, "READY_TO_GENERATE", "availability diagnostics must not block draft preparation");

  const missingLotResult = preparePassportNewBuildCopywriterInput({
    version: versionFromPassport(snapshot),
    selectedLotId: "lot-unknown",
    constructionStage: "UNDER_CONSTRUCTION",
  });
  assert.equal(missingLotResult.status, "BLOCKED");
  assert.ok(missingLotResult.issues.some((issue) => issue.code === "selected_lot_not_found"));
});

test("passport copywriter blocks generation until the owner selects exactly one lead magnet", () => {
  const snapshot = passport();
  const version = versionFromPassport({
    ...snapshot,
    media: snapshot.media.map((media) => ({ ...media, leadMagnet: undefined })),
  });
  const result = preparePassportNewBuildCopywriterInput({
    version,
    selectedLotId: "lot-1",
    constructionStage: "UNDER_CONSTRUCTION",
  });
  assert.equal(result.status, "BLOCKED");
  assert.equal(result.input, undefined);
  assert.ok(result.issues.some((issue) => issue.code === "owner_selected_lead_magnet_required" && issue.severity === "BLOCK"));
});

test("passport copywriter preparation refuses a superseded snapshot", () => {
  const version = { ...versionFromPassport(passport()), status: "SUPERSEDED" as const };
  const result = preparePassportNewBuildCopywriterInput({
    version,
    selectedLotId: "lot-1",
    constructionStage: "UNDER_CONSTRUCTION",
  });
  assert.equal(result.status, "BLOCKED");
  assert.ok(result.issues.some((issue) => issue.code === "passport_version_superseded"));
});


test("synthetic-only lot facts remain unverified and cannot enter copy generation", () => {
  const snapshot = passport();
  const syntheticFactKeys = new Set([
    "lot.total_area",
    "lot.availability",
    "complex.name",
    "building.handover",
  ]);
  const syntheticSnapshot: PropertyPassportDraft = {
    ...snapshot,
    passportId: "passport-suv-synthetic",
    complex: { ...snapshot.complex, name: "ЖК Суворов-Сити" },
    facts: snapshot.facts.map((fact) => syntheticFactKeys.has(fact.factKey)
      ? {
          ...fact,
          rawValue: "SYNTHETIC: " + fact.rawValue,
          status: "CANDIDATE" as const,
        }
      : fact),
  };
  const result = preparePassportNewBuildCopywriterInput({
    version: versionFromPassport(syntheticSnapshot),
    selectedLotId: "lot-1",
    constructionStage: "UNDER_CONSTRUCTION",
  });

  assert.equal(result.status, "READY_TO_GENERATE");
  assert.ok(result.input);
  assert.ok(result.input!.facts.every((fact) => !String(fact.value).startsWith("SYNTHETIC:")), "unverified synthetic facts must be excluded from model context");
  assert.equal(result.issues.some((issue) => issue.code === "passport_validation_blocked"), false);
});


test("synthetic-only Suvorov-City facts stay out of runtime model context", async () => {
  const snapshot = passport();
  const syntheticFactKeys = new Set([
    "lot.total_area",
    "lot.availability",
    "complex.name",
    "building.handover",
  ]);
  const syntheticSnapshot: PropertyPassportDraft = {
    ...snapshot,
    passportId: "passport-suv-synthetic",
    complex: { ...snapshot.complex, name: "ЖК Суворов-Сити" },
    facts: snapshot.facts.map((fact) => syntheticFactKeys.has(fact.factKey)
      ? { ...fact, rawValue: "SYNTHETIC: " + fact.rawValue, status: "CANDIDATE" as const }
      : fact),
  };
  let modelCalled = false;
  let receivedSyntheticFact = false;
  const model: CopywriterModel = {
    async generate(input) {
      modelCalled = true;
      receivedSyntheticFact = Object.values(input.allowedFacts).some((value) => String(value).startsWith("SYNTHETIC:"));
      return [];
    },
  };
  const result = await generateNewBuildVariantsFromLatestPassport(
    { async getLatestVersion() { return versionFromPassport(syntheticSnapshot); } },
    model,
    {
      passportId: syntheticSnapshot.passportId,
      selectedLotId: "lot-1",
      constructionStage: "UNDER_CONSTRUCTION",
    },
  );

  assert.equal(result.status, "READY_TO_GENERATE");
  assert.equal(modelCalled, true, "the draft may still be generated from remaining verified facts");
  assert.equal(receivedSyntheticFact, false, "unverified synthetic facts must never reach the model");
});

test("passport copywriter omits angles without relevant evidence or buyer intent", async () => {
  const snapshot = passport();
  const version = versionFromPassport({
    ...snapshot,
    applicability: [{
      id: "app-complex-name-lot-1",
      factId: "fact-complex-1",
      targetScope: "LOT",
      targetSubjectIds: ["lot-1"],
      evidenceId: "evidence-1",
      rationale: "Подтверждена идентичность выбранного ЖК.",
      reviewedBy: "manager-1",
      reviewedAt: timestamp,
    }],
  });
  const model: CopywriterModel = {
    async generate() {
      return [{
        angle: "FACT_FIRST",
        title: "Квартира 42,6 м² в ЖК Пример",
        description: "Квартира площадью 42,6 м² в ЖК Пример. Напишите в чат, чтобы обсудить объект.",
        usedFactKeys: ["complex", "areaM2"],
      }];
    },
  };
  const result = await generateNewBuildVariantsFromLatestPassport(
    { async getLatestVersion() { return version; } },
    model,
    {
      passportId: version.passportId,
      selectedLotId: "lot-1",
      constructionStage: "UNDER_CONSTRUCTION",
    },
  );
  assert.equal(result.variants.length, 1);
  assert.equal(result.issues.some((issue) => issue.code === "copy_variant_set_incomplete"), false);
  assert.deepEqual(result.variants.map((variant) => variant.angle), ["FACT_FIRST"]);
  assert.notEqual(result.variants[0]?.content.complianceStatus, "BLOCKED");
});

test("passport generation keeps only buyer-relevant angles and preserves claim provenance", async () => {
  const baseSnapshot = passport();
  const snapshot: PropertyPassportDraft = {
    ...baseSnapshot,
    applicability: [{
      id: "app-complex-name-lot-1",
      factId: "fact-complex-1",
      targetScope: "LOT",
      targetSubjectIds: ["lot-1"],
      evidenceId: "evidence-1",
      rationale: "Подтверждена идентичность выбранного ЖК.",
      reviewedBy: "manager-1",
      reviewedAt: timestamp,
    }],
  };
  const model: CopywriterModel = {
    async generate(input) {
      assert.deepEqual(input.requiredAngles, ["FACT_FIRST"]);
      assert.deepEqual(input.buyerBrief, {
        audienceContext: "Покупатель работает из дома",
        primaryGoal: "Найти квартиру с отдельным рабочим местом",
        hardRequirements: ["Нужна площадь не менее 40 м²"],
        preferences: ["Важна спокойная среда"],
        concerns: ["Нужно проверить срок сдачи"],
      });
      assert.deepEqual(input.allowedFacts, {
        complex: "ЖК Пример",
        areaM2: 42.6,
        availability: "AVAILABLE",
      });
      assert.deepEqual(input.displayedCharacteristics, ["42,6 м²"]);
      return [
        {
          angle: "FACT_FIRST",
          title: "Квартира 42,6 м² в ЖК Пример",
          description: "ЖК Пример. Площадь квартиры — 42,6 м². Лот в продаже.",
          usedFactKeys: ["complex", "areaM2", "availability"],
        },
        {
          angle: "LIFESTYLE",
          title: "Лот в продаже в ЖК Пример",
          description: "ЖК Пример. Лот в продаже. Напишите в чат, чтобы обсудить условия.",
          usedFactKeys: ["complex", "availability"],
        },
        {
          angle: "INVESTMENT",
          title: "Статус лота — в продаже",
          description: "Лот в продаже.",
          usedFactKeys: ["availability"],
        },
      ];
    },
  };
  const result = await generateNewBuildVariantsFromLatestPassport(
    { async getLatestVersion() { return versionFromPassport(snapshot); } },
    model,
    {
      passportId: snapshot.passportId,
      selectedLotId: "lot-1",
      constructionStage: "UNDER_CONSTRUCTION",
      buyerBrief: {
        audienceContext: "Покупатель работает из дома",
        primaryGoal: "Найти квартиру с отдельным рабочим местом",
        hardRequirements: ["Нужна площадь не менее 40 м²"],
        preferences: ["Важна спокойная среда"],
        concerns: ["Нужно проверить срок сдачи"],
      },
    },
  );

  assert.equal(result.status, "READY_TO_GENERATE", JSON.stringify(result.issues));
  assert.equal(result.variants.length, 1);
  assert.deepEqual(result.variants.map((variant) => variant.angle), ["FACT_FIRST"]);
  assert.deepEqual(
    result.variants.map((variant) => variant.critique.intelligence.characteristicsOverlap.status),
    ["REVIEW"],
  );
  const areaClaim = result.variants[0]?.content.claims.find((claim) => claim.claim === "areaM2=42.6");
  assert.equal(areaClaim?.provenance.sourceRecordId, "fact-lot-1");
  assert.equal(areaClaim?.provenance.passportId, "passport-1");
  assert.equal(areaClaim?.provenance.passportVersion, 3);
  assert.equal(areaClaim?.provenance.evidenceReference, "page:4/table:2/row:3");
  assert.equal(areaClaim?.provenance.passportSubjectId, "lot-1");
});


test("synthetic Buyer Brief comparison forwards two distinct buyer scenarios with identical approved facts", async () => {
  const snapshot = passport();
  const version = versionFromPassport({
    ...snapshot,
    applicability: [{
      id: "app-complex-name-lot-1",
      factId: "fact-complex-1",
      targetScope: "LOT",
      targetSubjectIds: ["lot-1"],
      evidenceId: "evidence-1",
      rationale: "Synthetic test fixture: complex identity is explicitly linked to the selected lot.",
      reviewedBy: "test-operator",
      reviewedAt: timestamp,
    }],
  });
  const observed: Array<{
    buyerBrief: unknown;
    allowedFacts: unknown;
  }> = [];
  const model: CopywriterModel = {
    async generate(input) {
      observed.push({
        buyerBrief: input.buyerBrief,
        allowedFacts: input.allowedFacts,
      });
      const firstHomeScenario = input.buyerBrief?.primaryGoal?.includes("первого самостоятельного жилья") ?? false;
      const buyerFraming = firstHomeScenario
        ? "Для первой самостоятельной квартиры"
        : "При переезде из более просторного жилья";
      return [
        {
          angle: "FACT_FIRST",
          title: "Квартира 42,6 м² в ЖК Пример",
          description: `${buyerFraming}: ЖК Пример, площадь квартиры — 42,6 м². Лот в продаже.`,
          usedFactKeys: ["complex", "areaM2", "availability"],
        },
        {
          angle: "LIFESTYLE",
          title: "Квартира 42,6 м² в ЖК Пример",
          description: `${buyerFraming.toLowerCase()} можно оценить планируемое использование площади 42,6 м²; подтверждённый статус лота — в продаже.`,
          usedFactKeys: ["complex", "areaM2", "availability"],
        },
        {
          angle: "INVESTMENT",
          title: "Лот 42,6 м² в ЖК Пример",
          description: `Сравнивая варианты ${buyerFraming.toLowerCase()}, можно опираться на подтверждённые параметры: 42,6 м², ЖК Пример, статус — в продаже.`,
          usedFactKeys: ["complex", "areaM2", "availability"],
        },
      ];
    },
  };
  const briefs = [
    {
      audienceContext: "Покупатель приобретает первую квартиру и работает из дома.",
      primaryGoal: "Понять, подходит ли площадь для первого самостоятельного жилья.",
      hardRequirements: ["Площадь не менее 40 м²", "Лот должен быть в продаже"],
      preferences: ["Нужно пространство для рабочего места"],
      concerns: ["Не хочется переплачивать за лишние метры"],
    },
    {
      audienceContext: "Покупатель переезжает из более просторной квартиры и хочет сократить площадь.",
      primaryGoal: "Найти компактный вариант без потери базовой функциональности.",
      hardRequirements: ["Площадь не более 45 м²", "Лот должен быть в продаже"],
      preferences: ["Важна простота выбора"],
      concerns: ["Не хочется выбирать слишком маленькую квартиру"],
    },
  ] as const;

  const results = [];
  for (const buyerBrief of briefs) {
    results.push(await generateNewBuildVariantsFromLatestPassport(
      { async getLatestVersion() { return version; } },
      model,
      {
        passportId: version.passportId,
        selectedLotId: "lot-1",
        constructionStage: "UNDER_CONSTRUCTION",
        buyerBrief,
      },
    ));
  }

  assert.equal(results.every((result) => result.status === "READY_TO_GENERATE"), true);
  assert.deepEqual(results.map((result) => result.variants.length), [1, 1]);
  assert.equal(observed.length, 2);
  assert.deepEqual(observed.map((entry) => entry.buyerBrief), briefs);
  assert.notDeepEqual(observed[0]?.buyerBrief, observed[1]?.buyerBrief);
  assert.deepEqual(observed[0]?.allowedFacts, {
    complex: "ЖК Пример",
    areaM2: 42.6,
    availability: "AVAILABLE",
  });
  assert.deepEqual(observed[1]?.allowedFacts, observed[0]?.allowedFacts);
  const generatedDescriptions = results.map((result) =>
    result.variants.map((variant) => variant.content.description).join("\\n"),
  );
  assert.notEqual(generatedDescriptions[0], generatedDescriptions[1], "different buyer briefs must produce different editorial framing");
  assert.match(generatedDescriptions[0]!, /первой самостоятельной квартиры/i);
  assert.match(generatedDescriptions[1]!, /переезде из более просторного жилья/i);
  for (const result of results) {
    for (const variant of result.variants) {
      assert.deepEqual(
        variant.content.claims.map((claim) => claim.claim).sort(),
        ["areaM2=42.6", "availability=AVAILABLE", "complex=ЖК Пример"].sort(),
      );
      assert.equal(variant.content.claims.some((claim) => /рабочее место|цена|стоимость|45 м²|40 м²/.test(claim.claim)), false);
    }
  }
});


test("LIVE ACCEPTANCE: compare three synthetic Buyer Briefs through the existing OpenAI passport generator", {
  skip: !process.env.OPENAI_API_KEY,
}, async () => {
  const snapshot = passport();
  const version = versionFromPassport({
    ...snapshot,
    applicability: [{
      id: "app-complex-name-lot-1",
      factId: "fact-complex-1",
      targetScope: "LOT",
      targetSubjectIds: ["lot-1"],
      evidenceId: "evidence-1",
      rationale: "Synthetic-only acceptance fixture: ЖК identity is linked to the selected lot.",
      reviewedBy: "synthetic-acceptance-run",
      reviewedAt: timestamp,
    }],
  });
  const briefs = [
    {
      audienceContext: "Покупатель приобретает первую квартиру и работает из дома.",
      primaryGoal: "Оценить, подходит ли квартира для первого самостоятельного жилья.",
      hardRequirements: ["Площадь не менее 40 м²", "Лот должен быть в продаже"],
      preferences: ["Нужно место для рабочего стола"],
      concerns: ["Не хочется переплачивать за лишние метры"],
    },
    {
      audienceContext: "Покупатель переезжает из более просторной квартиры и сокращает площадь.",
      primaryGoal: "Найти компактный вариант без потери базовой функциональности.",
      hardRequirements: ["Площадь не более 45 м²", "Лот должен быть в продаже"],
      preferences: ["Важна простота выбора"],
      concerns: ["Не хочется выбрать слишком маленькую квартиру"],
    },
    {
      audienceContext: "Семья с ребёнком переезжает из однокомнатной квартиры и рассматривает новостройку.",
      primaryGoal: "Понять, позволяет ли конкретная квартира разделить личное пространство членов семьи.",
      hardRequirements: ["Нужны отдельные спальные зоны", "Лот должен быть в продаже"],
      preferences: ["Важно место для хранения"],
      concerns: ["В исходных материалах пока недостаточно сведений о планировке"],
    },
  ] as const;

  const apiModel = new OpenAICopywriterModel(
    process.env.OPENAI_API_KEY!,
    process.env.OPENAI_MODEL ?? "gpt-4.1-mini",
    60000,
  );
  const observed: Array<{ buyerBrief: unknown; allowedFacts: unknown }> = [];
  const model: CopywriterModel = {
    async generate(input) {
      observed.push({ buyerBrief: input.buyerBrief, allowedFacts: input.allowedFacts });
      return apiModel.generate(input);
    },
  };

  const results = [];
  for (const buyerBrief of briefs) {
    results.push(await generateNewBuildVariantsFromLatestPassport(
      { async getLatestVersion() { return version; } },
      model,
      {
        passportId: version.passportId,
        selectedLotId: "lot-1",
        constructionStage: "UNDER_CONSTRUCTION",
        buyerBrief,
      },
    ));
  }

  assert.equal(results.every((result) => result.status === "READY_TO_GENERATE"), true);
  assert.equal(results.every((result) => result.variants.length > 0), true);
  assert.equal(observed.length, 3);
  assert.deepEqual(observed.map((entry) => entry.buyerBrief), briefs);
  assert.deepEqual(observed[0]?.allowedFacts, {
    complex: "ЖК Пример",
    areaM2: 42.6,
    availability: "AVAILABLE",
  });
  assert.deepEqual(observed[1]?.allowedFacts, observed[0]?.allowedFacts);
  assert.deepEqual(observed[2]?.allowedFacts, observed[0]?.allowedFacts);

  const summaries = results.map((result) => ({
    variants: result.variants.map((variant) => ({
      angle: variant.angle,
      title: variant.content.title,
      description: variant.content.description,
      claims: variant.content.claims.map((claim) => claim.claim),
      complianceStatus: variant.content.complianceStatus,
      acceptance: variant.newBuildAcceptance
        ? {
            status: variant.newBuildAcceptance.status,
            score: variant.newBuildAcceptance.score,
            hardBlockers: variant.newBuildAcceptance.hardBlockers,
          }
        : undefined,
    })),
  }));
  const scenarioTexts = summaries.map((summary) =>
    summary.variants.map((variant) => variant.description).join("\\n"),
  );
  const comparison = {
    sameApprovedFacts: true,
    buyerBriefsDiffer: new Set(briefs.map((brief) => brief.primaryGoal)).size === 3,
    generatedTextDiffers: new Set(scenarioTexts).size === 3,
    scenarios: summaries,
  };
  console.log("BUYER_BRIEF_LIVE_ACCEPTANCE_RESULT=" + JSON.stringify(comparison));
  assert.equal(comparison.buyerBriefsDiffer, true, "three buyer briefs must represent distinct buyer tasks");
  assert.equal(comparison.generatedTextDiffers, true, "each buyer task should receive distinct editorial framing");

  for (const result of results) {
    for (const variant of result.variants) {
      assert.equal(
        variant.content.claims.some((claim) => /рабочее место|рабочий стол|лоджи[яи]|шумоизоляц|школ[аы]|вид на|паркинг|ремонт|отделк[аи]/i.test(claim.claim)),
        false,
        "unsupported amenities or characteristics must not enter the claim ledger",
      );
    }
  }
});


test("passport copywriter passes verified lot characteristics to description overlap review", () => {
  const displayed = buildDisplayedCharacteristics([
    { key: "rooms", value: 1 },
    { key: "areaM2", value: 33.2 },
    { key: "floor", value: 22 },
    { key: "floorsTotal", value: 24 },
    { key: "priceRubles", value: 6490000 },
    { key: "finishComposition", value: "Предчистовая отделка" },
  ]);

  assert.deepEqual(displayed, [
    "1-комнатная",
    "33,2 м²",
    "22 этаж",
    "24 этажей",
    "6 490 000 ₽",
    "Предчистовая отделка",
  ]);
});


test("explicitly owner-selected presentation reaches the copywriter without a separate approval workflow", async () => {
  const base = passport();
  const version = {
    ...versionFromPassport({
      ...base,
      schemaVersion: "1.1",
      sources: [...base.sources, {
        id: "source-operator-upload",
        kind: "OPERATOR" as const,
        authority: "OPERATOR_CONFIRMATION" as const,
        evidenceClass: "E" as const,
        title: "Загрузка готовой презентации оператором",
        accessStatus: "ALLOWED" as const,
        registeredAt: timestamp,
      }],
      artifacts: [...base.artifacts, {
        id: "artifact-lead-magnet",
        sourceId: "source-operator-upload",
        storageRef: "artifact:artifact-lead-magnet",
        mediaType: "application/pdf",
        sha256: "b".repeat(64),
        byteSize: 2048,
        capturedAt: timestamp,
      }],
      media: [{
        id: "media-lead-magnet",
        subjectScope: "COMPLEX" as const,
        subjectId: "complex-1",
        kind: "PRESENTATION" as const,
        sourceId: "source-operator-upload",
        artifactId: "artifact-lead-magnet",
        rightsStatus: "UNKNOWN" as const,
        displayLabel: "Презентация ЖК с планировками",
        leadMagnet: {
          deliverableSummary: "Готовая презентация с планировками и условиями покупки",
          primary: true,
        },
      }],
      applicability: [{
        id: "app-complex-name-lot-1",
        factId: "fact-complex-1",
        targetScope: "LOT" as const,
        targetSubjectIds: ["lot-1"],
        evidenceId: "evidence-1",
        rationale: "Подтверждена идентичность выбранного ЖК.",
        reviewedBy: "manager-1",
        reviewedAt: timestamp,
      }],
    }),
    status: "DRAFT" as const,
  } satisfies PropertyPassportVersion;

  let observedLeadMagnets: readonly ReadyLeadMagnet[] | undefined;
  const model: CopywriterModel = {
    async generate(input) {
      observedLeadMagnets = input.leadMagnetAssets;
      return [
        { angle: "FACT_FIRST", title: "Квартира 42,6 м² в ЖК Пример", description: "ЖК Пример. Площадь — 42,6 м². Лот в продаже.", usedFactKeys: ["complex", "areaM2", "availability"] },
        { angle: "LIFESTYLE", title: "Лот в ЖК Пример", description: "ЖК Пример. Лот в продаже.", usedFactKeys: ["complex", "availability"] },
        { angle: "INVESTMENT", title: "Квартира в ЖК Пример", description: "Подтверждённый статус — в продаже.", usedFactKeys: ["availability"] },
      ];
    },
  };

  const result = await generateNewBuildVariantsFromLatestPassport(
    { async getLatestVersion() { return version; } },
    model,
    { passportId: version.passportId, selectedLotId: "lot-1", constructionStage: "UNDER_CONSTRUCTION" },
  );

  if (result.status !== "READY_TO_GENERATE") {
    assert.fail(`Passport intake blocked: ${JSON.stringify(result, null, 2)}`);
  }
  assert.equal(result.variants.length, 1, "unsupported lifestyle/investment angles are not fabricated");
  assert.deepEqual(result.variants.map((variant) => variant.angle), ["FACT_FIRST"]);
  assert.equal(observedLeadMagnets?.length, 1);
  const observed = observedLeadMagnets?.[0];
  assert.ok(observed);
  assert.equal(observed.kind, "PRESENTATION");
  assert.equal(observed.title, "Презентация ЖК с планировками");
  assert.equal(observed.deliverySla, undefined, "delivery timing is optional");
  assert.equal("operationalEvidence" in observed, false, "internal asset evidence must not be sent to the language model");

  const firstVariant = result.variants[0];
  assert.ok(firstVariant, "copywriter must return the first requested variant");
  const attestation = firstVariant.content.generator?.leadMagnetAttestations?.[0] as unknown as {
    operationalEvidence?: {
      passportVersionId?: string;
      passportArtifactId?: string;
      approvedBy?: string;
      ownerId?: string;
    };
  } | undefined;
  assert.ok(attestation, "generated copy must retain the ready lead-magnet attestation");
  const operationalEvidence = attestation.operationalEvidence;
  assert.equal(operationalEvidence?.passportVersionId, version.id);
  assert.equal(operationalEvidence?.passportArtifactId, "artifact-lead-magnet");
  assert.equal(operationalEvidence?.approvedBy, undefined, "a separate manager approval is not required");
  assert.equal(operationalEvidence?.ownerId, undefined, "no separate delivery owner record is required");
});

test("passport copywriter deduplicates identical aliases for the same output field", () => {
  const snapshot = passport();
  const version = versionFromPassport({
    ...snapshot,
    schemaVersion: "1.1",
    facts: [...snapshot.facts, {
      id: "fact-area-alias-same-value",
      factKey: "areaM2",
      scope: "LOT",
      subjectId: "lot-1",
      rawValue: "42,6 м²",
      normalizedValue: 42.6,
      unit: "m²",
      sourceId: "source-1",
      evidenceId: "evidence-1",
      status: "VERIFIED",
      extractionMethod: "MANUAL",
      confidence: 1,
      observedAt: timestamp,
      reviewedBy: "manager-1",
      reviewedAt: timestamp,
    }],
  });

  const result = preparePassportNewBuildCopywriterInput({
    version,
    selectedLotId: "lot-1",
    constructionStage: "UNDER_CONSTRUCTION",
  });

  assert.equal(result.status, "READY_TO_GENERATE");
  assert.equal(result.input?.facts.filter((fact) => fact.key === "areaM2").length, 1);
  assert.equal(result.issues.some((issue) => issue.code === "passport_copywriter_fact_key_collision"), false);
});

test("passport copywriter blocks ambiguous aliases for the same output field", () => {
  const snapshot = passport();
  const version = versionFromPassport({
    ...snapshot,
    schemaVersion: "1.1",
    facts: [...snapshot.facts, {
      id: "fact-area-alias",
      factKey: "areaM2",
      scope: "LOT",
      subjectId: "lot-1",
      rawValue: "51,2 м²",
      normalizedValue: 51.2,
      unit: "m²",
      sourceId: "source-1",
      evidenceId: "evidence-1",
      status: "VERIFIED",
      extractionMethod: "MANUAL",
      confidence: 1,
      observedAt: timestamp,
      reviewedBy: "manager-1",
      reviewedAt: timestamp,
    }],
  });

  const result = preparePassportNewBuildCopywriterInput({
    version,
    selectedLotId: "lot-1",
    constructionStage: "UNDER_CONSTRUCTION",
  });

  assert.equal(result.status, "BLOCKED");
  assert.equal(result.input, undefined);
  assert.ok(result.issues.some((issue) =>
    issue.code === "passport_copywriter_fact_key_collision" && issue.severity === "BLOCK",
  ));
});


test("passport copywriter marketing profile uses only verified facts applicable to the selected lot", () => {
  const snapshot = passport();
  const version = versionFromPassport({
    ...snapshot,
    facts: [...snapshot.facts,
      { id: "fact-complex-courtyard", factKey: "complex.courtyard", scope: "COMPLEX", subjectId: "complex-1", rawValue: "Закрытый двор без машин с озеленением", normalizedValue: "Закрытый двор без машин с озеленением", sourceId: "source-1", evidenceId: "evidence-1", status: "VERIFIED", extractionMethod: "MANUAL", confidence: 1, observedAt: timestamp, reviewedBy: "manager-1", reviewedAt: timestamp },
      { id: "fact-candidate-courtyard", factKey: "complex.courtyard", scope: "COMPLEX", subjectId: "complex-1", rawValue: "Во дворе есть фонтан", normalizedValue: "Во дворе есть фонтан", sourceId: "source-1", evidenceId: "evidence-1", status: "CANDIDATE", extractionMethod: "STRUCTURED_DATA", confidence: 0.8, observedAt: timestamp },
      { id: "fact-unlinked-building-elevator", factKey: "building.elevator", scope: "BUILDING", subjectId: "building-1", rawValue: "Два лифта", normalizedValue: "Два лифта", sourceId: "source-1", evidenceId: "evidence-1", status: "VERIFIED", extractionMethod: "MANUAL", confidence: 1, observedAt: timestamp, reviewedBy: "manager-1", reviewedAt: timestamp },
      { id: "fact-other-lot-layout", factKey: "lot.layout", scope: "LOT", subjectId: "lot-2", rawValue: "Планировка другого лота", normalizedValue: "Планировка другого лота", sourceId: "source-1", evidenceId: "evidence-1", status: "VERIFIED", extractionMethod: "MANUAL", confidence: 1, observedAt: timestamp, reviewedBy: "manager-1", reviewedAt: timestamp },
    ],
    applicability: [{
      id: "applicability-complex-courtyard-lot-1",
      factId: "fact-complex-courtyard",
      targetScope: "LOT",
      targetSubjectIds: ["lot-1"],
      evidenceId: "evidence-1",
      rationale: "Факт прямо относится ко всему комплексу и применим к выбранному лоту.",
      reviewedBy: "manager-1",
      reviewedAt: timestamp,
    }, {
      id: "applicability-candidate-courtyard-lot-1",
      factId: "fact-candidate-courtyard",
      targetScope: "LOT",
      targetSubjectIds: ["lot-1"],
      evidenceId: "evidence-1",
      rationale: "Кандидат относится ко всему комплексу, но не подтверждён.",
      reviewedBy: "manager-1",
      reviewedAt: timestamp,
    }],
  });
  const result = preparePassportNewBuildCopywriterInput({ version, selectedLotId: "lot-1", constructionStage: "UNDER_CONSTRUCTION" });
  assert.equal(result.status, "READY_TO_GENERATE");
  assert.equal(result.input?.marketingProfile?.passportId, version.passportId);
  assert.equal(result.input?.marketingProfile?.passportVersion, version.version);
  const profileFactIds = result.input?.marketingProfile?.characteristics.map((item) => item.sourceFactId) ?? [];
  assert.ok(profileFactIds.includes("fact-complex-courtyard"));
  assert.ok(profileFactIds.includes("fact-lot-1"));
  assert.equal(profileFactIds.includes("fact-candidate-courtyard"), false, "candidate facts must not re-enter through marketing context");
  assert.equal(profileFactIds.includes("fact-unlinked-building-elevator"), false, "building facts need an explicit applicability relation");
  assert.equal(profileFactIds.includes("fact-other-lot-layout"), false, "other-lot facts must remain isolated");
});


test("passport copywriter turns applicable named walking destinations into buyer-specific marketing context", () => {
  const snapshot = passport();
  const version = versionFromPassport({
    ...snapshot,
    schemaVersion: "1.1",
    facts: [...snapshot.facts, {
      id: "fact-complex-park",
      factKey: "complex.park",
      scope: "COMPLEX",
      subjectId: "complex-1",
      rawValue: "Парк Победы — 8 минут пешком",
      normalizedValue: "Парк Победы — 8 минут пешком",
      sourceId: "source-1",
      evidenceId: "evidence-1",
      status: "VERIFIED",
      extractionMethod: "MANUAL",
      confidence: 1,
      observedAt: timestamp,
      reviewedBy: "manager-1",
      reviewedAt: timestamp,
    }],
    applicability: [{
      id: "applicability-park-lot-1",
      factId: "fact-complex-park",
      targetScope: "LOT",
      targetSubjectIds: ["lot-1"],
      evidenceId: "evidence-1",
      rationale: "Маршрут к парку относится к локации выбранного жилого комплекса.",
      reviewedBy: "manager-1",
      reviewedAt: timestamp,
    }],
  });

  const result = preparePassportNewBuildCopywriterInput({
    version,
    selectedLotId: "lot-1",
    constructionStage: "UNDER_CONSTRUCTION",
  });

  assert.equal(result.status, "READY_TO_GENERATE", JSON.stringify(result.issues));
  assert.equal(result.input?.facts.find((fact) => fact.key === "complex.park")?.value, "Парк Победы — 8 минут пешком");
  const destination = result.input?.marketingProfile?.nearbyDestinations.find((item) => item.id === "passport-destination-fact-complex-park");
  assert.deepEqual(destination, {
    id: "passport-destination-fact-complex-park",
    name: "Парк Победы",
    category: "PARK",
    walkingMinutes: 8,
    routeBasis: "OWNER_SUPPLIED",
    sourceFactIds: ["fact-complex-park"],
  });
  assert.ok(result.input?.marketingProfile?.advantages.some((item) =>
    item.title === "Парк Победы — примерно 8 мин пешком" &&
    item.supportingFactIds?.includes("fact-complex-park"),
  ));
  assert.equal(result.issues.some((issue) => issue.code === "passport_fact_key_not_mapped"), false);
});


test("passport copywriter does not reinterpret an unspecified travel time as walking time", () => {
  const snapshot = passport();
  const version = versionFromPassport({
    ...snapshot,
    schemaVersion: "1.1",
    facts: [...snapshot.facts, {
      id: "fact-complex-park-no-route",
      factKey: "complex.park",
      scope: "COMPLEX",
      subjectId: "complex-1",
      rawValue: "Парк Победы — 8 минут",
      normalizedValue: "Парк Победы — 8 минут",
      sourceId: "source-1",
      evidenceId: "evidence-1",
      status: "VERIFIED",
      extractionMethod: "MANUAL",
      confidence: 1,
      observedAt: timestamp,
      reviewedBy: "manager-1",
      reviewedAt: timestamp,
    }],
    applicability: [{
      id: "applicability-park-no-route-lot-1",
      factId: "fact-complex-park-no-route",
      targetScope: "LOT",
      targetSubjectIds: ["lot-1"],
      evidenceId: "evidence-1",
      rationale: "Факт относится к локации выбранного жилого комплекса.",
      reviewedBy: "manager-1",
      reviewedAt: timestamp,
    }],
  });

  const result = preparePassportNewBuildCopywriterInput({
    version,
    selectedLotId: "lot-1",
    constructionStage: "UNDER_CONSTRUCTION",
  });

  const destination = result.input?.marketingProfile?.nearbyDestinations.find((item) => item.id === "passport-destination-fact-complex-park-no-route");
  assert.equal(destination?.walkingMinutes, undefined);
  assert.equal(result.input?.marketingProfile?.advantages.some((item) => item.id === "destination-passport-destination-fact-complex-park-no-route"), false);
  assert.ok(result.input?.marketingProfile?.diagnostics.some((item) => item.code === "nearby_destination_missing_or_invalid_walk_metric"));
});


test("offline passport-to-single-lot pipeline carries owner offer, broker and narrative layers through critique and acceptance", async () => {
  const snapshot = passport();
  const version = versionFromPassport({
    ...snapshot,
    schemaVersion: "1.1",
    facts: [...snapshot.facts,
      {
        id: "fact-complex-courtyard",
        factKey: "complex.courtyard",
        scope: "COMPLEX",
        subjectId: "complex-1",
        rawValue: "Двор без машин",
        normalizedValue: "Двор без машин",
        sourceId: "source-1",
        evidenceId: "evidence-1",
        status: "VERIFIED",
        extractionMethod: "DOCUMENT_PARSE",
        confidence: 0.99,
        observedAt: timestamp,
        reviewedBy: "manager-1",
        reviewedAt: timestamp,
      },
      {
        id: "fact-complex-park",
        factKey: "complex.park",
        scope: "COMPLEX",
        subjectId: "complex-1",
        rawValue: "Парк Победы — 8 минут пешком",
        normalizedValue: "Парк Победы — 8 минут пешком",
        sourceId: "source-1",
        evidenceId: "evidence-1",
        status: "VERIFIED",
        extractionMethod: "MANUAL",
        confidence: 1,
        observedAt: timestamp,
        reviewedBy: "manager-1",
        reviewedAt: timestamp,
      },
    ],
    applicability: [
      {
        id: "applicability-courtyard-lot-1",
        factId: "fact-complex-courtyard",
        targetScope: "LOT",
        targetSubjectIds: ["lot-1"],
        evidenceId: "evidence-1",
        rationale: "Двор относится ко всему проекту и выбранному корпусу.",
        reviewedBy: "manager-1",
        reviewedAt: timestamp,
      },
      {
        id: "applicability-park-lot-1",
        factId: "fact-complex-park",
        targetScope: "LOT",
        targetSubjectIds: ["lot-1"],
        evidenceId: "evidence-1",
        rationale: "Маршрут к парку относится к локации выбранного жилого комплекса.",
        reviewedBy: "manager-1",
        reviewedAt: timestamp,
      },
    ],
    media: [...snapshot.media, {
      id: "media-selected-presentation",
      subjectScope: "LOT",
      subjectId: "lot-1",
      kind: "PRESENTATION",
      sourceId: "source-1",
      artifactId: "artifact-1",
      rightsStatus: "CONFIRMED",
      displayLabel: "Презентация ЖК",
      leadMagnet: {
        deliverableSummary: "презентацию с планировками и условиями покупки",
        primary: true,
        ownerId: "manager-1",
        approvalStatus: "APPROVED",
        approvedBy: "manager-1",
        approvedAt: timestamp,
        deliveryChannels: ["AVITO_CHAT"],
      },
    }],
  });
  const brokerPersona = {
    fullName: "Анна Смирнова",
    role: "персональный брокер",
    responsibility: "сопровождение сделки",
  };
  let received: Parameters<CopywriterModel["generate"]>[0] | undefined;
  const model: CopywriterModel = {
    async generate(input) {
      received = input;
      return (input.requiredAngles ?? ["FACT_FIRST"]).map((angle) => ({
        angle,
        title: "42,6 м² и двор без машин",
        description: "Квартира площадью 42,6 м². Двор без машин. Парк Победы — 8 минут пешком. За сопровождение сделки отвечает Анна Смирнова, персональный брокер. Напишите в чат Авито «ПРЕЗЕНТАЦИЯ» — отправлю «Презентация ЖК»: презентацию с планировками и условиями покупки.",
        usedFactKeys: ["areaM2", "complex.courtyard", "complex.park"],
        strategyMap: {
          buyerNeed: "Оценить квартиру и окружение проекта",
          primaryArgument: "Двор без машин и конкретный парк рядом с проектом",
          supportingFactKeys: ["areaM2", "complex.courtyard", "complex.park"],
          objectionAddressed: null,
          narrativeLogic: "Сначала факты квартиры и дома, затем конкретная точка локации и персональное предложение",
        },
      }));
    },
  };
  const result = await generateNewBuildVariantsFromLatestPassport(
    { async getLatestVersion(passportId) { assert.equal(passportId, version.passportId); return version; } },
    model,
    {
      passportId: version.passportId,
      selectedLotId: "lot-1",
      constructionStage: "UNDER_CONSTRUCTION",
      buyerBrief: {
        audienceContext: "Пара, выбирающая квартиру для собственного проживания",
        primaryGoal: "Оценить квартиру и повседневное окружение проекта",
      },
      brokerPersona,
    },
  );

  assert.equal(result.status, "READY_TO_GENERATE");
  assert.ok(result.variants.length > 0);
  assert.equal(received?.brokerPersona?.fullName, "Анна Смирнова");
  assert.equal(received?.leadMagnetAssets?.length, 1);
  assert.equal(received?.leadMagnetAssets?.[0]?.title, "Презентация ЖК");
  assert.ok(received?.marketingProfile?.nearbyDestinations.some((item) => item.name === "Парк Победы" && item.walkingMinutes === 8));
  for (const variant of result.variants) {
    const issueCodes = variant.critique.issues.map((issue) => issue.code);
    assert.equal(issueCodes.includes("narrative_complex_layer_missing"), false);
    assert.equal(issueCodes.includes("narrative_location_layer_missing"), false);
    assert.equal(variant.newBuildAcceptance?.checks.find((check) => check.id === "C3_PERSONAL_BROKER")?.passed, true);
    assert.equal(variant.newBuildAcceptance?.checks.find((check) => check.id === "L1_READY_LEAD_MAGNET")?.passed, true);
    assert.equal(variant.newBuildAcceptance?.checks.find((check) => check.id === "L2_VALUE_AND_SLA")?.passed, true);
  }
});


test("passport copywriter extracts destination names from natural walking-time phrases", () => {
  const snapshot = passport();
  const version = versionFromPassport({
    ...snapshot,
    schemaVersion: "1.1",
    facts: [...snapshot.facts, {
      id: "fact-complex-park-natural",
      factKey: "complex.park",
      scope: "COMPLEX",
      subjectId: "complex-1",
      rawValue: "Парк Победы находится в 8 минутах ходьбы",
      normalizedValue: "Парк Победы находится в 8 минутах ходьбы",
      sourceId: "source-1",
      evidenceId: "evidence-1",
      status: "VERIFIED",
      extractionMethod: "MANUAL",
      confidence: 1,
      observedAt: timestamp,
      reviewedBy: "manager-1",
      reviewedAt: timestamp,
    }],
    applicability: [{
      id: "applicability-park-natural-lot-1",
      factId: "fact-complex-park-natural",
      targetScope: "LOT",
      targetSubjectIds: ["lot-1"],
      evidenceId: "evidence-1",
      rationale: "Факт относится к локации выбранного жилого комплекса.",
      reviewedBy: "manager-1",
      reviewedAt: timestamp,
    }],
  });

  const result = preparePassportNewBuildCopywriterInput({
    version,
    selectedLotId: "lot-1",
    constructionStage: "UNDER_CONSTRUCTION",
  });
  const destination = result.input?.marketingProfile?.nearbyDestinations.find(
    (item) => item.id === "passport-destination-fact-complex-park-natural",
  );

  assert.equal(destination?.name, "Парк Победы");
  assert.equal(destination?.walkingMinutes, 8);
  assert.ok(result.input?.marketingProfile?.advantages.some((item) =>
    item.title === "Парк Победы — примерно 8 мин пешком",
  ));
});
