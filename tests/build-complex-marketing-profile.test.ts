import assert from "node:assert/strict";
import test from "node:test";
import { buildComplexMarketingProfile } from "../src/application/property/build-complex-marketing-profile.js";
import type { PropertyPassportDraft } from "../src/domain/property-passport.js";

const timestamp = "2026-12-20T09:00:00.000Z";

function passport(): PropertyPassportDraft {
  return {
    schemaVersion: "1.0",
    passportId: "passport-test",
    createdAt: timestamp,
    complex: { id: "complex-1", name: "ЖК Сосновый", city: "Воронеж" },
    buildings: [{ id: "building-1", complexId: "complex-1", name: "Корпус 1" }],
    lots: [],
    sources: [{
      id: "source-owner",
      kind: "OPERATOR",
      authority: "OPERATOR_CONFIRMATION",
      evidenceClass: "A",
      title: "Материалы владельца",
      accessStatus: "ALLOWED",
      registeredAt: timestamp,
    }],
    artifacts: [],
    evidence: [
      { id: "evidence-1", sourceId: "source-owner", locatorKind: "MANUAL_CONFIRMATION", locator: "owner-input:1", excerpt: "Двор без машин" },
      { id: "evidence-2", sourceId: "source-owner", locatorKind: "MANUAL_CONFIRMATION", locator: "owner-input:2", excerpt: "Школа в 6 минутах пешком" },
      { id: "evidence-3", sourceId: "source-owner", locatorKind: "MANUAL_CONFIRMATION", locator: "owner-input:3", excerpt: "Парк в 8 минутах пешком" },
    ],
    facts: [
      {
        id: "fact-courtyard", factKey: "complex.courtyard", scope: "COMPLEX", subjectId: "complex-1",
        rawValue: "Закрытый двор без машин с озеленением", normalizedValue: "Закрытый двор без машин с озеленением",
        sourceId: "source-owner", evidenceId: "evidence-1", status: "OPERATOR_CONFIRMED",
        extractionMethod: "MANUAL", confidence: 1, observedAt: timestamp, reviewedBy: "owner", reviewedAt: timestamp,
      },
      {
        id: "fact-school", factKey: "complex.school", scope: "COMPLEX", subjectId: "complex-1",
        rawValue: "Школа", normalizedValue: "Школа в 6 минутах пешком",
        sourceId: "source-owner", evidenceId: "evidence-2", status: "CANDIDATE",
        extractionMethod: "MANUAL", confidence: 1, observedAt: timestamp,
      },
      {
        id: "fact-price", factKey: "lot.price", scope: "LOT", subjectId: "lot-1",
        rawValue: 7000000, normalizedValue: 7000000,
        sourceId: "source-owner", evidenceId: "evidence-1", status: "REJECTED",
        extractionMethod: "MANUAL", confidence: 1, observedAt: timestamp,
      },
    ],
    media: [],
  };
}

test("builds a marketing profile from supplied passport facts without re-auditing candidate inputs", () => {
  const profile = buildComplexMarketingProfile(passport(), {
    nearbyDestinations: [{
      id: "park-1", name: "Парк Победы", category: "PARK",
      walkingMinutes: 8, routeBasis: "OWNER_SUPPLIED", sourceFactIds: ["fact-school"],
    }],
  });

  assert.equal(profile.passportId, "passport-test");
  assert.equal(profile.complexName, "ЖК Сосновый");
  assert.equal(profile.characteristics.length, 2);
  assert.ok(profile.characteristics.some((item) => item.sourceFactId === "fact-school"));
  assert.equal(profile.characteristics.some((item) => item.sourceFactId === "fact-price"), false);
  assert.ok(profile.advantages.some((item) => item.title === "Более комфортное внутреннее пространство"));
  assert.ok(profile.advantages.some((item) => item.title === "Зелёная зона в пешей доступности"));
  assert.ok(profile.positioning.some((item) => item.audience === "FAMILY_WITH_CHILDREN"));
  assert.ok(profile.uspHypotheses.length > 0);
});

test("does not merge identical advantages across complex and building scopes", () => {
  const input = passport();
  const buildingCourtyard = {
    ...input.facts[0]!,
    id: "fact-building-courtyard",
    factKey: "building.courtyard",
    scope: "BUILDING" as const,
    subjectId: "building-1",
  };
  const profile = buildComplexMarketingProfile({
    ...input,
    facts: [...input.facts.slice(0, 1), buildingCourtyard],
  });

  const courtyardAdvantages = profile.advantages.filter(
    (item) => item.title === "Более комфортное внутреннее пространство",
  );
  assert.equal(courtyardAdvantages.length, 2);
  assert.deepEqual(
    courtyardAdvantages.map((item) => item.supportingFactIds),
    [["fact-courtyard"], ["fact-building-courtyard"]],
  );
});

test("does not invent walking time for destinations without route metrics", () => {
  const profile = buildComplexMarketingProfile(passport(), {
    nearbyDestinations: [{
      id: "school-1", name: "Школа № 1", category: "SCHOOL", routeBasis: "OWNER_SUPPLIED",
    }],
  });

  assert.equal(profile.nearbyDestinations[0]?.walkingMinutes, undefined);
  assert.equal(profile.advantages.some((item) => item.explanation.includes("Школа № 1")), false);
  assert.ok(profile.diagnostics.some((item) => item.code === "nearby_destination_missing_walk_metric"));
});

test("does not derive amenity advantages from explicit negative values", () => {
  const input = passport();
  const absentSchool = {
    ...input.facts[1]!,
    id: "fact-school-absent",
    normalizedValue: false,
    rawValue: false,
  };

  const negativeParkValues = [
    "Отсутствует",
    "Парковка отсутствует",
    "Нет парковки",
    "Не предусмотрена",
  ];

  for (const [index, value] of negativeParkValues.entries()) {
    const absentPark = {
      ...input.facts[2]!,
      id: `fact-park-absent-${index}`,
      factKey: "complex.park",
      status: "CANDIDATE" as const,
      normalizedValue: value,
      rawValue: value,
    };
    const profile = buildComplexMarketingProfile({
      ...input,
      facts: [absentSchool, absentPark],
    });

    assert.equal(profile.characteristics.length, 2);
    assert.equal(profile.advantages.length, 0, `unexpected advantage for: ${value}`);
    assert.equal(profile.positioning.length, 0);
    assert.equal(profile.uspHypotheses.length, 0);
  }
});

test("keeps characteristics even when no predefined benefit rule matches", () => {
  const input = passport();
  const profile = buildComplexMarketingProfile({
    ...input,
    facts: [{
      ...input.facts[0]!,
      id: "fact-architecture",
      factKey: "complex.architecture_detail",
      rawValue: "Фасады с клинкерной плиткой",
      normalizedValue: "Фасады с клинкерной плиткой",
    }],
  });

  assert.equal(profile.characteristics.length, 1);
  assert.equal(profile.advantages.length, 0);
  assert.ok(profile.diagnostics.some((item) => item.code === "marketing_profile_no_derived_advantages"));
});


test("derives grounded buyer advantages from apartment layout and functional characteristics", () => {
  const input = passport();
  const base = input.facts[0]!;
  const lotFact = (id: string, factKey: string, value: string | number | boolean) => ({
    ...base, id, factKey, scope: "LOT" as const, subjectId: "lot-1",
    rawValue: value, normalizedValue: value, status: "OPERATOR_CONFIRMED" as const,
  });
  const profile = buildComplexMarketingProfile({
    ...input,
    facts: [
      lotFact("fact-bedroom-area", "lot.bedroom_area", 12.4),
      lotFact("fact-kitchen-area", "lot.kitchen_area", 18.2),
      lotFact("fact-layout", "lot.layout", "Кухня-гостиная"),
      lotFact("fact-loggia", "lot.loggia", true),
      lotFact("fact-pantry", "lot.pantry", true),
    ],
  }, { passportVersion: 7 });

  assert.equal(profile.passportVersion, 7);
  assert.equal(profile.characteristics.length, 5);
  assert.equal(profile.advantages.length, 5);
  assert.ok(profile.advantages.some((item) => item.title === "Отдельная спальня с указанной площадью" && item.explanation.includes("12.4 м²") && item.supportingFactIds?.includes("fact-bedroom-area")));
  assert.ok(profile.advantages.some((item) => item.title === "Отдельно указан метраж кухонной зоны" && item.explanation.includes("18.2 м²") && item.supportingFactIds?.includes("fact-kitchen-area")));
  assert.ok(profile.advantages.some((item) => item.title === "Кухня-гостиная как единая общая зона" && item.supportingFactIds?.includes("fact-layout")));
  assert.ok(profile.advantages.some((item) => item.title === "Наличие лоджии" && item.supportingFactIds?.includes("fact-loggia")));
  assert.ok(profile.advantages.some((item) => item.title === "Предусмотрено отдельное место для хранения" && item.supportingFactIds?.includes("fact-pantry")));
  assert.ok(profile.uspHypotheses.every((item) => item.qualification.includes("гипотеза")));
});

test("does not infer apartment benefits from absent or non-positive features", () => {
  const input = passport();
  const base = input.facts[0]!;
  const lotFact = (id: string, factKey: string, value: string | number | boolean) => ({
    ...base, id, factKey, scope: "LOT" as const, subjectId: "lot-1",
    rawValue: value, normalizedValue: value, status: "OPERATOR_CONFIRMED" as const,
  });
  const profile = buildComplexMarketingProfile({
    ...input,
    facts: [
      lotFact("fact-no-loggia", "lot.loggia", false),
      lotFact("fact-no-pantry", "lot.pantry", "Нет"),
      lotFact("fact-zero-bedroom", "lot.bedroom_area", 0),
      lotFact("fact-unmapped-layout", "lot.layout", "Смежные комнаты"),
    ],
  });

  assert.equal(profile.characteristics.length, 4);
  assert.equal(profile.advantages.length, 0);
  assert.equal(profile.positioning.length, 0);
  assert.equal(profile.uspHypotheses.length, 0);
});

test("adds bounded product-derived JTBD, unanswered decision questions, hooks and the fixed presentation offer", () => {
  const profile = buildComplexMarketingProfile(passport(), {
    nearbyDestinations: [{
      id: "park-1", name: "Парк Победы", category: "PARK",
      walkingMinutes: 8, routeBasis: "OWNER_SUPPLIED", sourceFactIds: ["fact-school"],
    }],
  });

  assert.equal(profile.buyerEvidenceStatus, "NOT_PROVIDED");
  assert.match(profile.buyerEvidenceNote, /нет подтверждённых наблюдений покупателей/i);
  assert.ok(profile.buyerHypotheses.length >= 2);
  assert.ok(profile.buyerHypotheses.length <= 4);
  assert.ok(profile.buyerHypotheses.every((item) =>
    item.basis === "PRODUCT_DERIVED_HYPOTHESIS" &&
    item.confidence === "LOW" &&
    item.validationStatus === "UNVALIDATED" &&
    item.supportingFactIds.length > 0 &&
    item.limitations.length > 0));
  assert.ok(profile.painObjectionHypotheses.length > 0);
  assert.ok(profile.painObjectionHypotheses.every((item) =>
    item.status === "UNVALIDATED_HYPOTHESIS" &&
    item.supportingFactIds.length > 0 &&
    item.evidenceGap.length > 0));
  assert.ok(profile.marketingHooks.length > 0 && profile.marketingHooks.length <= 5);
  assert.ok(profile.marketingHooks.every((item) =>
    item.supportingFactIds.length > 0 &&
    item.qualification.includes("не подтверждает спрос")));
  assert.equal(profile.leadMagnetFit.primaryOffer, "DETAILED_COMPLEX_PRESENTATION");
  assert.equal(profile.leadMagnetFit.fulfilmentOwner, "OWNER");
  assert.equal(profile.leadMagnetFit.deliveryPromise, null);
  assert.deepEqual(profile.leadMagnetFit.secondaryOffers, []);

  const knownFactIds = new Set(passport().facts.map((fact) => fact.id));
  for (const hypothesis of profile.buyerHypotheses) {
    assert.ok(hypothesis.supportingFactIds.every((id) => knownFactIds.has(id)));
  }
});

test("does not invent buyer jobs, objections or hooks when no product advantages exist", () => {
  const input = passport();
  const profile = buildComplexMarketingProfile({
    ...input,
    facts: [{
      ...input.facts[0]!,
      id: "fact-unmapped",
      factKey: "complex.unknown_detail",
      rawValue: "Неинтерпретированная характеристика",
      normalizedValue: "Неинтерпретированная характеристика",
    }],
  });

  assert.equal(profile.buyerHypotheses.length, 0);
  assert.equal(profile.painObjectionHypotheses.length, 0);
  assert.equal(profile.marketingHooks.length, 0);
  assert.equal(profile.buyerEvidenceStatus, "NOT_PROVIDED");
  assert.ok(profile.diagnostics.some((item) =>
    item.code === "marketing_profile_no_product_derived_buyer_hypotheses"));
});
