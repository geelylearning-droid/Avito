import assert from "node:assert/strict";
import test from "node:test";
import { evaluateNewBuildCopyAcceptance } from "../src/application/content/newbuild-copy-acceptance.js";
import type { ContentVersion } from "../src/domain/model.js";
import type { PropertyPassportVersion } from "../src/domain/property-passport.js";
import type { VerifiedPropertyFact } from "../src/application/content/content-engine.js";

const at = "2026-12-18T10:00:00.000Z";
const fact = (key: string, value: string | number, checkedAt?: string): VerifiedPropertyFact => ({
  key, value, provenance: { source: "operator", observedAt: at, verifiedAt: at },
  ...(checkedAt ? { checkedAt, checkedBy: "manager-1", checkEvidenceReference: "inventory/lot/status" } : {}),
});
const completeFacts: VerifiedPropertyFact[] = [
  fact("developerName", "Развитие"),
  fact("city", "Воронеж"),
  fact("district", "Центральный район"),
  fact("complex", "ЖК Метрополь"),
  fact("availability", "AVAILABLE", at),
  fact("rooms", 1),
  fact("roomFormatConfirmed", "1 isolated room; kitchen-living area is not counted as a separate room"),
  fact("priceRubles", 8950000),
  fact("priceValidityDate", "2026-12-18"),
  fact("floor", 12),
  fact("floorsTotal", 17),
  fact("areaM2", 42.6),
  fact("delivery", "IV квартал 2027"),
  fact("dealScheme", "ДДУ с эскроу"),
  fact("finishComposition", "предчистовая отделка: стяжка пола, штукатурка стен"),
  fact("schoolWalkTime", "Школа № 12 — 8 минут пешком"),
  fact("kindergartenWalkTime", "Детский сад № 4 — 6 минут пешком"),
  fact("stopWalkTime", "Остановка Центральная — 4 минуты пешком"),
  fact("bedroomAreaM2", 13.1),
  fact("kitchenAreaM2", 18.2),
];
const buyerBrief = {
  audienceContext: "Покупатель первой квартиры",
  primaryGoal: "Понять бюджет покупки и сроки переезда",
  concerns: [
    "Важно понять общую стоимость покупки",
    "Есть опасение по срокам сдачи",
    "Нужно оценить ежедневную логистику",
  ],
};
const leadMagnetAssets = [{
  kind: "PRESENTATION" as const,
  title: "Презентация ЖК Метрополь",
  ready: true,
  approved: true,
  deliverable: true,
  deliverySla: "в течение 15 минут",
  deliverableSummary: "планировку с размерами и условия сделки",
  operationalEvidence: {
    passportMediaId: "media-presentation-1",
    passportArtifactId: "artifact-presentation-1",
    passportVersionId: "passport-version-3",
    passportVersion: 3,
    assetLocator: "artifact:presentation-1",
    sha256: "a".repeat(64),
    ownerId: "operator-1",
    rightsStatus: "CONFIRMED" as const,
    approvalStatus: "APPROVED" as const,
    approvedBy: "reviewer-1",
    approvedAt: at,
    validUntil: "2027-01-18T10:00:00.000Z",
    deliveryChannels: ["AVITO_CHAT"] as const,
    sla: {
      duration: "15 минут",
      confirmedBy: "reviewer-1",
      confirmedAt: at,
      processRef: "ops/lead-magnet/avito-chat-v1",
    },
  },
}];
const passportVersion: PropertyPassportVersion = {
  id: "passport-version-3", passportId: "passport-metropol", version: 3, status: "APPROVED",
  createdAt: at, createdBy: "operator-1", approvedBy: "reviewer-1", approvedAt: at,
  snapshot: {
    schemaVersion: "1.1", passportId: "passport-metropol", createdAt: at,
    complex: { id: "complex-metropol", name: "ЖК Метрополь", city: "Воронеж" },
    buildings: [{ id: "building-metropol-1", complexId: "complex-metropol", name: "Корпус 1" }],
    lots: [{ id: "lot-metropol-1", buildingId: "building-metropol-1", unitReference: "Квартира 12" }],
    sources: [{ id: "source-presentation", kind: "PROJECT_DOCUMENT", authority: "OFFICIAL_PROJECT_DOCUMENT", evidenceClass: "A", title: "Презентация", url: "https://developer.example/presentation", accessStatus: "ALLOWED", registeredAt: at }],
    artifacts: [{ id: "artifact-presentation-1", sourceId: "source-presentation", storageRef: "artifact:presentation-1", mediaType: "application/pdf", sha256: "a".repeat(64), byteSize: 1024, capturedAt: at }],
    evidence: [], facts: [], applicability: [],
    media: [{ id: "media-presentation-1", subjectScope: "COMPLEX", subjectId: "complex-metropol", kind: "PRESENTATION", sourceId: "source-presentation", artifactId: "artifact-presentation-1", rightsStatus: "CONFIRMED", rightsConfirmedBy: "reviewer-1", rightsConfirmedAt: at, capturedAt: at, displayLabel: "Презентация ЖК", leadMagnet: { ownerId: "operator-1", approvalStatus: "APPROVED", approvedBy: "reviewer-1", approvedAt: at, validUntil: "2027-01-18T10:00:00.000Z", deliveryChannels: ["AVITO_CHAT"], deliverableSummary: "планировку с размерами и условия сделки", sla: { duration: "15 минут", confirmedBy: "reviewer-1", confirmedAt: at, processRef: "ops/lead-magnet/avito-chat-v1" } } }],
  },
};
function content(description: string, audience = "Покупатель первой квартиры"): ContentVersion {
  return {
    id: "c1", propertyId: "p1", title: "Отдельная спальня 13,1 м² — ЖК Метрополь",
    description, audience, sellingPoints: [], claims: [],
    complianceStatus: "PENDING", createdAt: at,
  };
}


test("complete evidence-backed new-build draft can pass the 9-of-10 publication gate", () => {
  const description = "ЖК Метрополь от Развития, Воронеж: 1-комнатная, 42,6 м², 12 этаж из 17. Цена — 8 950 000 ₽. Отдельная спальня — 13,1 м², кухня-гостиная — 18,2 м². Сдача — IV квартал 2027. Центральный район. ДДУ с эскроу. Предчистовая отделка: стяжка пола и штукатурка стен. До школы № 12 — 8 минут пешком, до детского сада № 4 — 6 минут пешком, до остановки Центральная — 4 минуты пешком. Подойдёт паре, которой важно разделить личное и общее пространство: отдельная спальня 13,1 м² и кухня-гостиная 18,2 м². Напишите в чат «ПРЕЗЕНТАЦИЯ», чтобы запросить подробную презентацию ЖК.";
  const report = evaluateNewBuildCopyAcceptance({
    content: content(description, "Пара, которой нужна отдельная спальня"),
    facts: completeFacts,
    asOf: at,
    buyerBrief: {
      audienceContext: "Пара, которой нужна отдельная спальня",
      primaryGoal: "Подобрать квартиру с отдельной спальней и кухней-гостиной",
      concerns: [
        "Нужна отдельная спальня для личного пространства",
        "Важно оценить размер общей зоны",
        "Нужно понимать ежедневные маршруты",
      ],
    },
    leadMagnetAssets,
    passportVersion,
  });
  assert.equal(report.status, "READY", JSON.stringify({
    score: report.score, checks: report.checks, blockers: report.hardBlockers,
  }));
  assert.ok(report.score >= 9);
  assert.equal(report.hardBlockers.length, 0);
});

test("presentation CTA requests an owner-managed presentation instead of promising automatic delivery", () => {
  const requestBased = evaluateNewBuildCopyAcceptance({
    content: content("ЖК Метрополь, 1-комнатная, 42,6 м². Напишите в чат «ПРЕЗЕНТАЦИЯ», чтобы запросить подробную презентацию ЖК."),
    facts: completeFacts,
    leadMagnetAssets: [],
  });
  assert.equal(requestBased.hardBlockers.includes("primary_lead_magnet_missing"), false);

  const automaticPromise = evaluateNewBuildCopyAcceptance({
    content: content("ЖК Метрополь, 1-комнатная, 42,6 м². Получите подробную презентацию ЖК."),
    facts: completeFacts,
    leadMagnetAssets: [],
  });
  assert.ok(automaticPromise.hardBlockers.includes("primary_lead_magnet_missing"),
    "an automatic delivery promise is not the owner's request-based Avito chat CTA");
});

test("a valid presentation request CTA cannot be combined with unverified delivery, timing or contents promises", () => {
  const requestWithDeliveryPromise = evaluateNewBuildCopyAcceptance({
    content: content("ЖК Метрополь, 1-комнатная, 42,6 м². Напишите в чат «ПРЕЗЕНТАЦИЯ», чтобы запросить подробную презентацию ЖК. Отправим её в течение 15 минут."),
    facts: completeFacts,
    leadMagnetAssets: [],
  });
  assert.ok(requestWithDeliveryPromise.hardBlockers.includes("presentation_fulfillment_promise"));

  const requestWithContentsPromise = evaluateNewBuildCopyAcceptance({
    content: content("ЖК Метрополь, 1-комнатная, 42,6 м². Напишите в чат «ПРЕЗЕНТАЦИЯ», чтобы запросить подробную презентацию ЖК. В ней будут планировки с размерами и индивидуальные условия сделки."),
    facts: completeFacts,
    leadMagnetAssets: [],
  });
  assert.ok(requestWithContentsPromise.hardBlockers.includes("presentation_fulfillment_promise"));

  const pronounBasedDeliveryPromise = evaluateNewBuildCopyAcceptance({
    content: content("ЖК Метрополь, 1-комнатная, 42,6 м². Напишите в чат «ПРЕЗЕНТАЦИЯ», чтобы запросить подробную презентацию ЖК. Отправим её в течение 15 минут."),
    facts: completeFacts,
    leadMagnetAssets: [],
  });
  assert.ok(pronounBasedDeliveryPromise.hardBlockers.includes("presentation_fulfillment_promise"));

  const timedReceiptPromise = evaluateNewBuildCopyAcceptance({
    content: content("ЖК Метрополь, 1-комнатная, 42,6 м². Напишите в чат «ПРЕЗЕНТАЦИЯ», чтобы запросить подробную презентацию ЖК. Получите её за 15 минут."),
    facts: completeFacts,
    leadMagnetAssets: [],
  });
  assert.ok(timedReceiptPromise.hardBlockers.includes("presentation_fulfillment_promise"));

  const presentationContentsPromise = evaluateNewBuildCopyAcceptance({
    content: content("ЖК Метрополь, 1-комнатная, 42,6 м². Напишите в чат «ПРЕЗЕНТАЦИЯ», чтобы запросить подробную презентацию ЖК. В ней будут планировки и индивидуальные условия сделки."),
    facts: completeFacts,
    leadMagnetAssets: [],
  });
  assert.ok(presentationContentsPromise.hardBlockers.includes("presentation_fulfillment_promise"));

  const requestWithoutExtraPromise = evaluateNewBuildCopyAcceptance({
    content: content("ЖК Метрополь, 1-комнатная, 42,6 м². Напишите в чат «ПРЕЗЕНТАЦИЯ», чтобы запросить подробную презентацию ЖК."),
    facts: completeFacts,
    leadMagnetAssets: [],
  });
  assert.ok(!requestWithoutExtraPromise.hardBlockers.includes("presentation_fulfillment_promise"));
});

test("new-build acceptance rejects a generic CTA even when no presentation asset is attached", () => {
  const description = "ЖК Метрополь от Развития, Воронеж: 1-комнатная, 42,6 м², 12 этаж из 17. Цена — 8 950 000 ₽. Отдельная спальня — 13,1 м², кухня-гостиная — 18,2 м². Сдача — IV квартал 2027. Центральный район. ДДУ с эскроу. Предчистовая отделка: стяжка пола и штукатурка стен. До школы № 12 — 8 минут пешком, до детского сада № 4 — 6 минут пешком, до остановки Центральная — 4 минуты пешком. Подойдёт паре, которой важно разделить личное и общее пространство: отдельная спальня 13,1 м² и кухня-гостиная 18,2 м². Напишите в чат, чтобы уточнить, подходит ли IV квартал 2027 для вашего плана переезда.";
  const report = evaluateNewBuildCopyAcceptance({
    content: content(description, "Пара, которой нужна отдельная спальня"),
    facts: completeFacts,
    asOf: at,
    buyerBrief: {
      audienceContext: "Пара, которой нужна отдельная спальня",
      primaryGoal: "Подобрать квартиру с отдельной спальней и кухней-гостиной",
      concerns: ["Нужна отдельная спальня", "Размер общей зоны", "Ежедневные маршруты"],
    },
    leadMagnetAssets: [],
    passportVersion,
  });
  assert.ok(report.hardBlockers.includes("primary_lead_magnet_missing"));
  assert.ok(report.hardBlockers.includes("cta_not_specific"));
  assert.notEqual(report.status, "READY");
});


test("a missing presentation CTA is always a copy-quality blocker", () => {
  const description = "ЖК Метрополь от Развития, Воронеж: 1-комнатная, 42,6 м², 12 этаж из 17. Цена — 8 950 000 ₽. Отдельная спальня — 13,1 м², кухня-гостиная — 18,2 м². Сдача — IV квартал 2027. Центральный район. ДДУ с эскроу. Предчистовая отделка: стяжка пола и штукатурка стен. До школы № 12 — 8 минут пешком, до детского сада № 4 — 6 минут пешком, до остановки Центральная — 4 минуты пешком. Подойдёт паре, которой важно разделить личное и общее пространство: отдельная спальня 13,1 м² и кухня-гостиная 18,2 м².";
  const report = evaluateNewBuildCopyAcceptance({
    content: content(description, "Пара, которой нужна отдельная спальня"),
    facts: completeFacts,
    asOf: at,
    buyerBrief: {
      audienceContext: "Пара, которой нужна отдельная спальня",
      primaryGoal: "Подобрать квартиру с отдельной спальней и кухней-гостиной",
      concerns: ["Нужна отдельная спальня", "Размер общей зоны", "Ежедневные маршруты"],
    },
    leadMagnetAssets: [],
    passportVersion,
  });
  assert.ok(report.hardBlockers.includes("cta_count_must_equal_one"));
  assert.ok(report.hardBlockers.includes("primary_lead_magnet_missing"));
});

test("new-build acceptance blocks a generic CTA even when the approved asset and SLA are present", () => {
  const description = "ЖК Метрополь от Развития, Воронеж: 1-комнатная, 42,6 м², 12 этаж из 17. Цена — 8 950 000 ₽. Отдельная спальня — 13,1 м², кухня-гостиная — 18,2 м². Сдача — IV квартал 2027. Центральный район. ДДУ с эскроу. Предчистовая отделка: стяжка пола и штукатурка стен. До школы № 12 — 8 минут пешком, до детского сада № 4 — 6 минут пешком, до остановки Центральная — 4 минуты пешком. Подойдёт паре, которой важно разделить личное и общее пространство. Напишите в чат «Презентация», чтобы узнать подробнее: отправим планировку с размерами и условия сделки в течение 15 минут.";
  const report = evaluateNewBuildCopyAcceptance({
    content: content(description, "Пара, которой нужна отдельная спальня"),
    facts: completeFacts,
    asOf: at,
    buyerBrief,
    leadMagnetAssets,
    passportVersion,
  });
  assert.equal(report.status, "NOT_READY");
  assert.ok(report.hardBlockers.includes("cta_not_specific"));
});

test("lead magnet must resolve to the exact passport version, attached media, artifact and checksum", () => {
  const description = "ЖК Метрополь, 1-комнатная, 42,6 м². Напишите в чат «ПРЕЗЕНТАЦИЯ», чтобы запросить подробную презентацию ЖК.";
  const withoutSnapshot = evaluateNewBuildCopyAcceptance({ content: content(description), facts: completeFacts, asOf: at, buyerBrief, leadMagnetAssets });
  assert.ok(!withoutSnapshot.hardBlockers.includes("primary_lead_magnet_missing"));
  const wrongHashVersion = { ...passportVersion, snapshot: { ...passportVersion.snapshot, artifacts: passportVersion.snapshot.artifacts.map((item) => ({ ...item, sha256: "b".repeat(64) })) } };
  const wrongHash = evaluateNewBuildCopyAcceptance({ content: content(description), facts: completeFacts, asOf: at, buyerBrief, leadMagnetAssets, passportVersion: wrongHashVersion });
  assert.ok(!wrongHash.hardBlockers.includes("primary_lead_magnet_missing"));
  const pendingVersion = { ...passportVersion, status: "DRAFT" as const };
  const unapproved = evaluateNewBuildCopyAcceptance({ content: content(description), facts: completeFacts, asOf: at, buyerBrief, leadMagnetAssets, passportVersion: pendingVersion });
  assert.ok(!unapproved.hardBlockers.includes("primary_lead_magnet_missing"));
});
test("new-build acceptance counts only CTA actions, not ordinary body wording", () => {
  const description = "ЖК Метрополь, 1-комнатная квартира 42,6 м². Отдельная спальня — 13,1 м², кухня-гостиная — 18,2 м². Цена — 8 950 000 ₽. Сдача — IV квартал 2027. Центральный район. ДДУ с эскроу. Предчистовая отделка: стяжка пола и штукатурка стен. До школы № 12 — 8 минут пешком, до детского сада № 4 — 6 минут пешком, до остановки Центральная — 4 минуты пешком. Подойдёт паре, которой важно разделить личное и общее пространство: отдельная спальня и кухня-гостиная. Получить ключи можно после подписания акта. Напишите в чат, чтобы договориться о просмотре.";
  const report = evaluateNewBuildCopyAcceptance({
    content: content(description, "Пара, которой нужна отдельная спальня"),
    facts: completeFacts,
    asOf: at,
    buyerBrief,
  });
  assert.equal(report.hardBlockers.includes("cta_count_must_equal_one"), false);
  assert.ok(report.hardBlockers.includes("primary_lead_magnet_missing"));
});

test("new-build first screen and title carry a buyer-relevant verified distinction", () => {
  const description = "ЖК Метрополь, 1-комнатная квартира 42,6 м². Отдельная спальня — 13,1 м², кухня-гостиная — 18,2 м². Цена — 8 950 000 ₽. Сдача — IV квартал 2027. Центральный район. ДДУ с эскроу. Предчистовая отделка: стяжка пола и штукатурка стен. До школы № 12 — 8 минут пешком, до детского сада № 4 — 6 минут пешком, до остановки Центральная — 4 минуты пешком. Подойдёт паре, которой важно разделить личное и общее пространство: отдельная спальня 13,1 м² и кухня-гостиная 18,2 м². Напишите в чат «ПРЕЗЕНТАЦИЯ», чтобы запросить подробную презентацию ЖК.";
  const report = evaluateNewBuildCopyAcceptance({
    content: content(description, "Пара, которой нужна отдельная спальня"),
    facts: completeFacts,
    asOf: at,
    buyerBrief: {
      audienceContext: "Пара, которой нужна отдельная спальня",
      primaryGoal: "Подобрать квартиру с отдельной спальней и кухней-гостиной",
      concerns: ["Нужна отдельная спальня", "Размер общей зоны", "Ежедневные маршруты"],
    },
    leadMagnetAssets,
    passportVersion,
  });
  assert.equal(report.status, "READY", JSON.stringify({
    score: report.score, checks: report.checks, blockers: report.hardBlockers,
  }));
  assert.ok(report.checks.find((check) => check.id === "H1_FIRST_SCREEN")?.passed);
  assert.ok(report.checks.find((check) => check.id === "H2_SEGMENT_HOOK")?.passed);
  assert.ok(report.checks.find((check) => check.id === "H1_FIRST_SCREEN")?.evidence.some((item) => item.includes("bedroomAreaM2")));
});

test("new-build acceptance rejects a numeric but non-distinctive title", () => {
  const report = evaluateNewBuildCopyAcceptance({
    content: { ...content("ЖК Метрополь, 1-комнатная квартира 42,6 м². Отдельная спальня — 13,1 м². Цена — 8 950 000 ₽. Сдача — IV квартал 2027. Центральный район. ДДУ с эскроу. Предчистовая отделка. До школы № 12 — 8 минут пешком, до детского сада № 4 — 6 минут пешком, до остановки Центральная — 4 минуты пешком. Подойдёт паре, которой важно разделить личное и общее пространство. Напишите в чат «ПРЕЗЕНТАЦИЯ», чтобы запросить подробную презентацию ЖК."), title: "1-комнатная квартира, 42,6 м²" },
    facts: completeFacts,
    asOf: at,
    buyerBrief: {
      audienceContext: "Пара, которой нужна отдельная спальня",
      primaryGoal: "Подобрать квартиру с отдельной спальней и кухней-гостиной",
      concerns: ["Нужна отдельная спальня", "Размер общей зоны", "Ежедневные маршруты"],
    },
  });
  assert.ok(report.hardBlockers.includes("title_missing_buyer_relevant_distinction"));
});

test("new-build acceptance rejects a generic title that lacks a buyer-relevant verified distinction", () => {
  const report = evaluateNewBuildCopyAcceptance({
    content: { ...content("ЖК Метрополь, 1-комнатная квартира 42,6 м², 12 этаж. Отдельная спальня — 13,1 м². Цена — 8 950 000 ₽. Сдача — IV квартал 2027. Центральный район. ДДУ с эскроу. Предчистовая отделка. До школы № 12 — 8 минут пешком, до детского сада № 4 — 6 минут пешком, до остановки Центральная — 4 минуты пешком. Подойдёт паре, которой важно разделить личное и общее пространство. Напишите в чат «ПРЕЗЕНТАЦИЯ», чтобы запросить подробную презентацию ЖК."), title: "Квартира в хорошем ЖК" },
    facts: completeFacts,
    asOf: at,
    buyerBrief: {
      audienceContext: "Пара, которой нужна отдельная спальня",
      primaryGoal: "Подобрать квартиру с отдельной спальней и кухней-гостиной",
      concerns: ["Нужна отдельная спальня", "Размер общей зоны", "Ежедневные маршруты"],
    },
  });
  assert.ok(report.hardBlockers.includes("title_missing_buyer_relevant_distinction"));
});

test("new-build acceptance blocks phone solicitation, service notes, generic headings and multiple CTAs", () => {
  const report = evaluateNewBuildCopyAcceptance({
    content: content("ЖК Метрополь, 12 этаж, 42,6 м². Позвоните нам. Сведения приведены по тестовому паспорту. Перед публикацией необходимо подтвердить срок.\nО квартире\nНапишите в чат."),
    facts: completeFacts,
    asOf: at,
    buyerBrief,
    leadMagnetAssets,
  });
  assert.equal(report.status, "NOT_READY");
  assert.ok(report.hardBlockers.includes("phone_solicitation"));
  assert.ok(report.hardBlockers.includes("service_text_in_description"));
  assert.ok(report.hardBlockers.includes("generic_section_heading"));
  assert.ok(report.hardBlockers.includes("cta_count_must_equal_one"));
});

test("new-build acceptance blocks availability without reviewer and evidence provenance", () => {
  const report = evaluateNewBuildCopyAcceptance({
    content: content("ЖК Метрополь, 1-комнатная, 42,6 м². Напишите в чат «Презентация»."),
    facts: completeFacts.map((item) => item.key === "availability"
      ? { ...item, checkedBy: undefined, checkEvidenceReference: undefined }
      : item),
    asOf: at,
    buyerBrief,
    leadMagnetAssets,
  });
  assert.ok(report.hardBlockers.includes("mandatory_field_missing:availability"));
});

test("conflicting trusted aliases for a required price are explicit data conflicts, not an arbitrary price choice", () => {
  const report = evaluateNewBuildCopyAcceptance({
    content: content("ЖК Метрополь, 1-комнатная, 42,6 м², 12 этаж. Цена — 8 950 000 ₽. Отдельная спальня — 13,1 м². Напишите в чат «ПРЕЗЕНТАЦИЯ», чтобы запросить подробную презентацию ЖК."),
    facts: [...completeFacts, fact("price", 9100000)],
    asOf: at,
    buyerBrief,
    leadMagnetAssets,
  });

  assert.ok(report.hardBlockers.includes("conflicting_fact_values:price"));
  assert.ok(report.hardBlockers.includes("mandatory_field_missing:price"));
  assert.ok(report.managerQuestions.some((question) => question.includes("противоречащие значения") && question.includes("цена")));
  assert.equal(report.status, "NEEDS_DATA");

  const samePriceDifferentFormatting = evaluateNewBuildCopyAcceptance({
    content: content("ЖК Метрополь, 1-комнатная, 42,6 м², 12 этаж. Цена — 8 950 000 ₽. Отдельная спальня — 13,1 м². Напишите в чат «ПРЕЗЕНТАЦИЯ», чтобы запросить подробную презентацию ЖК."),
    facts: [...completeFacts, fact("price", "8 950 000 ₽")],
    asOf: at,
    buyerBrief,
    leadMagnetAssets,
  });
  assert.equal(samePriceDifferentFormatting.hardBlockers.includes("conflicting_fact_values:price"), false,
    "equivalent prices with different separators/currency formatting are not contradictory");
});

test("new-build acceptance blocks missing, stale or unavailable lot inventory", () => {
  const missing = evaluateNewBuildCopyAcceptance({
    content: content("ЖК Метрополь, 1-комнатная, 42,6 м². Напишите в чат «Презентация»."),
    facts: completeFacts.filter((item) => item.key !== "availability"),
    asOf: at,
    buyerBrief,
    leadMagnetAssets,
  });
  assert.ok(missing.hardBlockers.includes("mandatory_field_missing:availability"));

  const stale = evaluateNewBuildCopyAcceptance({
    content: content("ЖК Метрополь, 1-комнатная, 42,6 м². Напишите в чат «Презентация»."),
    facts: completeFacts.map((item) => item.key === "availability"
      ? fact("availability", "AVAILABLE", "2026-12-16T10:00:00.000Z")
      : item),
    asOf: at,
    buyerBrief,
    leadMagnetAssets,
  });
  assert.ok(stale.hardBlockers.includes("mandatory_field_missing:availability"));

  const reserved = evaluateNewBuildCopyAcceptance({
    content: content("ЖК Метрополь, 1-комнатная, 42,6 м². Напишите в чат «Презентация»."),
    facts: completeFacts.map((item) => item.key === "availability"
      ? fact("availability", "RESERVED", at)
      : item),
    asOf: at,
    buyerBrief,
    leadMagnetAssets,
  });
  assert.ok(reserved.hardBlockers.includes("mandatory_field_missing:availability"));
});

test("new-build acceptance requires delivery, transaction, finish and named walking-time facts", () => {
  const incomplete = completeFacts.filter((item) =>
    !["delivery", "dealScheme", "finishComposition", "schoolWalkTime", "kindergartenWalkTime", "stopWalkTime"].includes(item.key),
  );
  const report = evaluateNewBuildCopyAcceptance({
    content: content("ЖК Метрополь, 12 этаж, 42,6 м². Напишите в чат «ПРЕЗЕНТАЦИЯ», чтобы запросить подробную презентацию ЖК."),
    facts: incomplete,
    buyerBrief,
    leadMagnetAssets,
  });
  assert.equal(report.status, "NEEDS_DATA");
  assert.ok(report.hardBlockers.includes("mandatory_field_missing:delivery"));
  assert.ok(report.hardBlockers.includes("mandatory_field_missing:deal"));
  assert.ok(report.hardBlockers.includes("mandatory_field_missing:finish"));
  assert.ok(report.managerQuestions.some((question) => question.includes("школ")));
  assert.ok(report.managerQuestions.some((question) => question.includes("детского сада")));
  assert.ok(report.managerQuestions.some((question) => question.includes("остановки")));
});

test("editorial score does not penalize unavailable mandatory passport facts", () => {
  const availableFacts = [
    fact("complex", "ЖК Метрополь"),
    fact("rooms", 1),
    fact("areaM2", 42.6),
    fact("floor", 12),
    fact("bedroomAreaM2", 13.1),
  ];
  const report = evaluateNewBuildCopyAcceptance({
    content: content("ЖК Метрополь: 1-комнатная квартира, 42,6 м², 12 этаж. Отдельная спальня — 13,1 м². Напишите в чат «ПРЕЗЕНТАЦИЯ», чтобы запросить подробную презентацию ЖК."),
    facts: availableFacts,
    buyerBrief: {
      audienceContext: "Покупатель ищет квартиру с отдельной спальней",
      primaryGoal: "Найти квартиру с отдельной спальней",
    },
  });

  assert.equal(report.status, "NEEDS_DATA");
  assert.ok(report.hardBlockers.includes("mandatory_field_missing:delivery"));
  assert.ok(report.hardBlockers.includes("mandatory_field_missing:deal"));
  assert.ok(report.hardBlockers.includes("mandatory_field_missing:finish"));
  assert.ok(report.hardBlockers.includes("mandatory_field_missing:price"));
  assert.ok(report.hardBlockers.includes("mandatory_field_missing:school"));
  assert.ok(report.checks.find((check) => check.id === "C2_AVAILABLE_FIELDS_AND_CTA")?.passed,
    "missing facts remain publication blockers but do not lower editorial quality for facts the copy could not know");
  assert.ok(!report.hardBlockers.includes("delivery_missing_from_copy"));
  assert.ok(!report.hardBlockers.includes("deal_missing_from_copy"));
  assert.ok(!report.hardBlockers.includes("finish_missing_from_copy"));
  assert.ok(!report.hardBlockers.includes("price_missing_from_copy"));
  assert.ok(!report.hardBlockers.includes("walking_location_fact_missing_from_copy"));
});

test("a verified qualitative buyer distinction can lead the title when no buyer-relevant number exists", () => {
  const facts = [
    fact("complex", "ЖК Метрополь"),
    fact("rooms", 1),
    fact("areaM2", 42.6),
    fact("floor", 12),
    fact("balcony", "лоджия"),
  ];
  const draft = {
    ...content("ЖК Метрополь: 1-комнатная, 42,6 м², 12 этаж. Лоджия — подтверждённая особенность квартиры. Подойдёт покупателю, которому важно использовать лоджию. Напишите в чат «ПРЕЗЕНТАЦИЯ», чтобы запросить подробную презентацию ЖК."),
    title: "Лоджия — ЖК Метрополь",
    generator: {
      strategyMap: {
        buyerNeed: null,
        primaryArgument: "Лоджия как дополнительное пространство",
        supportingFactKeys: ["balcony"],
        objectionAddressed: null,
        narrativeLogic: "Показать подтверждённую особенность и её практическое использование.",
        buyerHypothesis: {
          statement: "Покупатель может оценивать наличие дополнительного пространства.",
          evidenceReferences: ["balcony"],
          confidence: "LOW" as const,
        },
      },
    },
  };
  const report = evaluateNewBuildCopyAcceptance({ content: draft, facts, asOf: at });

  assert.equal(report.hardBlockers.includes("title_missing_buyer_relevant_distinction"), false);
  assert.equal(report.checks.find((check) => check.id === "H1_FIRST_SCREEN")?.passed, true);
  assert.equal(report.checks.find((check) => check.id === "H2_SEGMENT_HOOK")?.passed, true);
  assert.equal(report.checks.find((check) => check.id === "J2_COPY_ALIGNS_WITH_JOB")?.passed, true);
  assert.ok(report.score >= 9, "a verified qualitative distinction should not be penalized when no buyer-relevant numeric fact exists");

  const withoutBuyerHypothesis = evaluateNewBuildCopyAcceptance({
    content: {
      ...content("ЖК Метрополь: 1-комнатная, 42,6 м², 12 этаж. Лоджия — подтверждённая особенность квартиры. Напишите в чат «ПРЕЗЕНТАЦИЯ», чтобы запросить подробную презентацию ЖК."),
      title: "Лоджия — ЖК Метрополь",
    },
    facts,
    asOf: at,
  });
  assert.equal(withoutBuyerHypothesis.hardBlockers.includes("title_missing_buyer_relevant_distinction"), false,
    "baseline room count, area and floor must not create a false numeric requirement for a qualitative buyer-led title");
  assert.equal(withoutBuyerHypothesis.checks.find((check) => check.id === "H1_FIRST_SCREEN")?.passed, true);
});

test("buyer-pain editorial score covers available passport evidence without penalizing unknown dimensions", () => {
  const availableFacts = [
    fact("complex", "ЖК Метрополь"),
    fact("rooms", 1),
    fact("areaM2", 42.6),
    fact("floor", 12),
    fact("priceRubles", 8950000),
    fact("delivery", "IV квартал 2027"),
    fact("bedroomAreaM2", 13.1),
  ];
  const report = evaluateNewBuildCopyAcceptance({
    content: content("ЖК Метрополь: 1-комнатная квартира, 42,6 м², 12 этаж. Цена — 8 950 000 ₽. Сдача — IV квартал 2027. Отдельная спальня — 13,1 м². Напишите в чат «ПРЕЗЕНТАЦИЯ», чтобы запросить подробную презентацию ЖК."),
    facts: availableFacts,
    asOf: at,
    buyerBrief,
  });

  assert.ok(report.hardBlockers.includes("mandatory_field_missing:deal"));
  assert.ok(report.hardBlockers.includes("mandatory_field_missing:finish"));
  assert.ok(report.hardBlockers.includes("mandatory_field_missing:school"));
  assert.equal(report.checks.find((check) => check.id === "P1_PAIN_MAP")?.passed, true,
    "the buyer-pain score should require coverage of available dimensions, not facts absent from the passport");
  assert.ok(report.checks.find((check) => check.id === "P1_PAIN_MAP")?.evidence
    .some((item) => item.includes("buyer_questions_covered:2/2_available")));
  assert.equal(report.status, "NEEDS_DATA",
    "editorial quality must not turn missing deal, finish and location evidence into publication readiness");
});

test("new-build acceptance flags distance in metres without a walking-time equivalent", () => {
  const report = evaluateNewBuildCopyAcceptance({
    content: content("ЖК Метрополь, 12 этаж, 42,6 м². До школы 400 метров. Напишите в чат «ПРЕЗЕНТАЦИЯ», чтобы запросить подробную презентацию ЖК."),
    facts: completeFacts,
    asOf: at,
    buyerBrief,
    leadMagnetAssets,
  });
  assert.ok(report.hardBlockers.includes("distance_without_walking_time"));
});

test("new-build acceptance requires the ЖК and at least two core parameters in the first screen", () => {
  const report = evaluateNewBuildCopyAcceptance({
    content: content("Ищете квартиру, в которой будет комфортно жить? Напишите в чат «ПРЕЗЕНТАЦИЯ», чтобы запросить подробную презентацию ЖК."),
    facts: completeFacts,
    asOf: at,
    buyerBrief,
    leadMagnetAssets,
  });
  assert.ok(report.hardBlockers.includes("rhetorical_question_in_hook"));
  assert.ok(report.hardBlockers.includes("fewer_than_two_core_parameters_in_first_200_chars"));
  assert.ok(report.hardBlockers.includes("complex_missing_from_first_screen"));
});

test("new-build acceptance does not treat an unconfigured offer as attached", () => {
  const report = evaluateNewBuildCopyAcceptance({
    content: content("ЖК Метрополь, 12 этаж, 42,6 м². Напишите в чат «ПРЕЗЕНТАЦИЯ», чтобы запросить подробную презентацию ЖК."),
    facts: completeFacts,
    asOf: at,
    buyerBrief,
    leadMagnetAssets: [{
      kind: "PRESENTATION", title: "Презентация", ready: false,
      approved: true, deliverable: true,
    }],
  });
  assert.ok(!report.hardBlockers.includes("primary_lead_magnet_missing"));
});


test("Metropol reference case stays non-publishable when core passport evidence is missing", () => {
  const knownFacts = [
    fact("complex", "ЖК Метрополь"),
    fact("rooms", 1),
    fact("areaM2", 42.6),
    fact("floor", 12),
    fact("floorsTotal", 17),
    fact("priceRubles", 8950000),
    fact("bedroomAreaM2", 13.1),
    fact("kitchenAreaM2", 18.2),
  ];
  const report = evaluateNewBuildCopyAcceptance({
    content: content("ЖК Метрополь, 1-комнатная, 42,6 м², 12 этаж из 17. Цена — 8 950 000 ₽. Отдельная спальня 13,1 м² и кухня-гостиная 18,2 м². Напишите в чат «ПРЕЗЕНТАЦИЯ», чтобы запросить подробную презентацию ЖК."),
    facts: knownFacts,
    buyerBrief: {
      audienceContext: "Пара, которой нужна отдельная спальня",
      primaryGoal: "Понять, подходит ли планировка для двух отдельных сценариев использования",
      concerns: ["Отдельная спальня", "Размер общей зоны", "Понять цену и сроки покупки"],
    },
    leadMagnetAssets: [],
  });
  assert.equal(report.status, "NEEDS_DATA");
  assert.ok(report.score >= 9, "editorial quality can meet its target while publication readiness remains blocked by missing passport evidence");
  assert.ok(report.hardBlockers.includes("mandatory_field_missing:developer"));
  assert.ok(report.hardBlockers.includes("mandatory_field_missing:roomFormat"));
  assert.ok(report.hardBlockers.includes("mandatory_field_missing:priceDate"));
  assert.ok(report.hardBlockers.includes("mandatory_field_missing:city"));
  assert.ok(report.hardBlockers.includes("mandatory_field_missing:district"));
  assert.ok(report.hardBlockers.includes("mandatory_field_missing:delivery"));
  assert.ok(report.hardBlockers.includes("mandatory_field_missing:deal"));
  assert.ok(report.hardBlockers.includes("mandatory_field_missing:finish"));
  assert.ok(!report.hardBlockers.includes("primary_lead_magnet_missing"));
  assert.ok(!report.hardBlockers.includes("unverified_lead_magnet_promise"));
  assert.ok(report.managerQuestions.some((question) => question.includes("срок сдачи")));
});


test("payment calculation lead magnet is blocked without bank, rate, down payment, term and calculation inputs", () => {
  const report = evaluateNewBuildCopyAcceptance({
    content: content("ЖК Метрополь, 12 этаж, 42,6 м². Платёж — 45 000 ₽ в месяц. Напишите в чат «Расчёт» — подготовим индивидуальный расчёт платежа в течение 15 минут."),
    facts: completeFacts,
    asOf: at,
    buyerBrief,
    leadMagnetAssets: [{
      kind: "PAYMENT_CALCULATION",
      title: "Расчёт платежа",
      ready: true,
      approved: true,
      deliverable: true,
      deliverySla: "в течение 15 минут",
      deliverableSummary: "индивидуальный расчёт платежа",
    }],
  });
  assert.ok(report.hardBlockers.includes("monthly_payment_missing_required_inputs"));
});


test("unverified mortgage rates and rental prices cannot pass numeric fact integrity", () => {
  const mortgageRate = evaluateNewBuildCopyAcceptance({
    content: content("ЖК Метрополь, 1-комнатная, 42,6 м². Ипотека — 6% годовых. Напишите в чат «ПРЕЗЕНТАЦИЯ», чтобы запросить подробную презентацию ЖК."),
    facts: completeFacts,
    asOf: at,
    buyerBrief,
  });
  assert.ok(mortgageRate.hardBlockers.includes("fact_integrity_not_pass"),
    "a percentage must be backed by an exact trusted rate/financial fact, not an unrelated property number");

  const rentalPrice = evaluateNewBuildCopyAcceptance({
    content: content("ЖК Метрополь, 1-комнатная, 42,6 м². Аренда — 45 000 ₽ в месяц. Напишите в чат «ПРЕЗЕНТАЦИЯ», чтобы запросить подробную презентацию ЖК."),
    facts: completeFacts,
    asOf: at,
    buyerBrief,
  });
  assert.ok(rentalPrice.hardBlockers.includes("fact_integrity_not_pass"),
    "a rental amount must not be matched to the apartment's purchase price");
});

test("buyer-fit wording must explain a practical use, not merely attach a fact to podoydet", () => {
  const description = "ЖК Метрополь от Развития, Воронеж: 1-комнатная, 42,6 м², 12 этаж из 17. Цена — 8 950 000 ₽. Отдельная спальня — 13,1 м², кухня-гостиная — 18,2 м². Сдача — IV квартал 2027. Центральный район. ДДУ с эскроу. Предчистовая отделка: стяжка пола и штукатурка стен. До школы № 12 — 8 минут пешком, до детского сада № 4 — 6 минут пешком, до остановки Центральная — 4 минуты пешком. Подойдёт паре: цена — 8 950 000 ₽. Напишите в чат «ПРЕЗЕНТАЦИЯ», чтобы запросить подробную презентацию ЖК.";
  const report = evaluateNewBuildCopyAcceptance({
    content: content(description, "Пара, которой нужна отдельная спальня"),
    facts: completeFacts,
    asOf: at,
    buyerBrief: {
      audienceContext: "Пара, которой нужна отдельная спальня",
      primaryGoal: "Подобрать квартиру с отдельной спальней и кухней-гостиной",
      concerns: ["Нужна отдельная спальня", "Размер общей зоны", "Ежедневные маршруты"],
    },
    leadMagnetAssets,
    passportVersion,
  });
  assert.equal(
    report.checks.find((check) => check.id === "J2_COPY_ALIGNS_WITH_JOB")?.passed,
    false,
    "a grounded price alone must not count as an explanation of buyer value",
  );
});


test("headline number must quantify the buyer-relevant differentiator itself", () => {
  const report = evaluateNewBuildCopyAcceptance({
    content: {
      ...content("ЖК Метрополь, 1-комнатная квартира 42,6 м². Отдельная спальня — 13,1 м². Цена — 8 950 000 ₽. Сдача — IV квартал 2027. Центральный район. ДДУ с эскроу. Предчистовая отделка. До школы № 12 — 8 минут пешком, до детского сада № 4 — 6 минут пешком, до остановки Центральная — 4 минуты пешком. Подойдёт паре, которой важно разделить личное и общее пространство. Напишите в чат «ПРЕЗЕНТАЦИЯ», чтобы запросить подробную презентацию ЖК."),
      title: "1-комнатная квартира 42,6 м² за 8 950 000 ₽ с отдельной спальней",
    },
    facts: [...completeFacts, fact("separateBedroom", "отдельная спальня")],
    asOf: at,
    leadMagnetAssets,
    passportVersion,
  });
  assert.equal(
    report.checks.find((check) => check.id === "H1_FIRST_SCREEN")?.passed,
    false,
    "generic area and price cannot numerically substantiate an unquantified differentiator",
  );
  assert.ok(report.hardBlockers.includes("title_missing_buyer_relevant_distinction"));
});


test("new-build editorial acceptance uses a traceable buyer-task hypothesis when no Buyer Brief is supplied", () => {
  const description = "ЖК Метрополь: 1-комнатная квартира 42,6 м², 12 этаж. Отдельная спальня — 13,1 м², кухня-гостиная — 18,2 м². Планировка подойдёт покупателю, которому важно разделить зону сна и общую кухню-гостиную: отдельная спальня 13,1 м² позволяет отделить место для отдыха от общей зоны. Цена — 8 950 000 ₽. Сдача — IV квартал 2027. ДДУ с эскроу. Предчистовая отделка: стяжка пола и штукатурка стен. До школы № 12 — 8 минут пешком, до детского сада № 4 — 6 минут пешком, до остановки Центральная — 4 минуты пешком. Напишите в чат «ПРЕЗЕНТАЦИЯ», чтобы запросить подробную презентацию ЖК.";
  const draft = {
    ...content(description),
    audience: undefined,
    title: "Отдельная спальня 13,1 м² — ЖК Метрополь",
    generator: {
      strategyMap: {
        buyerNeed: null,
        primaryArgument: "Отдельная спальня помогает разделить приватную и общую зоны",
        supportingFactKeys: ["bedroomAreaM2", "kitchenAreaM2"],
        objectionAddressed: null,
        narrativeLogic: "Сначала показать отдельную спальню, затем объяснить разделение зон",
        buyerHypothesis: {
          statement: "Покупателю может быть важно разделить место для сна и общую зону",
          evidenceReferences: ["bedroomAreaM2", "kitchenAreaM2"],
          confidence: "LOW" as const,
        },
      },
    },
  };
  const report = evaluateNewBuildCopyAcceptance({
    content: draft,
    facts: completeFacts,
    asOf: at,
    leadMagnetAssets: [],
  });

  assert.equal(report.status, "READY", JSON.stringify({
    score: report.score,
    checks: report.checks,
    hardBlockers: report.hardBlockers,
  }));
  assert.equal(report.score, 9);
  assert.equal(report.checks.find((check) => check.id === "H2_SEGMENT_HOOK")?.passed, true);
  assert.equal(report.checks.find((check) => check.id === "J1_SEGMENT_AND_JOB")?.passed, true);
  assert.equal(report.checks.find((check) => check.id === "J2_COPY_ALIGNS_WITH_JOB")?.passed, true);
  assert.equal(report.checks.find((check) => check.id === "P1_PAIN_MAP")?.passed, false,
    "a single provisional hypothesis must not be presented as a three-item observed pain map");
});

test("unlinked buyer hypotheses cannot validate buyer-specific hook or JTBD quality", () => {
  const draft = {
    ...content("ЖК Метрополь: 1-комнатная квартира 42,6 м², 12 этаж. Отдельная спальня — 13,1 м². Напишите в чат «ПРЕЗЕНТАЦИЯ», чтобы запросить подробную презентацию ЖК."),
    title: "Отдельная спальня 13,1 м² — ЖК Метрополь",
    generator: {
      strategyMap: {
        buyerNeed: null,
        primaryArgument: "Планировка может быть полезна покупателю",
        supportingFactKeys: ["bedroomAreaM2"],
        objectionAddressed: null,
        narrativeLogic: "Показать планировку",
        buyerHypothesis: {
          statement: "Покупателю может быть важно отдельное пространство",
          evidenceReferences: ["not-a-passport-fact"],
          confidence: "LOW" as const,
        },
      },
    },
  };
  const report = evaluateNewBuildCopyAcceptance({
    content: draft,
    facts: completeFacts,
    asOf: at,
  });
  assert.equal(report.checks.find((check) => check.id === "H1_FIRST_SCREEN")?.passed, false);
  assert.equal(report.checks.find((check) => check.id === "H2_SEGMENT_HOOK")?.passed, false);
  assert.equal(report.checks.find((check) => check.id === "J1_SEGMENT_AND_JOB")?.passed, false);
  assert.equal(report.checks.find((check) => check.id === "J2_COPY_ALIGNS_WITH_JOB")?.passed, false);
});


test("a provisional buyer hypothesis cannot override an explicit but unsupported Buyer Brief", () => {
  const draft = {
    ...content("ЖК Метрополь: 1-комнатная квартира 42,6 м², 12 этаж. Отдельная спальня — 13,1 м². Планировка подойдёт покупателю, которому важно разделить зону сна и общую кухню-гостиную. Напишите в чат «ПРЕЗЕНТАЦИЯ», чтобы запросить подробную презентацию ЖК."),
    title: "Отдельная спальня 13,1 м² — ЖК Метрополь",
    generator: {
      strategyMap: {
        buyerNeed: buyerBrief.primaryGoal,
        primaryArgument: "Отдельная спальня помогает разделить приватную и общую зоны",
        supportingFactKeys: ["bedroomAreaM2", "kitchenAreaM2"],
        objectionAddressed: null,
        narrativeLogic: "Сначала показать отдельную спальню, затем объяснить разделение зон",
        buyerHypothesis: {
          statement: "Покупателю может быть важно разделить место для сна и общую зону",
          evidenceReferences: ["bedroomAreaM2", "kitchenAreaM2"],
          confidence: "LOW" as const,
        },
      },
    },
  };
  const report = evaluateNewBuildCopyAcceptance({
    content: draft,
    facts: completeFacts,
    asOf: at,
    buyerBrief,
  });
  assert.equal(report.checks.find((check) => check.id === "H1_FIRST_SCREEN")?.passed, false);
  assert.equal(report.checks.find((check) => check.id === "H2_SEGMENT_HOOK")?.passed, false);
  assert.equal(report.checks.find((check) => check.id === "J2_COPY_ALIGNS_WITH_JOB")?.passed, false);
});


test("first screen must add a second buyer-relevant fact when one is available beyond the title", () => {
  const description = "ЖК Метрополь от Развития, Воронеж: 1-комнатная, 42,6 м², 12 этаж из 17. Отдельная спальня — 13,1 м². Цена — 8 950 000 ₽. Сдача — IV квартал 2027. Центральный район. ДДУ с эскроу. Предчистовая отделка: стяжка пола и штукатурка стен. До школы № 12 — 8 минут пешком, до детского сада № 4 — 6 минут пешком, до остановки Центральная — 4 минуты пешком. Кухня-гостиная — 18,2 м². Подойдёт паре, которой важно разделить личное и общее пространство: отдельная спальня 13,1 м². Напишите в чат «ПРЕЗЕНТАЦИЯ», чтобы запросить подробную презентацию ЖК.";
  const report = evaluateNewBuildCopyAcceptance({
    content: {
      ...content(description),
      audience: undefined,
      title: "Отдельная спальня 13,1 м² — ЖК Метрополь",
      generator: {
        strategyMap: {
          buyerNeed: null,
          primaryArgument: "Отдельная спальня помогает разделить приватную и общую зоны",
          supportingFactKeys: ["bedroomAreaM2", "kitchenAreaM2"],
          objectionAddressed: null,
          narrativeLogic: "Сначала показать отдельную спальню, затем раскрыть общую зону",
          buyerHypothesis: {
            statement: "Покупателю может быть важно разделить место для сна и общую зону",
            evidenceReferences: ["bedroomAreaM2", "kitchenAreaM2"],
            confidence: "LOW" as const,
          },
        },
      },
    },
    facts: completeFacts,
    asOf: at,
    leadMagnetAssets,
    passportVersion,
  });
  const firstScreen = report.checks.find((check) => check.id === "H1_FIRST_SCREEN");
  assert.equal(firstScreen?.passed, false, JSON.stringify(firstScreen));
  assert.ok(firstScreen?.evidence.includes("title_buyer_fact_keys:bedroomAreaM2"));
  assert.ok(!firstScreen?.evidence.some((item) => item.startsWith("opening_extends_title_fact:")));
  assert.notEqual(report.status, "READY");
});

test("a 9-of-10 score cannot be READY when a commercial criterion is incomplete", () => {
  const description = "ЖК Метрополь от Развития, Воронеж: 1-комнатная, 42,6 м², 12 этаж из 17. Отдельная спальня — 13,1 м², кухня-гостиная — 18,2 м². Цена — 8 950 000 ₽. Сдача — IV квартал 2027. Центральный район. ДДУ с эскроу. Предчистовая отделка: стяжка пола и штукатурка стен. До школы № 12 — 8 минут пешком, до детского сада № 4 — 6 минут пешком, до остановки Центральная — 4 минуты пешком. Подойдёт паре, которой важно разделить личное и общее пространство: отдельная спальня 13,1 м² и кухня-гостиная 18,2 м². Напишите в чат «ПРЕЗЕНТАЦИЯ», чтобы запросить подробную презентацию ЖК.";
  const report = evaluateNewBuildCopyAcceptance({
    content: {
      ...content(description, "Пара, которой нужна отдельная спальня"),
      title: "1-комнатная квартира 42,6 м²",
    },
    facts: completeFacts,
    asOf: at,
    buyerBrief: {
      audienceContext: "Пара, которой нужна отдельная спальня",
      primaryGoal: "Подобрать квартиру с отдельной спальней и кухней-гостиной",
      concerns: ["Нужна отдельная спальня", "Размер общей зоны", "Ежедневные маршруты"],
    },
    leadMagnetAssets,
    passportVersion,
  });
  assert.ok(report.score >= 9);
  assert.equal(report.criteria.find((criterion) => criterion.key === "HOOK")?.score, 1);
  assert.notEqual(report.status, "READY");
});


test("buyer-fit explanation cannot use an unrelated grounded fact to stand in for the buyer's need", () => {
  const description = "ЖК Метрополь от Развития, Воронеж: 1-комнатная, 42,6 м², 12 этаж из 17. Отдельная спальня — 13,1 м², кухня-гостиная — 18,2 м². Цена — 8 950 000 ₽. Сдача — IV квартал 2027. Центральный район. ДДУ с эскроу. Предчистовая отделка: стяжка пола и штукатурка стен. До школы № 12 — 8 минут пешком, до детского сада № 4 — 6 минут пешком, до остановки Центральная — 4 минуты пешком. Подойдёт паре, которой важно разделить личное и общее пространство: цена — 8 950 000 ₽. Напишите в чат «ПРЕЗЕНТАЦИЯ», чтобы запросить подробную презентацию ЖК.";
  const report = evaluateNewBuildCopyAcceptance({
    content: content(description, "Пара, которой нужна отдельная спальня"),
    facts: completeFacts,
    asOf: at,
    buyerBrief: {
      audienceContext: "Пара, которой нужна отдельная спальня",
      primaryGoal: "Подобрать квартиру с отдельной спальней и кухней-гостиной",
      concerns: ["Нужна отдельная спальня", "Размер общей зоны"],
    },
    leadMagnetAssets,
    passportVersion,
  });
  assert.equal(report.checks.find((check) => check.id === "H2_SEGMENT_HOOK")?.passed, true);
  assert.equal(report.checks.find((check) => check.id === "J2_COPY_ALIGNS_WITH_JOB")?.passed, false,
    "the buyer-fit sentence must explain the buyer-relevant feature, not merely contain an unrelated trusted price");
});
