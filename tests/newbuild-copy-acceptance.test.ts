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
  fact("priceValidityDate", "2026-12-18", at),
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
  title: "Подробная презентация ЖК",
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
    id: "c1", propertyId: "p1", title: "1-комнатная квартира 42,6 м² с отдельной спальней 13,1 м² — ЖК Метрополь",
    description, audience, sellingPoints: [], claims: [],
    complianceStatus: "PENDING", createdAt: at,
  };
}


test("complete evidence-backed new-build draft can pass the 9-of-10 publication gate", () => {
  const description = "Квартира с отдельной спальней 13,1 м² и кухней-гостиной 18,2 м² позволяет разделить личное и общее пространство. Воронеж, Центральный район. Сдача — IV квартал 2027. ДДУ с эскроу. Предчистовая отделка: стяжка пола и штукатурка стен. До школы № 12 — 8 минут пешком, до детского сада № 4 — 6 минут пешком, до остановки Центральная — 4 минуты пешком. Подойдёт паре, которой важно разделить личное и общее пространство: спальня остаётся отдельной, а кухня-гостиная — общей зоной. Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю «Подробная презентация ЖК»: планировку с размерами и условия сделки.";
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



test("acceptance rejects multiple valid owner-selected offers instead of choosing array order", () => {
  const description = "Квартира с отдельной спальней 13,1 м² и кухней-гостиной 18,2 м². Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю «Подробная презентация ЖК»: планировку с размерами и условия сделки.";
  const report = evaluateNewBuildCopyAcceptance({
    content: content(description),
    facts: completeFacts,
    asOf: at,
    leadMagnetAssets: [...leadMagnetAssets, ...leadMagnetAssets],
    passportVersion,
  });
  assert.notEqual(report.status, "READY");
  assert.ok(report.hardBlockers.includes("multiple_owner_selected_lead_magnets"));
});

test("acceptance validates the exact owner-selected video offer instead of forcing a presentation", () => {
  const videoAsset = {
    ...leadMagnetAssets[0]!,
    kind: "VIDEO" as const,
    title: "Видеообзор корпуса",
    deliverableSummary: "видеообзор входной группы и корпуса",
    operationalEvidence: {
      ...leadMagnetAssets[0]!.operationalEvidence,
      passportMediaId: "media-video-1",
      passportArtifactId: "artifact-video-1",
      assetLocator: "artifact:artifact-video-1",
    },
  };
  const videoVersion = {
    ...passportVersion,
    snapshot: {
      ...passportVersion.snapshot,
      artifacts: [...passportVersion.snapshot.artifacts, {
        ...passportVersion.snapshot.artifacts[0]!,
        id: "artifact-video-1",
        storageRef: "artifact:artifact-video-1",
      }],
      media: [{
        ...passportVersion.snapshot.media[0]!,
        id: "media-video-1",
        kind: "VIDEO" as const,
        artifactId: "artifact-video-1",
        displayLabel: "Видеообзор корпуса",
        leadMagnet: { deliverableSummary: "видеообзор входной группы и корпуса", primary: true },
      }],
    },
  } as PropertyPassportVersion;
  const description = "Квартира с отдельной спальней 13,1 м² и кухней-гостиной 18,2 м². Воронеж, Центральный район. Сдача — IV квартал 2027. ДДУ с эскроу. Предчистовая отделка: стяжка пола и штукатурка стен. До школы № 12 — 8 минут пешком, до детского сада № 4 — 6 минут пешком, до остановки Центральная — 4 минуты пешком. Подойдёт паре, которой важно разделить личное и общее пространство. Напишите в чат — отправлю «Видеообзор корпуса»: видеообзор входной группы и корпуса.";
  const report = evaluateNewBuildCopyAcceptance({
    content: content(description, "Пара, которой нужна отдельная спальня"),
    facts: completeFacts,
    asOf: at,
    buyerBrief: {
      audienceContext: "Пара, которой нужна отдельная спальня",
      primaryGoal: "Подобрать квартиру с отдельной спальней и кухней-гостиной",
      concerns: ["Нужна отдельная спальня", "Размер общей зоны", "Ежедневные маршруты"],
    },
    leadMagnetAssets: [videoAsset],
    passportVersion: videoVersion,
  });
  assert.equal(report.checks.find((check) => check.id === "L1_READY_LEAD_MAGNET")?.passed, true);
});
test("a lead-magnet title alone is insufficient without its configured buyer deliverable", () => {
  const titleOnly = "Квартира с отдельной спальней 13,1 м² и кухней-гостиной 18,2 м². Напишите в чат — отправлю «Подробная презентация ЖК».";
  const report = evaluateNewBuildCopyAcceptance({
    content: content(titleOnly),
    facts: completeFacts,
    asOf: at,
    buyerBrief,
    leadMagnetAssets,
    passportVersion,
  });
  assert.equal(report.checks.find((check) => check.id === "L1_READY_LEAD_MAGNET")?.passed, true);
  assert.equal(report.checks.find((check) => check.id === "L2_VALUE_AND_SLA")?.passed, false);
  assert.ok(report.hardBlockers.includes("owner_selected_lead_magnet_value_missing"));
});

test("without an owner-selected asset, acceptance reports the missing offer without inventing a fallback", () => {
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
  assert.equal(report.checks.find((check) => check.id === "L1_READY_LEAD_MAGNET")?.passed, false);
  assert.ok(report.hardBlockers.includes("owner_selected_lead_magnet_missing"));
  assert.ok(!report.hardBlockers.includes("cta_not_specific"));
  assert.notEqual(report.status, "READY");
});


test("a missing CTA is diagnosed without requiring a default presentation", () => {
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
  assert.equal(report.checks.find((check) => check.id === "L1_READY_LEAD_MAGNET")?.passed, false);
  assert.ok(report.hardBlockers.includes("owner_selected_lead_magnet_missing"));
});

test("new-build acceptance rejects a CTA that does not name the exact owner-selected asset", () => {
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

test("the selected offer must be bound to the exact passport artifact and version", () => {
  const description = "ЖК Метрополь, 1-комнатная, 42,6 м². Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю «Подробная презентация ЖК»: планировку с размерами и условия сделки.";
  const withoutSnapshot = evaluateNewBuildCopyAcceptance({ content: content(description), facts: completeFacts, asOf: at, buyerBrief, leadMagnetAssets });
  assert.equal(withoutSnapshot.checks.find((check) => check.id === "L1_READY_LEAD_MAGNET")?.passed, false);
  assert.ok(withoutSnapshot.hardBlockers.includes("owner_selected_lead_magnet_missing"));
  const wrongHashVersion = { ...passportVersion, snapshot: { ...passportVersion.snapshot, artifacts: passportVersion.snapshot.artifacts.map((item) => ({ ...item, sha256: "b".repeat(64) })) } };
  const wrongHash = evaluateNewBuildCopyAcceptance({ content: content(description), facts: completeFacts, asOf: at, buyerBrief, leadMagnetAssets, passportVersion: wrongHashVersion });
  assert.equal(wrongHash.checks.find((check) => check.id === "L1_READY_LEAD_MAGNET")?.passed, false);
  assert.ok(wrongHash.hardBlockers.includes("owner_selected_lead_magnet_missing"));
  const pendingVersion = { ...passportVersion, status: "DRAFT" as const };
  const unapproved = evaluateNewBuildCopyAcceptance({ content: content(description), facts: completeFacts, asOf: at, buyerBrief, leadMagnetAssets, passportVersion: pendingVersion });
  assert.equal(unapproved.checks.find((check) => check.id === "L1_READY_LEAD_MAGNET")?.passed, false);
  assert.ok(unapproved.hardBlockers.includes("passport_version_not_approved"));
  assert.ok(unapproved.hardBlockers.includes("owner_selected_lead_magnet_missing"));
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
  assert.equal(report.checks.find((check) => check.id === "L1_READY_LEAD_MAGNET")?.passed, false);
});

test("new-build first screen and title carry a buyer-relevant verified distinction", () => {
  const description = "Квартира с отдельной спальней 13,1 м² и кухней-гостиной 18,2 м². Воронеж, Центральный район. Сдача — IV квартал 2027. ДДУ с эскроу. Предчистовая отделка: стяжка пола и штукатурка стен. До школы № 12 — 8 минут пешком, до детского сада № 4 — 6 минут пешком, до остановки Центральная — 4 минуты пешком. Подойдёт паре, которой важно разделить личное и общее пространство: спальня — личная зона, кухня-гостиная — общая. Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю «Подробная презентация ЖК»: планировку с размерами и условия сделки.";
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

test("new-build first screen accepts a buyer-relevant layout fact without forcing total area or floor", () => {
  const description = "ЖК Метрополь — отдельная спальня 13,1 м² и кухня-гостиная 18,2 м². Цена — 8 950 000 ₽. Сдача — IV квартал 2027. Центральный район. ДДУ с эскроу. Предчистовая отделка: стяжка пола и штукатурка стен. До школы № 12 — 8 минут пешком, до детского сада № 4 — 6 минут пешком, до остановки Центральная — 4 минуты пешком. Подойдёт паре, которой важно разделить личное и общее пространство. Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю «Подробная презентация ЖК»: планировку с размерами и условия сделки.";
  const report = evaluateNewBuildCopyAcceptance({
    content: content(description, "Отдельная спальня 13,1 м²"),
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
  assert.ok(report.checks.find((check) => check.id === "H1_FIRST_SCREEN")?.passed, JSON.stringify(report.checks));
  assert.ok(report.checks.find((check) => check.id === "H2_SEGMENT_HOOK")?.passed, JSON.stringify(report.checks));
});


test("River Quarter family copy leads with a buyer-relevant layout fact without repeating price or complex name", () => {
  const riverFacts: VerifiedPropertyFact[] = [
    fact("complex", "ЖК Речной квартал"),
    fact("rooms", 2),
    fact("areaM2", 61.4),
    fact("floor", 5),
    fact("floorsTotal", 17),
    fact("roomFormatConfirmed", "две отдельные спальни"),
    fact("kitchenAreaM2", 19.6),
    fact("storage", "Кладовая предусмотрена"),
    fact("courtyard", "Двор без автомобилей"),
    fact("finishType", "White-box"),
    fact("priceRubles", 12400000),
    fact("delivery", "IV квартал 2027"),
  ];
  const description = "Две отдельные спальни позволяют родителям и ребёнку организовать разные места для сна, а кухня-гостиная 19,6 м² остаётся общей зоной для приготовления еды и совместного времени. В квартире предусмотрена кладовая. Двор — без автомобилей. Отделка — White-box. Планируемая сдача — IV квартал 2027 года. Напишите в чат Авито «ПРЕЗЕНТАЦИЯ» — отправлю подробную презентацию жилого комплекса.";
  const report = evaluateNewBuildCopyAcceptance({
    content: {
      ...content(description, "Пара с ребёнком, переезжающая из однокомнатной квартиры"),
      title: "Кухня-гостиная 19,6 м² и две отдельные спальни",
    },
    facts: riverFacts,
    asOf: at,
    buyerBrief: {
      audienceContext: "Пара с одним ребёнком, переезжающая из однокомнатной квартиры",
      primaryGoal: "Разделить спальные места и получить общую семейную зону",
      hardRequirements: ["Две отдельные спальни", "Кухня-гостиная"],
      preferences: ["Кладовая", "Двор без автомобилей"],
      concerns: ["Какой фактический пеший маршрут до школы", "Что входит в отделку White-box"],
    },
  });
  const check = (id: string) => report.checks.find((item) => item.id === id)?.passed;
  assert.equal(check("H1_FIRST_SCREEN"), true, JSON.stringify(report.checks));
  assert.equal(check("H2_SEGMENT_HOOK"), true, JSON.stringify(report.checks));
  assert.equal(check("J2_COPY_ALIGNS_WITH_JOB"), true, "concrete room-use scenarios should pass without a boilerplate «подойдёт» sentence");
  assert.equal(check("L1_READY_LEAD_MAGNET"), false, JSON.stringify(report.checks));
  assert.equal(check("L2_VALUE_AND_SLA"), false, JSON.stringify(report.checks));
  assert.equal(check("C1_CLAIMS_AND_LANGUAGE"), true, JSON.stringify(report.checks));
  assert.equal(report.checks.find((item) => item.id === "M1_NO_COMPLEX_DUPLICATION")?.passed, true);
  assert.equal(report.checks.find((item) => item.id === "M2_NO_PRICE_DUPLICATION")?.passed, true);
  const duplicatedDescription = description
    .replace("Две отдельные спальни", "ЖК «Речной квартал»: две отдельные спальни")
    .replace("Планируемая сдача", "Цена — 12,4 млн ₽. Планируемая сдача");
  const duplicated = evaluateNewBuildCopyAcceptance({
    content: {
      ...content(duplicatedDescription, "Пара с ребёнком, переезжающая из однокомнатной квартиры"),
      title: "Кухня-гостиная 19,6 м² и две отдельные спальни",
    },
    facts: riverFacts,
    asOf: at,
    buyerBrief: {
      audienceContext: "Пара с одним ребёнком, переезжающая из однокомнатной квартиры",
      primaryGoal: "Разделить спальные места и получить общую семейную зону",
      hardRequirements: ["Две отдельные спальни", "Кухня-гостиная"],
      preferences: ["Кладовая", "Двор без автомобилей"],
      concerns: ["Какой фактический пеший маршрут до школы", "Что входит в отделку White-box"],
    },
  });
  assert.equal(duplicated.checks.find((item) => item.id === "M1_NO_COMPLEX_DUPLICATION")?.passed, false);
  assert.equal(duplicated.checks.find((item) => item.id === "M2_NO_PRICE_DUPLICATION")?.passed, false);
  assert.ok(duplicated.hardBlockers.includes("complex_repeated_in_description"));
  assert.ok(duplicated.hardBlockers.includes("price_repeated_in_description"));
  assert.doesNotMatch(description, /12\s*400\s*000|Речной квартал/i);
  assert.notEqual(report.status, "READY", "Missing mandatory passport facts must remain visible; copy quality must not fabricate them.");
  assert.ok(report.managerQuestions.some((question) => /школ/i.test(question)));
  assert.ok(report.managerQuestions.some((question) => /отделк/i.test(question)));
});
test("new-build acceptance rejects a numeric but non-distinctive title", () => {
  const report = evaluateNewBuildCopyAcceptance({
    content: { ...content("ЖК Метрополь, 1-комнатная квартира 42,6 м². Отдельная спальня — 13,1 м². Цена — 8 950 000 ₽. Сдача — IV квартал 2027. Центральный район. ДДУ с эскроу. Предчистовая отделка. До школы № 12 — 8 минут пешком, до детского сада № 4 — 6 минут пешком, до остановки Центральная — 4 минуты пешком. Подойдёт паре, которой важно разделить личное и общее пространство. Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю «Подробная презентация ЖК»: планировку с размерами и условия сделки."), title: "1-комнатная квартира, 42,6 м²" },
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
    content: { ...content("ЖК Метрополь, 1-комнатная квартира 42,6 м², 12 этаж. Отдельная спальня — 13,1 м². Цена — 8 950 000 ₽. Сдача — IV квартал 2027. Центральный район. ДДУ с эскроу. Предчистовая отделка. До школы № 12 — 8 минут пешком, до детского сада № 4 — 6 минут пешком, до остановки Центральная — 4 минуты пешком. Подойдёт паре, которой важно разделить личное и общее пространство. Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю «Подробная презентация ЖК»: планировку с размерами и условия сделки."), title: "Квартира в хорошем ЖК" },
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
    content: content("ЖК Метрополь, 12 этаж, 42,6 м². Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю «Подробная презентация ЖК»: планировку с размерами и условия сделки."),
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
    content: content("ЖК Метрополь: 1-комнатная квартира, 42,6 м², 12 этаж. Отдельная спальня — 13,1 м². Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю «Подробная презентация ЖК»: планировку с размерами и условия сделки."),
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

test("new-build acceptance flags distance in metres without a walking-time equivalent", () => {
  const report = evaluateNewBuildCopyAcceptance({
    content: content("ЖК Метрополь, 12 этаж, 42,6 м². До школы 400 метров. Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю «Подробная презентация ЖК»: планировку с размерами и условия сделки."),
    facts: completeFacts,
    asOf: at,
    buyerBrief,
    leadMagnetAssets,
  });
  assert.ok(report.hardBlockers.includes("distance_without_walking_time"));
});

test("new-build acceptance requires a useful lot fact, not a repeated complex name, in the first screen", () => {
  const report = evaluateNewBuildCopyAcceptance({
    content: content("Ищете квартиру, в которой будет комфортно жить? Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю «Подробная презентация ЖК»: планировку с размерами и условия сделки."),
    facts: completeFacts,
    asOf: at,
    buyerBrief,
    leadMagnetAssets,
  });
  assert.ok(report.hardBlockers.includes("rhetorical_question_in_hook"));
  assert.ok(report.hardBlockers.includes("lot_argument_missing_from_first_screen"));
});

test("new-build acceptance does not treat an unconfigured offer as attached", () => {
  const report = evaluateNewBuildCopyAcceptance({
    content: content("ЖК Метрополь, 12 этаж, 42,6 м². Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю «Подробная презентация ЖК»: планировку с размерами и условия сделки."),
    facts: completeFacts,
    asOf: at,
    buyerBrief,
    leadMagnetAssets: [{
      kind: "PRESENTATION", title: "Презентация", ready: false,
      approved: true, deliverable: true,
    }],
  });
  assert.equal(report.checks.find((check) => check.id === "L1_READY_LEAD_MAGNET")?.passed, false);
  assert.ok(!report.hardBlockers.includes("unverified_lead_magnet_promise"));
});


test("a recent checkedAt on the imported price fact satisfies price-date readiness", () => {
  const facts=completeFacts
    .filter((item)=>item.key!=="priceValidityDate")
    .map((item)=>item.key==="priceRubles"?fact("priceRubles",8950000,at):item);
  const report=evaluateNewBuildCopyAcceptance({
    content:content("ЖК Метрополь, 1-комнатная, 42,6 м². Цена — 8 950 000 ₽. Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю «Подробная презентация ЖК»: планировку с размерами и условия сделки."),
    facts,asOf:at,buyerBrief,leadMagnetAssets,
  });
  assert.ok(!report.hardBlockers.includes("mandatory_field_missing:priceDate"));
});

test("a stale price check cannot satisfy price-date readiness", () => {
  const facts=completeFacts.map((item)=>item.key==="priceValidityDate"
    ?fact("priceValidityDate","2026-12-16","2026-12-16T10:00:00.000Z")
    :item);
  const report=evaluateNewBuildCopyAcceptance({
    content:content("ЖК Метрополь, 1-комнатная, 42,6 м². Цена — 8 950 000 ₽. Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю «Подробная презентация ЖК»: планировку с размерами и условия сделки."),
    facts,asOf:at,buyerBrief,leadMagnetAssets,
  });
  assert.ok(report.hardBlockers.includes("mandatory_field_missing:priceDate"));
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
    content: content("ЖК Метрополь, 1-комнатная, 42,6 м², 12 этаж из 17. Цена — 8 950 000 ₽. Отдельная спальня 13,1 м² и кухня-гостиная 18,2 м². Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю «Подробная презентация ЖК»: планировку с размерами и условия сделки."),
    facts: knownFacts,
    buyerBrief: {
      audienceContext: "Пара, которой нужна отдельная спальня",
      primaryGoal: "Понять, подходит ли планировка для двух отдельных сценариев использования",
      concerns: ["Отдельная спальня", "Размер общей зоны", "Понять цену и сроки покупки"],
    },
    leadMagnetAssets: [],
  });
  assert.equal(report.status, "NEEDS_DATA");
  assert.ok(report.score < 9);
  assert.ok(report.hardBlockers.includes("mandatory_field_missing:developer"));
  assert.ok(report.hardBlockers.includes("mandatory_field_missing:roomFormat"));
  assert.ok(report.hardBlockers.includes("mandatory_field_missing:priceDate"));
  assert.ok(report.hardBlockers.includes("mandatory_field_missing:city"));
  assert.ok(report.hardBlockers.includes("mandatory_field_missing:district"));
  assert.ok(report.hardBlockers.includes("mandatory_field_missing:delivery"));
  assert.ok(report.hardBlockers.includes("mandatory_field_missing:deal"));
  assert.ok(report.hardBlockers.includes("mandatory_field_missing:finish"));
  assert.equal(report.checks.find((check) => check.id === "L1_READY_LEAD_MAGNET")?.passed, false);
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
  assert.equal(report.checks.find((check) => check.id === "L1_READY_LEAD_MAGNET")?.passed, false, "an unbound calculation is not an available owner-selected offer");
});


test("buyer-fit wording must explain a practical use, not merely attach a fact to podoydet", () => {
  const description = "ЖК Метрополь от Развития, Воронеж: 1-комнатная, 42,6 м², 12 этаж из 17. Цена — 8 950 000 ₽. Отдельная спальня — 13,1 м², кухня-гостиная — 18,2 м². Сдача — IV квартал 2027. Центральный район. ДДУ с эскроу. Предчистовая отделка: стяжка пола и штукатурка стен. До школы № 12 — 8 минут пешком, до детского сада № 4 — 6 минут пешком, до остановки Центральная — 4 минуты пешком. Подойдёт паре: цена — 8 950 000 ₽. Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю «Подробная презентация ЖК»: планировку с размерами и условия сделки.";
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
      ...content("ЖК Метрополь, 1-комнатная квартира 42,6 м². Отдельная спальня — 13,1 м². Цена — 8 950 000 ₽. Сдача — IV квартал 2027. Центральный район. ДДУ с эскроу. Предчистовая отделка. До школы № 12 — 8 минут пешком, до детского сада № 4 — 6 минут пешком, до остановки Центральная — 4 минуты пешком. Подойдёт паре, которой важно разделить личное и общее пространство. Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю «Подробная презентация ЖК»: планировку с размерами и условия сделки."),
      title: "1-комнатная квартира 42,6 м² за 8 950 000 ₽",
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


test("new-build headline accepts a qualitative buyer-relevant fact without forcing a number", () => {
  const description = "Квартира с отдельной спальней 13,1 м² и кухней-гостиной 18,2 м². Воронеж, Центральный район. Сдача — IV квартал 2027. ДДУ с эскроу. Предчистовая отделка: стяжка пола и штукатурка стен. Двор без автомобилей. До школы № 12 — 8 минут пешком, до детского сада № 4 — 6 минут пешком, до остановки Центральная — 4 минуты пешком. Подойдёт покупателю, которому важно разделить место для сна и общую зону. Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю «Подробная презентация ЖК»: планировку с размерами и условия сделки.";
  const report = evaluateNewBuildCopyAcceptance({
    content: {
      ...content(description),
      title: "Двор без автомобилей",
    },
    facts: [...completeFacts, fact("courtyard", "Двор без автомобилей")],
    asOf: at,
    leadMagnetAssets,
    passportVersion,
  });
  assert.equal(
    report.checks.find((check) => check.id === "H1_FIRST_SCREEN")?.passed,
    true,
    "a verified qualitative differentiator can be a strong headline without an unrelated number",
  );
});

test("acceptance rejects multiple valid owner-selected lead magnets instead of choosing by array order", () => {
  const description = "Квартира с отдельной спальней 13,1 м² и кухней-гостиной 18,2 м². Воронеж, Центральный район. Сдача — IV квартал 2027. ДДУ с эскроу. Предчистовая отделка: стяжка пола и штукатурка стен. До школы № 12 — 8 минут пешком, до детского сада № 4 — 6 минут пешком, до остановки Центральная — 4 минуты пешком. Подойдёт паре, которой важно разделить личное и общее пространство. Напишите в чат — отправлю «Подробная презентация ЖК»: планировки и условия покупки.";
  const report = evaluateNewBuildCopyAcceptance({
    content: content(description, "Пара, которой нужна отдельная спальня"),
    facts: completeFacts,
    asOf: at,
    buyerBrief,
    leadMagnetAssets: [leadMagnetAssets[0]!, leadMagnetAssets[0]!],
    passportVersion,
  });
  assert.equal(report.checks.find((check) => check.id === "L1_READY_LEAD_MAGNET")?.passed, false);
  assert.ok(report.hardBlockers.includes("multiple_owner_selected_lead_magnets"));
  assert.notEqual(report.status, "READY");
});


test("new-build acceptance requires the configured personal broker identity and responsibility", () => {
  const brokerPersona = {
    fullName: "Анна Смирнова",
    role: "персональный брокер",
    responsibility: "сопровождение сделки",
  };
  const withoutBroker = evaluateNewBuildCopyAcceptance({
    content: content("Отдельная спальня 13,1 м² и кухня-гостиная 18,2 м². Воронеж, Центральный район. Сдача — IV квартал 2027. ДДУ с эскроу. Предчистовая отделка: стяжка пола и штукатурка стен. До школы № 12 — 8 минут пешком, до детского сада № 4 — 6 минут пешком, до остановки Центральная — 4 минуты пешком. Подойдёт паре, которой важно разделить личное и общее пространство. Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю «Подробная презентация ЖК»: планировку с размерами и условия сделки."),
    facts: completeFacts, asOf: at, buyerBrief, leadMagnetAssets, passportVersion, brokerPersona,
  });
  assert.equal(withoutBroker.checks.find((check) => check.id === "C3_PERSONAL_BROKER")?.passed, false);
  assert.ok(withoutBroker.hardBlockers.includes("configured_broker_profile_missing_from_copy"));

  const withBroker = evaluateNewBuildCopyAcceptance({
    content: content("Отдельная спальня 13,1 м² и кухня-гостиная 18,2 м². Воронеж, Центральный район. Сдача — IV квартал 2027. ДДУ с эскроу. Предчистовая отделка: стяжка пола и штукатурка стен. До школы № 12 — 8 минут пешком, до детского сада № 4 — 6 минут пешком, до остановки Центральная — 4 минуты пешком. Подойдёт паре, которой важно разделить личное и общее пространство. За сопровождение сделки отвечает Анна Смирнова, персональный брокер. Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю «Подробная презентация ЖК»: планировку с размерами и условия сделки."),
    facts: completeFacts, asOf: at, buyerBrief, leadMagnetAssets, passportVersion, brokerPersona,
  });
  assert.equal(withBroker.checks.find((check) => check.id === "C3_PERSONAL_BROKER")?.passed, true);
  assert.ok(!withBroker.hardBlockers.includes("configured_broker_profile_missing_from_copy"));

  const splitBrokerDetails = evaluateNewBuildCopyAcceptance({
    content: content("Отдельная спальня 13,1 м² и кухня-гостиная 18,2 м². Воронеж, Центральный район. Сдача — IV квартал 2027. ДДУ с эскроу. Предчистовая отделка: стяжка пола и штукатурка стен. До школы № 12 — 8 минут пешком, до детского сада № 4 — 6 минут пешком, до остановки Центральная — 4 минуты пешком. Подойдёт паре, которой важно разделить личное и общее пространство. За сопровождение сделки отвечает Анна Смирнова.\n\nПерсональный брокер. Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю «Подробная презентация ЖК»: планировку с размерами и условия сделки."),
    facts: completeFacts, asOf: at, buyerBrief, leadMagnetAssets, passportVersion, brokerPersona,
  });
  assert.equal(splitBrokerDetails.checks.find((check) => check.id === "C3_PERSONAL_BROKER")?.passed, false);
  assert.ok(splitBrokerDetails.hardBlockers.includes("configured_broker_profile_missing_from_copy"));
});


test("Buyer Brief audience context is enough for JTBD diagnostics without a duplicate audience field", () => {
  const draft = content("Отдельная спальня 13,1 м² позволяет отделить место для сна от общей зоны.");
  delete draft.audience;
  const report = evaluateNewBuildCopyAcceptance({
    content: draft,
    facts: [fact("bedroomAreaM2", 13.1)],
    buyerBrief: {
      audienceContext: "Покупатель ищет квартиру с отдельной спальней",
      primaryGoal: "Разделить место для сна и общую зону",
    },
  });
  assert.equal(
    report.checks.find((check) => check.id === "J1_SEGMENT_AND_JOB")?.passed,
    true,
    "the Buyer Brief already contains audience context and should not require the same value twice",
  );
});

test("a source-linked buyer-task hypothesis can support JTBD when Buyer Brief is absent", () => {
  const draft = content("Отдельная спальня площадью 13,1 м² позволяет отделить место для сна от общей зоны.");
  delete draft.audience;
  draft.title = "Отдельная спальня 13,1 м²";
  draft.generator = {
    promptVersion: "test",
    strategyMap: {
      buyerNeed: null,
      primaryArgument: "Отдельная спальня помогает разделить личное и общее пространство",
      supportingFactKeys: ["bedroomAreaM2"],
      objectionAddressed: null,
      narrativeLogic: "Сначала показать отдельную спальню, затем объяснить её практическую роль",
      buyerHypothesis: {
        statement: "Покупатель может искать разделение места для сна и общей зоны",
        evidenceReferences: ["bedroomAreaM2"],
        confidence: "LOW",
      },
    },
  };
  const report = evaluateNewBuildCopyAcceptance({
    content: draft,
    facts: [fact("bedroomAreaM2", 13.1)],
    asOf: at,
  });
  assert.equal(report.checks.find((check) => check.id === "J1_SEGMENT_AND_JOB")?.passed, true);
  assert.equal(report.checks.find((check) => check.id === "J2_COPY_ALIGNS_WITH_JOB")?.passed, true);
  assert.ok(report.checks.find((check) => check.id === "J1_SEGMENT_AND_JOB")?.evidence
    .some((item) => item.includes("provisional_buyer_hypothesis")));
  assert.ok(report.status !== "READY", "an editorial hypothesis must not override missing publication evidence");
});

test("an ungrounded buyer-task hypothesis does not satisfy JTBD", () => {
  const draft = content("Отдельная спальня площадью 13,1 м² позволяет отделить место для сна от общей зоны.");
  delete draft.audience;
  draft.generator = {
    promptVersion: "test",
    strategyMap: {
      buyerNeed: null,
      primaryArgument: "Отдельная спальня помогает разделить личное и общее пространство",
      supportingFactKeys: ["bedroomAreaM2"],
      objectionAddressed: null,
      narrativeLogic: "Сначала показать отдельную спальню, затем объяснить её практическую роль",
      buyerHypothesis: {
        statement: "Покупатель ищет квартиру рядом с университетом",
        evidenceReferences: ["unverified-university-source"],
        confidence: "LOW",
      },
    },
  };
  const report = evaluateNewBuildCopyAcceptance({
    content: draft,
    facts: [fact("bedroomAreaM2", 13.1)],
    asOf: at,
  });
  assert.equal(report.checks.find((check) => check.id === "J1_SEGMENT_AND_JOB")?.passed, false);
  assert.equal(report.checks.find((check) => check.id === "J2_COPY_ALIGNS_WITH_JOB")?.passed, false);
});


test("Buyer Brief JTBD does not pass when practical-use explanation switches to an unrelated fact", () => {
  const draft = content(
    "Отдельная спальня 13,1 м². Двор без автомобилей позволяет организовать пространство для отдыха. Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю «Подробная презентация ЖК»: планировку с размерами и условия сделки.",
    "Пара, которой нужна отдельная спальня",
  );
  const report = evaluateNewBuildCopyAcceptance({
    content: draft,
    facts: [
      fact("bedroomAreaM2", 13.1),
      fact("courtyard", "Двор без автомобилей"),
    ],
    asOf: at,
    buyerBrief: {
      audienceContext: "Пара, которой нужна отдельная спальня",
      primaryGoal: "Найти квартиру с отдельной спальней",
      concerns: ["Нужно отделить место для сна от общей зоны"],
    },
  });
  assert.equal(report.checks.find((check) => check.id === "J1_SEGMENT_AND_JOB")?.passed, true);
  assert.equal(report.checks.find((check) => check.id === "H2_SEGMENT_HOOK")?.passed, true);
  assert.equal(
    report.checks.find((check) => check.id === "J2_COPY_ALIGNS_WITH_JOB")?.passed,
    false,
    "a grounded courtyard explanation must not stand in for explaining the buyer-relevant bedroom fact",
  );

  const aligned = evaluateNewBuildCopyAcceptance({
    content: content(
      "Отдельная спальня 13,1 м² позволяет отделить место для сна от общей зоны. Двор без автомобилей. Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю «Подробная презентация ЖК»: планировку с размерами и условия сделки.",
      "Пара, которой нужна отдельная спальня",
    ),
    facts: [
      fact("bedroomAreaM2", 13.1),
      fact("courtyard", "Двор без автомобилей"),
    ],
    asOf: at,
    buyerBrief: {
      audienceContext: "Пара, которой нужна отдельная спальня",
      primaryGoal: "Найти квартиру с отдельной спальней",
      concerns: ["Нужно отделить место для сна от общей зоны"],
    },
  });
  assert.equal(
    aligned.checks.find((check) => check.id === "J2_COPY_ALIGNS_WITH_JOB")?.passed,
    true,
    "the practical-use explanation should pass when it develops the same buyer-relevant bedroom fact",
  );
});


test("new-build hook does not prioritize a preference over a grounded primary buyer goal", () => {
  const report = evaluateNewBuildCopyAcceptance({
    content: {
      ...content(
        "Кладовая предусмотрена и позволяет хранить сезонные вещи. Напишите в чат «ПРЕЗЕНТАЦИЯ».",
        "Покупатель ищет квартиру с отдельной спальней",
      ),
      title: "Кладовая предусмотрена для хранения сезонных вещей",
    },
    facts: [...completeFacts, fact("storage", "Кладовая предусмотрена")],
    asOf: at,
    buyerBrief: {
      audienceContext: "Покупатель ищет квартиру с отдельной спальней",
      primaryGoal: "Найти квартиру с отдельной спальней",
      hardRequirements: ["Отдельная спальня"],
      preferences: ["Наличие кладовой"],
    },
  });
  assert.equal(
    report.checks.find((check) => check.id === "H1_FIRST_SCREEN")?.passed,
    false,
    "a storage preference must not validate the headline while the primary bedroom need is available and omitted",
  );
  assert.equal(
    report.checks.find((check) => check.id === "H2_SEGMENT_HOOK")?.passed,
    false,
    "the first screen must express the highest-priority grounded buyer need",
  );
  assert.equal(
    report.checks.find((check) => check.id === "J2_COPY_ALIGNS_WITH_JOB")?.passed,
    false,
    "practical storage copy must not be treated as fulfilling the separate-bedroom job",
  );
});


test("new-build hook does not count a primary-need fact hidden in the second sentence", () => {
  const report = evaluateNewBuildCopyAcceptance({
    content: {
      ...content(
        "Кладовая предусмотрена и позволяет хранить сезонные вещи. Отдельная спальня 13,1 м² позволяет отделить место для сна от общей зоны. Напишите в чат «ПРЕЗЕНТАЦИЯ».",
        "Покупатель ищет квартиру с отдельной спальней",
      ),
      title: "Отдельная спальня 13,1 м²",
    },
    facts: [...completeFacts, fact("storage", "Кладовая предусмотрена")],
    asOf: at,
    buyerBrief: {
      audienceContext: "Покупатель ищет квартиру с отдельной спальней",
      primaryGoal: "Найти квартиру с отдельной спальней",
      hardRequirements: ["Отдельная спальня"],
      preferences: ["Наличие кладовой"],
    },
  });
  assert.equal(
    report.checks.find((check) => check.id === "H2_SEGMENT_HOOK")?.passed,
    false,
    "the first visible sentence must carry the primary buyer need; a later sentence cannot rescue a secondary-feature opener",
  );
});

test("acceptance recognizes the full legal name Договор долевого участия", () => {
  const facts = completeFacts.map((item) => item.key === "dealScheme"
    ? { ...item, value: "Договор долевого участия" }
    : item);
  const description = "Квартира с отдельной спальней 13,1 м² и кухней-гостиной 18,2 м². Договор долевого участия. Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю «Подробная презентация ЖК»: планировку с размерами и условия сделки.";
  const report = evaluateNewBuildCopyAcceptance({
    content: content(description),
    facts,
    asOf: at,
    buyerBrief,
    leadMagnetAssets,
    passportVersion,
  });
  assert.ok(!report.hardBlockers.includes("mandatory_field_missing:deal"));
  assert.ok(!report.managerQuestions.some((question) => question.includes("схема сделки")));
});

test("numeric fact matching rejects a smaller value embedded in a larger number", () => {
  const report = evaluateNewBuildCopyAcceptance({
    content: {
      ...content("Общая площадь квартиры — 113,1 м². Планировка позволяет разделить личное и общее пространство. Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю «Подробная презентация ЖК»: планировку с размерами и условия сделки."),
      title: "Отдельная спальня 13,1 м²",
    },
    facts: [fact("bedroomAreaM2", 13.1)],
    asOf: at,
    buyerBrief: {
      audienceContext: "Покупатель ищет квартиру с отдельной спальней",
      primaryGoal: "Нужна планировка с отдельной спальней",
    },
  });
  assert.equal(
    report.checks.find((check) => check.id === "H2_SEGMENT_HOOK")?.passed,
    false,
    "113,1 must not be treated as evidence for a 13,1 m² bedroom",
  );
  assert.equal(
    report.checks.find((check) => check.id === "H1_FIRST_SCREEN")?.passed,
    false,
    "a larger unrelated number must not satisfy the first-screen fact requirement",
  );
});

test("numeric fact matching accepts exact decimal values with comma or dot", () => {
  const withComma = evaluateNewBuildCopyAcceptance({
    content: content("Отдельная спальня 13,1 м² позволяет разделить личное и общее пространство."),
    facts: [fact("bedroomAreaM2", 13.1)],
    asOf: at,
    buyerBrief: {
      audienceContext: "Покупатель ищет квартиру с отдельной спальней",
      primaryGoal: "Нужна планировка с отдельной спальней",
    },
  });
  const withDot = evaluateNewBuildCopyAcceptance({
    content: content("Отдельная спальня 13.1 м² позволяет разделить личное и общее пространство."),
    facts: [fact("bedroomAreaM2", 13.1)],
    asOf: at,
    buyerBrief: {
      audienceContext: "Покупатель ищет квартиру с отдельной спальней",
      primaryGoal: "Нужна планировка с отдельной спальней",
    },
  });
  assert.ok(withComma.checks.find((check) => check.id === "H2_SEGMENT_HOOK")?.passed);
  assert.ok(withDot.checks.find((check) => check.id === "H2_SEGMENT_HOOK")?.passed);
});
