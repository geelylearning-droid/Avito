import assert from "node:assert/strict";
import test from "node:test";
import { analyzeDescriptionIntelligence, countPrimaryCtaActions, extractCtaSentences, isOperationallyReadyLeadMagnet } from "../src/application/content/description-intelligence.js";
import { analyzeSemanticCoverage, isVerifiedFactExpressedInText } from "../src/application/content/semantic-intelligence.js";
import type { ContentVersion } from "../src/domain/model.js";

const at = "2026-11-09T10:00:00.000Z";
const facts = [
  { key: "rooms", value: 2, provenance: { source: "operator" as const, observedAt: at, verifiedAt: at } },
  { key: "areaM2", value: 56, provenance: { source: "operator" as const, observedAt: at, verifiedAt: at } },
  { key: "layout", value: "кухня-гостиная 18 м²", provenance: { source: "operator" as const, observedAt: at, verifiedAt: at } },
  { key: "transport", value: "12 минут пешком до метро", provenance: { source: "operator" as const, observedAt: at, verifiedAt: at } },
];
test("CTA detection does not mistake the noun арендный спрос for a buyer action", () => {
  const description = "Это исходный параметр для сравнения локации; арендный спрос пока не подтверждён. Спросите менеджера в чате о составе расчёта.";
  assert.deepEqual(extractCtaSentences(description), ["Спросите менеджера в чате о составе расчёта"]);
  assert.equal(countPrimaryCtaActions(description), 1);
});

function content(description: string, claims: ContentVersion["claims"] = []): ContentVersion {
  return { id: "c1", propertyId: "p1", title: "2-комнатная квартира, 56 м²", description, sellingPoints: [], claims, complianceStatus: "PENDING", createdAt: at };
}

test("Russian decimal commas in apartment area copy remain linked to trusted facts", () => {
  const area = { key: "areaM2", value: 33.2, provenance: { source: "operator" as const, observedAt: at, verifiedAt: at } };
  const kitchen = { key: "kitchenAreaM2", value: 16.8, provenance: { source: "operator" as const, observedAt: at, verifiedAt: at } };
  assert.equal(isVerifiedFactExpressedInText(area, "Квартира площадью 33,2 м²."), true);
  assert.equal(isVerifiedFactExpressedInText(kitchen, "Кухня-гостиная — 16,8 м²."), true);
});

test("Buyer Brief preserves operator priorities and only maps trusted, unambiguous property evidence", () => {
  const result = analyzeDescriptionIntelligence({
    content: content("Кухня-гостиная 18 м². Напишите для просмотра."),
    facts: [
      ...facts,
      { key: "priceRubles", value: 8_500_000, provenance: { source: "operator" as const, observedAt: at, verifiedAt: at } },
      { key: "renovation", value: "без отделки", provenance: { source: "ai" as const, observedAt: at } },
    ],
    buyerBrief: {
      audienceContext: "Покупатель с индивидуальным запросом на первую квартиру",
      primaryGoal: "Подобрать квартиру с понятной стоимостью",
      hardRequirements: ["Нужна цена в пределах бюджета"],
      preferences: ["Важна удобная планировка"],
      concerns: ["Беспокоит состояние ремонта", "Нужен подтверждённый маршрут до метро"],
    },
  });
  assert.equal(result.buyerBrief.supplied, true);
  assert.equal(result.buyerBrief.audienceContext, "Покупатель с индивидуальным запросом на первую квартиру");
  assert.deepEqual(result.buyerBrief.items.map((item) => item.classification), [
    "PRIMARY_GOAL", "HARD_REQUIREMENT", "PREFERENCE", "CONCERN", "CONCERN",
  ]);
  assert.equal(result.buyerBrief.items[0]?.statement, "Подобрать квартиру с понятной стоимостью");
  assert.deepEqual(result.buyerBrief.items[0]?.evidenceFactKeys, ["priceRubles"]);
  assert.equal(result.buyerBrief.items[0]?.evidenceStatus, "GROUNDED");
  assert.ok(result.buyerBrief.items[0]?.groundedCopyDirection);
  assert.deepEqual(result.buyerBrief.items[1]?.evidenceFactKeys, ["priceRubles"]);
  assert.equal(result.buyerBrief.items[1]?.evidenceStatus, "GROUNDED");
  assert.equal(result.buyerBrief.items[2]?.evidenceStatus, "GROUNDED");
  assert.deepEqual(result.buyerBrief.items[2]?.evidenceFactKeys, ["rooms", "areaM2", "layout"]);
  assert.equal(result.buyerBrief.items[3]?.evidenceStatus, "AMBIGUOUS");
  assert.deepEqual(result.buyerBrief.items[3]?.evidenceFactKeys, []);
  assert.ok(result.buyerBrief.items[3]?.followUpQuestion);
  assert.deepEqual(result.buyerBrief.items[4]?.evidenceFactKeys, ["transport"]);
  assert.equal(result.buyerBrief.items[4]?.evidenceStatus, "GROUNDED");
});

test("explicit Buyer Brief priorities override defaults and add missing buyer-specific verification questions", () => {
  const result = analyzeDescriptionIntelligence({
    content: { ...content("Квартира. Напишите для просмотра."), audience: "Инвестор" },
    facts: [facts[0]!],
    buyerBrief: {
      hardRequirements: ["Обязателен лифт"],
      preferences: ["Важна площадь квартиры"],
      concerns: ["Беспокоит состояние ремонта"],
    },
  });
  const byKey = new Map(result.buyerFit.verificationQuestions.map((question) => [question.factKey, question]));
  assert.equal(byKey.get("elevator")?.priority, "CRITICAL");
  assert.equal(byKey.get("elevator")?.requirement, "HARD_REQUIREMENT");
  assert.equal(byKey.has("floor"), false);
  assert.match(byKey.get("elevator")?.priorityReason ?? "", /оператор/i);
  assert.equal(byKey.get("renovation")?.priority, "HIGH");
  assert.equal(byKey.get("renovation")?.requirement, "CONCERN");
  assert.equal(byKey.get("areaM2")?.priority, "NORMAL");
  assert.equal(byKey.get("areaM2")?.requirement, "PREFERENCE");
  assert.ok(result.buyerFit.verificationQuestions.findIndex((question) => question.factKey === "elevator")
    < result.buyerFit.verificationQuestions.findIndex((question) => question.factKey === "priceRubles"));
});

test("Buyer Brief refuses ambiguous duplicate evidence and preserves custom audience without segment stereotypes", () => {
  const result = analyzeDescriptionIntelligence({
    content: content("Кухня-гостиная 18 м². Напишите для просмотра."),
    facts: [
      ...facts,
      { key: "priceRubles", value: 8_500_000, provenance: { source: "operator" as const, observedAt: at, verifiedAt: at } },
      { key: "priceRubles", value: 9_000_000, provenance: { source: "operator" as const, observedAt: at, verifiedAt: at } },
    ],
    buyerBrief: {
      audienceContext: "Удалённый специалист, которому важен конкретный сценарий работы из дома",
      hardRequirements: ["Нужна понятная стоимость"],
    },
  });
  assert.equal(result.buyerFit.segment, "GENERAL");
  assert.equal(result.buyerBrief.items[0]?.evidenceStatus, "AMBIGUOUS");
  assert.deepEqual(result.buyerBrief.items[0]?.evidenceFactKeys, []);
  assert.ok(result.buyerBrief.items[0]?.evidenceGaps.includes("priceRubles"));
});

test("explicit Buyer Brief facts become relevant arguments even without a broad audience segment", () => {
  const result = analyzeDescriptionIntelligence({
    content: content("Пассажирский лифт в доме. Квартира. Напишите для просмотра."),
    facts: [
      { key: "elevator", value: "пассажирский лифт", provenance: { source: "operator" as const, observedAt: at, verifiedAt: at } },
    ],
    buyerBrief: {
      hardRequirements: ["Обязателен лифт"],
      concerns: ["Беспокоит состояние ремонта"],
    },
  });
  assert.equal(result.buyerFit.audience, undefined);
  assert.equal(result.buyerFit.segment, "GENERAL");
  assert.ok(result.buyerFit.relevantFactKeys.includes("elevator"));
  assert.ok(result.buyerFit.argumentHypotheses.some((item) => item.factKey === "elevator" && item.buyerNeed === "проверить наличие лифта"));
  assert.ok(result.buyerFit.expressedFactKeys.includes("elevator"));
  const byKey = new Map(result.buyerFit.verificationQuestions.map((question) => [question.factKey, question]));
  assert.equal(byKey.has("elevator"), false);
  assert.equal(byKey.get("renovation")?.priority, "HIGH");
  assert.equal(byKey.get("renovation")?.requirement, "CONCERN");
  assert.equal(result.buyerFit.verificationQuestions[0]?.factKey, "renovation");
});

test("Buyer Brief keeps price per square metre separate from total property price", () => {
  const result = analyzeDescriptionIntelligence({
    content: content("Цена за квадратный метр — отдельный критерий покупателя. Напишите в чат."),
    facts: [
      { key: "pricePerM2", value: 145000, provenance: { source: "operator" as const, observedAt: at, verifiedAt: at } },
      { key: "priceRubles", value: 8500000, provenance: { source: "operator" as const, observedAt: at, verifiedAt: at } },
    ],
    buyerBrief: { hardRequirements: ["Цена за квадратный метр не выше рыночной"] },
  });
  assert.deepEqual(result.buyerBrief.items[0]?.evidenceFactKeys, ["pricePerM2"]);
  assert.ok(result.buyerFit.relevantFactKeys.includes("pricePerM2"));
  assert.equal(result.buyerFit.relevantFactKeys.includes("priceRubles"), false);
  assert.equal(result.buyerFit.verificationQuestions.some((question) => question.factKey === "pricePerM2"), false);
  const priceArgument = result.buyerFit.argumentHypotheses.find((item) => item.factKey === "pricePerM2");
  assert.ok(priceArgument);
  assert.match(priceArgument.suggestedCopy, /145.?000 ₽\/м²/);
  assert.equal(priceArgument.evidenceClass, "VERIFIED_FACT_EDITORIAL_HYPOTHESIS");

});

test("buyer-specific kitchen and bedroom areas become concrete arguments without a broad audience", () => {
  const result = analyzeDescriptionIntelligence({
    content: content("Квартира в ЖК Пример. Напишите в чат."),
    facts: [
      { key: "kitchenAreaM2", value: 14.2, provenance: { source: "operator" as const, observedAt: at, verifiedAt: at } },
      { key: "bedroomAreaM2", value: 12.6, provenance: { source: "operator" as const, observedAt: at, verifiedAt: at } },
    ],
    buyerBrief: {
      preferences: ["Важна площадь кухни", "Нужна отдельная спальня"],
    },
  });
  assert.equal(result.buyerFit.segment, "GENERAL");
  assert.ok(result.buyerFit.relevantFactKeys.includes("kitchenAreaM2"));
  assert.ok(result.buyerFit.relevantFactKeys.includes("bedroomAreaM2"));
  assert.match(result.buyerFit.argumentHypotheses.find((item) => item.factKey === "kitchenAreaM2")?.suggestedCopy ?? "", /Площадь кухни — 14,2 м²/);
  assert.match(result.buyerFit.argumentHypotheses.find((item) => item.factKey === "bedroomAreaM2")?.suggestedCopy ?? "", /Площадь спальни — 12,6 м²/);
});

test("family Buyer Brief links canonical kitchen-living and separate-bedroom facts", () => {
  const result = analyzeDescriptionIntelligence({
    content: content("ЖК Пример. Спальни 14,2 м² и 11,8 м². Кухня-гостиная 19,6 м²."),
    facts: [
      { key: "rooms", value: 2, provenance: { source: "operator" as const, observedAt: at, verifiedAt: at } },
      { key: "areaM2", value: 61.4, provenance: { source: "operator" as const, observedAt: at, verifiedAt: at } },
      { key: "kitchenLivingAreaM2", value: 19.6, provenance: { source: "operator" as const, observedAt: at, verifiedAt: at } },
      { key: "bedroomOneAreaM2", value: 14.2, provenance: { source: "operator" as const, observedAt: at, verifiedAt: at } },
      { key: "bedroomTwoAreaM2", value: 11.8, provenance: { source: "operator" as const, observedAt: at, verifiedAt: at } },
    ],
    buyerBrief: {
      primaryGoal: "Получить отдельные спальни и общее семейное пространство",
      hardRequirements: ["Две отдельные спальни", "Кухня-гостиная"],
    },
  });

  const primaryGoal = result.buyerBrief.items[0]!;
  assert.equal(primaryGoal.evidenceStatus, "GROUNDED");
  assert.ok(primaryGoal.evidenceFactKeys.includes("kitchenLivingAreaM2"));
  assert.ok(primaryGoal.evidenceFactKeys.includes("bedroomOneAreaM2"));
  assert.ok(primaryGoal.evidenceFactKeys.includes("bedroomTwoAreaM2"));

  const kitchenRequirement = result.buyerBrief.items.find((item) => item.statement === "Кухня-гостиная")!;
  assert.deepEqual(kitchenRequirement.evidenceFactKeys, ["kitchenLivingAreaM2"]);
});

test("Buyer Brief university proximity maps to the exact university-distance fact", () => {
  const result = analyzeDescriptionIntelligence({
    content: content("ЖК Пример. До университета — 900 м."),
    facts: [
      { key: "universityDistanceM", value: 900, provenance: { source: "operator" as const, observedAt: at, verifiedAt: at } },
    ],
    buyerBrief: {
      preferences: ["Близость к университету"],
    },
  });

  assert.equal(result.buyerBrief.items[0]?.evidenceStatus, "GROUNDED");
  assert.deepEqual(result.buyerBrief.items[0]?.evidenceFactKeys, ["universityDistanceM"]);
});

test("missing Buyer Brief keeps the conservative existing BuyerFit behavior", () => {
  const result = analyzeDescriptionIntelligence({
    content: content("Кухня-гостиная 18 м². Напишите для просмотра."),
    facts,
  });
  assert.equal(result.buyerBrief.supplied, false);
  assert.equal(result.buyerBrief.items.length, 0);
  assert.match(result.buyerBrief.limitation, /эвристик/);
});

test("competitor phrase prevalence is frequency only, never a performance label", () => {
  const result = analyzeSemanticCoverage({
    description: "Уютная квартира. Кухня-гостиная 18 м². Напишите, чтобы договориться о просмотре.",
    facts,
    competitorPhrases: [{ phrase: "уютная квартира", listingCount: 70, sampleSize: 100 }],
  });
  assert.equal(result.competitorObservations[0]?.prevalence, 0.7);
  assert.equal(result.competitorObservations[0]?.status, "FREQUENCY_ONLY");
  assert.equal(result.terms.find((term) => term.source === "COMPETITOR_OBSERVATION")?.status, "OBSERVED_ONLY");
  assert.ok(result.unsupportedTerms.includes("уютная квартира"));
  const diagnostic = analyzeDescriptionIntelligence({
    content: content("Уютная квартира. Кухня-гостиная 18 м². Напишите для просмотра."),
    facts,
    competitorPhrases: [{ phrase: "уютная квартира", listingCount: 70, sampleSize: 100 }],
  });
  assert.equal(diagnostic.verdict, "REVIEW");
  assert.ok(diagnostic.quality.issues.some((issue) => issue.code === "unsupported_semantic_terms"));
});

test("semantics distinguishes grounded facts from buyer query fragments needing verification", () => {
  const result = analyzeSemanticCoverage({
    description: "Двухкомнатная квартира, кухня-гостиная 18 м².",
    facts,
    searchIntent: "двухкомнатная квартира рядом с парком",
  });
  assert.ok(result.terms.some((term) => term.term === "парком" && term.status === "NEEDS_VERIFICATION"));
  assert.ok(result.terms.some((term) => term.term === "двухкомнатная" && term.status === "GROUNDED"));
  assert.ok(result.terms.some((term) => term.term === "кухня-гостиная 18 м²" && term.status === "GROUNDED"));
});

test("description quality requires a fact-based hook and one clear CTA", () => {
  const result = analyzeDescriptionIntelligence({
    content: content("Уютная квартира. Площадь 56 м², кухня-гостиная 18 м². Напишите в чат, чтобы договориться о просмотре."),
    facts,
  });
  assert.equal(result.quality.hook.type, "GENERIC");
  assert.equal(result.quality.cta.present, true);
  assert.ok(result.quality.issues.some((issue) => issue.code === "hook_not_grounded"));
});

test("missing CTA always requires work even when no operational asset is attached", () => {
  const result = analyzeDescriptionIntelligence({
    content: content("Кухня-гостиная 18 м² отделена от спальни и образует отдельную общую зону."),
    facts,
  });
  assert.equal(result.quality.cta.present, false);
  assert.ok(result.quality.issues.some((issue) => issue.code === "cta_missing"));
  const ctaDimension = result.quality.dimensions.find((dimension) => dimension.key === "CTA");
  assert.equal(ctaDimension?.status, "NEEDS_WORK");
  assert.match(ctaDimension?.explanation ?? "", /обязательный CTA/i);
  assert.match(ctaDimension?.recommendation ?? "", /получить подробную презентацию ЖК/i);
});

test("missing CTA is reviewed when a ready buyer deliverable is attached", () => {
  const result = analyzeDescriptionIntelligence({
    content: content("Кухня-гостиная 18 м² отделена от спальни и образует отдельную общую зону."),
    facts,
    leadMagnetAssets: [{
      kind: "PRESENTATION",
      title: "Презентация ЖК",
      ready: true,
      approved: true,
      deliverable: true,
      deliverableSummary: "Подробная презентация жилого комплекса",
      operationalEvidence: {
        passportMediaId: "media-presentation",
        passportArtifactId: "artifact-presentation",
        passportVersionId: "passport-version-1",
        passportVersion: 1,
        assetLocator: "artifact:artifact-presentation",
        sha256: "a".repeat(64),
      },
    }],
  });
  assert.ok(result.quality.issues.some((issue) => issue.code === "cta_missing"));
  assert.equal(result.quality.dimensions.find((dimension) => dimension.key === "CTA")?.status, "NEEDS_WORK");
});

test("presentation CTA is required independently of synthetic asset metadata", () => {
  const result = analyzeDescriptionIntelligence({
    content: content("Кухня-гостиная 18 м² отделена от спальни и образует отдельную общую зону."),
    facts,
    leadMagnetAssets: [{
      kind: "PRESENTATION",
      title: "Демо-презентация ЖК",
      ready: true,
      approved: true,
      deliverable: true,
      deliverableSummary: "Демонстрационная презентация",
      operationalEvidence: {
        passportMediaId: "media-demo",
        passportArtifactId: "artifact-demo",
        assetLocator: "artifact:artifact-demo",
        sha256: "b".repeat(64),
        syntheticOnly: true,
      },
    }],
  });
  assert.ok(result.quality.issues.some((issue) => issue.code === "cta_missing"));
  assert.equal(result.quality.dimensions.find((dimension) => dimension.key === "CTA")?.status, "NEEDS_WORK");
});

test("presentation offer does not require generator-side asset readiness evidence", () => {
  const result = analyzeDescriptionIntelligence({
    content: content("Кухня-гостиная 18 м². Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю подробную презентацию ЖК."),
    facts,
  });
  assert.equal(result.quality.cta.present, true);
  assert.equal(result.quality.issues.some((issue) => issue.code === "lead_magnet_unavailable"), false);
  assert.equal(result.quality.issues.some((issue) => issue.code === "cta_generic"), false);
  assert.equal(result.quality.issues.some((issue) => issue.code === "multiple_cta"), false);
  assert.equal(result.quality.dimensions.find((dimension) => dimension.key === "CTA")?.status, "GOOD");
});

test("rhetorical-question hooks are reviewed even when they mention a verified fact", () => {
  const result = analyzeDescriptionIntelligence({
    content: content("Нужна ли вам кухня-гостиная 18 м²? Это общая зона для повседневных дел. Напишите в чат, чтобы договориться о просмотре."),
    facts,
  });
  assert.ok(result.quality.issues.some((issue) => issue.code === "hook_rhetorical_question"));
  assert.equal(result.quality.dimensions.find((dimension) => dimension.key === "HOOK_SPECIFICITY")?.status, "NEEDS_WORK");
  assert.equal(result.verdict, "REVIEW");
});

test("description avoids repeating facts already shown in structured characteristics", () => {
  const clean = analyzeDescriptionIntelligence({
    content: content("Ниша в прихожей позволяет организовать встроенное хранение и не занимать полезную площадь комнаты. Напишите в чат."),
    facts,
    displayedCharacteristics: ["33,2 м²", "22/24 этаж", "6 490 000 ₽", "Предчистовая отделка"],
  });
  assert.equal(clean.characteristicsOverlap.status, "PASS");
  assert.equal(clean.quality.issues.some((issue) => issue.code === "characteristics_description_overlap"), false);

  const repeated = analyzeDescriptionIntelligence({
    content: content("Квартира площадью 33,2 м² расположена на 22/24 этаже. Цена — 6 490 000 ₽. Напишите в чат."),
    facts,
    displayedCharacteristics: ["33,2 м²", "22/24 этаж", "6 490 000 ₽"],
  });
  assert.equal(repeated.characteristicsOverlap.status, "REVIEW");
  assert.deepEqual(repeated.characteristicsOverlap.repeatedCharacteristics, ["33,2 м²", "22/24 этаж", "6 490 000 ₽"]);
  assert.ok(repeated.quality.issues.some((issue) => issue.code === "characteristics_description_overlap"));
  assert.equal(repeated.verdict, "REVIEW");

  const normalizedWhitespace = analyzeDescriptionIntelligence({
    content: content("Общая площадь — 33,2 м². Напишите в чат."),
    facts,
    displayedCharacteristics: ["33,2   м²"],
  });
  assert.equal(normalizedWhitespace.characteristicsOverlap.status, "REVIEW");

  const titleRepeat = analyzeDescriptionIntelligence({
    content: {
      ...content("Подойдёт для спокойной повседневной жизни. Напишите в чат."),
      title: "Квартира 56 м² на 7 этаже",
    },
    facts,
    displayedCharacteristics: ["56 м²", "7 этаж"],
  });
  assert.equal(titleRepeat.characteristicsOverlap.status, "REVIEW");
  assert.deepEqual(titleRepeat.characteristicsOverlap.repeatedCharacteristics, ["56 м²", "7 этаж"]);
  assert.ok(titleRepeat.quality.issues.some((issue) => issue.code === "characteristics_description_overlap"));
});

test("characteristics overlap is explicitly not checked when the structured section is absent", () => {
  const result = analyzeDescriptionIntelligence({
    content: content("Планировка позволяет организовать удобное хранение. Напишите в чат."),
    facts,
  });
  assert.equal(result.characteristicsOverlap.status, "NOT_CHECKED");
});

test("ready lead magnet is optional, and a promised unavailable asset is only an advisory", () => {
  const promised = analyzeDescriptionIntelligence({
    content: content("Кухня-гостиная 18 м². Напишите «Видео» — отправлю видеообзор квартиры."),
    facts,
  });
  assert.equal(promised.verdict, "REVIEW");
  const available = analyzeDescriptionIntelligence({
    content: content("Кухня-гостиная 18 м². Напишите «Видео» — отправлю видеообзор квартиры."),
    facts,
    leadMagnetAssets: [{ kind: "VIDEO", title: "Видеообзор", ready: true, approved: true, deliverable: true }],
  });
  assert.equal(available.verdict, "REVIEW", "Description Intelligence is diagnostic; boolean flags do not establish production readiness");
  const noOffer = analyzeDescriptionIntelligence({ content: content("Кухня-гостиная 18 м². Напишите, чтобы договориться о просмотре."), facts });
  assert.equal(noOffer.quality.leadMagnet.proposed, false);
});

test("separately keyed bedroom and kitchen-living areas substantiate their own numeric claims", () => {
  const bedroomOne = { key: "bedroomOneAreaM2", value: 14.2, provenance: { source: "operator" as const, observedAt: at, verifiedAt: at } };
  const bedroomTwo = { key: "bedroomTwoAreaM2", value: 11.8, provenance: { source: "operator" as const, observedAt: at, verifiedAt: at } };
  const kitchenLiving = { key: "kitchenLivingAreaM2", value: 19.6, provenance: { source: "operator" as const, observedAt: at, verifiedAt: at } };
  const result = analyzeDescriptionIntelligence({
    content: { ...content("Спальни 14,2 м² и 11,8 м² дают личное пространство. Кухня-гостиная 19,6 м² остаётся общей зоной."), title: "ЖК «Речной квартал»" },
    facts: [bedroomOne, bedroomTwo, kitchenLiving],
  });
  assert.deepEqual(result.factIntegrity.suspiciousNumericClaims, []);
  assert.equal(result.factIntegrity.status, "PASS");
});

test("unmatched numeric claims require review; unsupported declared claims block", () => {
  const suspicious = analyzeDescriptionIntelligence({
    content: content("Кухня-гостиная 18 м². До метро 3 минуты. Напишите для просмотра."),
    facts,
  });
  assert.ok(suspicious.factIntegrity.suspiciousNumericClaims.some((claim) => claim.includes("3 минуты")));
  const blocked = analyzeDescriptionIntelligence({
    content: content("Кухня-гостиная 18 м². Напишите для просмотра.", [{ claim: "view=на парк", provenance: { source: "ai", observedAt: at } }]),
    facts,
  });
  assert.equal(blocked.factIntegrity.status, "BLOCK");
});

test("quality is an explainable seven-dimension rubric, not a business KPI", () => {
  const result = analyzeDescriptionIntelligence({
    content: content("Кухня-гостиная 18 м². Напишите, чтобы договориться о просмотре."),
    facts,
  });
  assert.match(result.qualityDisclaimer, /не прогнозируют CTR/);
  assert.equal(result.quality.dimensions.length, 7);
  assert.deepEqual(result.quality.dimensions.map((item) => item.key), [
    "FACTUAL_SUPPORT", "BUYER_RELEVANCE", "HOOK_SPECIFICITY", "ARGUMENT_CHAIN",
    "SEMANTIC_COVERAGE", "READABILITY", "CTA",
  ]);
  for (const dimension of result.quality.dimensions) {
    assert.ok(dimension.explanation.length > 0);
    assert.ok(dimension.recommendation.length > 0);
    assert.ok(Array.isArray(dimension.evidence));
  }
  assert.equal("score" in result.quality, false);
});

test("clean factual Metropol-style draft receives dimension-level evidence without a synthetic KPI score", () => {
  const result = analyzeDescriptionIntelligence({
    content: {
      ...content("2-комнатная квартира площадью 56 м². Кухня-гостиная 18 м². До метро 12 минут пешком. Напишите в чат, чтобы договориться о просмотре.", [
        { claim: "rooms=2", provenance: { source: "operator" as const, observedAt: at } },
        { claim: "areaM2=56", provenance: { source: "operator" as const, observedAt: at } },
        { claim: "transport=12 минут пешком до метро", provenance: { source: "operator" as const, observedAt: at } },
      ]),
      audience: "Семья с детьми",
    },
    facts,
  });
  assert.equal(result.verdict, "PASS");
  assert.ok(result.quality.dimensions.some((item) => item.key === "FACTUAL_SUPPORT" && item.status === "GOOD"));
  assert.ok(result.quality.dimensions.some((item) => item.key === "HOOK_SPECIFICITY" && item.status === "GOOD"));
  assert.ok(result.quality.dimensions.some((item) => item.key === "CTA" && item.status === "GOOD"));
});

test("short draft with missing evidence reports not enough data instead of a misleading perfect result", () => {
  const result = analyzeDescriptionIntelligence({
    content: { ...content("Квартира. Напишите для просмотра."), title: "Квартира" },
    facts: [],
  });
  const factual = result.quality.dimensions.find((item) => item.key === "FACTUAL_SUPPORT");
  const buyer = result.quality.dimensions.find((item) => item.key === "BUYER_RELEVANCE");
  assert.equal(factual?.status, "NOT_ENOUGH_DATA");
  assert.equal(buyer?.status, "NOT_ENOUGH_DATA");
  assert.equal(result.quality.dimensions.find((item) => item.key === "HOOK_SPECIFICITY")?.status, "NOT_ENOUGH_DATA");
  assert.equal(result.quality.dimensions.find((item) => item.key === "ARGUMENT_CHAIN")?.status, "NOT_ENOUGH_DATA");
  assert.equal(result.quality.dimensions.length, 7);
  assert.equal("score" in result.quality, false);
});

test("semantic repetition is flagged as stuffing even when the phrase is grounded", () => {
  const result = analyzeDescriptionIntelligence({
    content: content("Двухкомнатная квартира. Двухкомнатная квартира, 56 м². Эта двухкомнатная квартира имеет кухню-гостиную 18 м². Двухкомнатная квартира ждёт вас. Напишите для просмотра."),
    facts,
    searchIntent: "двухкомнатная квартира",
  });
  assert.ok(result.quality.issues.some((issue) => issue.code === "semantic_stuffing"));
  const semantic = result.quality.dimensions.find((item) => item.key === "SEMANTIC_COVERAGE");
  assert.equal(semantic?.status, "NEEDS_WORK");
});


test("numeric fact matching is unit-specific and cannot borrow a number from another fact", () => {
  const result = analyzeDescriptionIntelligence({
    content: content("До метро 56 минут пешком. Напишите, чтобы договориться о просмотре."),
    facts,
  });
  assert.equal(result.quality.hook.type, "GENERIC");
  assert.ok(result.factIntegrity.suspiciousNumericClaims.some((claim) => claim.includes("56 минут")));
});

test("a normal layout mention is not mistaken for a promised floor-plan asset", () => {
  const result = analyzeDescriptionIntelligence({
    content: content("Кухня-гостиная 18 м² позволяет выделить место для обеденной зоны. Напишите, чтобы договориться о просмотре."),
    facts,
  });
  assert.equal(result.quality.leadMagnet.proposed, false);
  assert.equal(result.quality.leadMagnet.issues.length, 0);
});

test("generic CTA wording is flagged while a concrete buyer question remains acceptable", () => {
  const generic = analyzeDescriptionIntelligence({
    content: content("Кухня-гостиная 18 м². Напишите в чат, чтобы узнать подробнее."),
    facts,
  });
  assert.ok(generic.quality.issues.some((issue) => issue.code === "cta_generic"));
  assert.equal(generic.quality.dimensions.find((item) => item.key === "CTA")?.status, "NEEDS_WORK");

  const specific = analyzeDescriptionIntelligence({
    content: content("Кухня-гостиная 18 м². Напишите в чат, чтобы уточнить, какие работы входят в черновую отделку."),
    facts,
  });
  assert.equal(specific.quality.issues.some((issue) => issue.code === "cta_generic"), false);
  assert.equal(specific.quality.issues.some((issue) => issue.code === "multiple_cta"), false);
  assert.equal(specific.quality.cta.count, 1);
  assert.equal(specific.quality.dimensions.find((item) => item.key === "CTA")?.status, "GOOD");
});

test("CTA action count ignores action verbs in non-CTA body sentences", () => {
  const result = analyzeDescriptionIntelligence({
    content: content("Кухня-гостиная 18 м² позволяет получить больше пространства для общей зоны. После регистрации собственник может получить ключи по акту. Напишите в чат, чтобы договориться о просмотре."),
    facts,
  });
  assert.equal(result.quality.cta.count, 1);
  assert.equal(result.quality.issues.some((issue) => issue.code === "multiple_cta"), false);
});

test("CTA must be singular and placed at the end", () => {
  const multiple = analyzeDescriptionIntelligence({
    content: content("Кухня-гостиная 18 м². Напишите или позвоните, чтобы договориться о просмотре."),
    facts,
  });
  assert.ok(multiple.quality.issues.some((issue) => issue.code === "multiple_cta"));
  const misplaced = analyzeDescriptionIntelligence({
    content: content("Кухня-гостиная 18 м². Напишите для просмотра. В квартире также есть балкон."),
    facts,
  });
  assert.ok(misplaced.quality.issues.some((issue) => issue.code === "cta_not_final"));
});

test("verified numeric area and room count can support a factual hook", () => {
  const result = analyzeDescriptionIntelligence({
    content: content("Двухкомнатная квартира площадью 56 м². Кухня-гостиная 18 м². Напишите для просмотра."),
    facts,
  });
  assert.equal(result.quality.hook.type, "FACTUAL");
  assert.equal(result.factIntegrity.suspiciousNumericClaims.length, 0);
});


test("buyer-segment diagnostics show only verified arguments and missing facts", () => {
  const result = analyzeDescriptionIntelligence({
    content: {
      ...content("Двухкомнатная квартира с кухней-гостиной 18 м². 12 минут пешком до метро. Напишите для просмотра."),
      audience: "Семьи, которым важны комфорт и инфраструктура",
    },
    facts,
  });
  assert.equal(result.buyerFit.segment, "FAMILY");
  assert.ok(result.buyerFit.relevantFactKeys.includes("rooms"));
  assert.ok(result.buyerFit.expressedFactKeys.includes("rooms"));
  assert.ok(result.buyerFit.notExpressedFactKeys.includes("areaM2"));
  assert.ok(result.buyerFit.argumentHypotheses.some((item) => item.factKey === "rooms" && item.status === "EXPRESSED"));
  assert.ok(result.buyerFit.argumentHypotheses.some((item) => item.factKey === "areaM2" && item.status === "NOT_EXPRESSED"));
  assert.ok(result.buyerFit.argumentHypotheses.some((item) => item.factKey === "transport" && item.status === "EXPRESSED"));
  const areaArgument = result.buyerFit.argumentHypotheses.find((item) => item.factKey === "areaM2");
  assert.match(areaArgument?.editorialDirection ?? "", /не подменяйте/);
  assert.equal(areaArgument?.suggestedCopy, "Общая площадь — 56 м².");
  assert.equal(areaArgument?.evidenceClass, "VERIFIED_FACT_EDITORIAL_HYPOTHESIS");
  assert.equal(areaArgument?.effectiveness, "NOT_MEASURED");
  assert.ok(areaArgument?.caveat.includes("Не добавляйте"));
  assert.match(result.buyerFit.limitation, /эвристическая/);
});



test("buyer-fit report asks to verify missing and untrusted facts without inventing property claims", () => {
  const result = analyzeDescriptionIntelligence({
    content: {
      ...content("Двухкомнатная квартира, 56 м². Напишите для просмотра."),
      audience: "Семья с детьми",
    },
    facts: [...facts, {
      key: "school",
      value: "Школа № 12",
      provenance: { source: "ai" as const, observedAt: at },
    }],
  });
  const school = result.buyerFit.verificationQuestions.find((item) => item.factKey === "school");
  const kindergarten = result.buyerFit.verificationQuestions.find((item) => item.factKey === "kindergarten");
  assert.equal(school?.status, "UNVERIFIED");
  assert.equal(kindergarten?.status, "MISSING");
  assert.ok(school?.reason.includes("не имеет достаточного подтверждения"));
  assert.ok(kindergarten?.question.includes("конкретный детский сад"));
  assert.ok(!result.buyerFit.argumentHypotheses.some((item) => item.factKey === "school"));
});

test("semantic report separates grounded coverage by cluster and does not count competitor frequency as effectiveness", () => {
  const result = analyzeDescriptionIntelligence({
    content: content("Двухкомнатная квартира площадью 56 м². Напишите для просмотра."),
    facts,
    competitorPhrases: [{ phrase: "уютная квартира", listingCount: 14, sampleSize: 20 }],
  });
  const objectCluster = result.semantic.clusterSummary.find((item) => item.cluster === "OBJECT");
  assert.ok(objectCluster);
  assert.ok(objectCluster.groundedTerms >= 2);
  assert.ok(objectCluster.coveredGroundedTerms >= 2);
  const competitor = result.semantic.competitorObservations[0];
  assert.ok(competitor);
  assert.equal(competitor.prevalence, 0.7);
  assert.equal(competitor.status, "FREQUENCY_ONLY");
  assert.equal(result.semantic.terms.find((term) => term.source === "COMPETITOR_OBSERVATION")?.status, "OBSERVED_ONLY");
});


test("buyer search intent coverage recognizes Russian inflections without inventing facts", () => {
  const result = analyzeSemanticCoverage({
    description: "Двухкомнатная квартира. До метро 12 минут пешком.",
    facts,
    searchIntent: "двухкомнатной квартире рядом с метро",
  });
  const roomTerm = result.terms.find((term) => term.term === "двухкомнатной");
  const metroTerm = result.terms.find((term) => term.term === "метро");
  assert.equal(roomTerm?.status, "GROUNDED");
  assert.match(roomTerm?.note ?? "", /покрыт/);
  assert.equal(metroTerm?.status, "GROUNDED");
  assert.match(metroTerm?.note ?? "", /покрыт/);
  assert.ok(!result.unsupportedTerms.includes("двухкомнатной"));
});


test("numeric claims cannot borrow kitchen area as total area or mismatch verified room count", () => {
  const result = analyzeDescriptionIntelligence({
    content: {
      ...content("3-комнатная квартира площадью 18 м². Напишите для просмотра."),
      title: "3-комнатная квартира, 18 м²",
    },
    facts,
  });
  assert.ok(result.factIntegrity.suspiciousNumericClaims.some((claim) => /3-комнатная/i.test(claim)));
  assert.ok(result.factIntegrity.suspiciousNumericClaims.some((claim) => /18 м²/i.test(claim)));
});

test("kitchen area is accepted only when the claim is explicitly about the kitchen", () => {
  const result = analyzeDescriptionIntelligence({
    content: content("Кухня-гостиная 18 м². Общая площадь квартиры 56 м². Напишите для просмотра."),
    facts,
  });
  assert.equal(result.factIntegrity.suspiciousNumericClaims.length, 0);
});


test("material descriptors require a matching verified property fact", () => {
  const unsupported = analyzeDescriptionIntelligence({
    content: content("Панорамный вид из окна. До метро 12 минут пешком. Напишите для просмотра."),
    facts,
  });
  assert.ok(unsupported.factIntegrity.unverifiedDescriptorClaims.some((claim) => /панорамн/i.test(claim)));
  assert.ok(!unsupported.factIntegrity.unverifiedDescriptorClaims.some((claim) => /метро/i.test(claim)));
  const supported = analyzeDescriptionIntelligence({
    content: content("Панорамный вид из окна. Напишите для просмотра."),
    facts: [...facts, {
      key: "view",
      value: "Панорамный вид на парк",
      provenance: { source: "operator" as const, observedAt: at, verifiedAt: at },
    }],
  });
  assert.equal(supported.factIntegrity.unverifiedDescriptorClaims.length, 0);
});

test("explicit presence or absence claims cannot contradict verified property facts", () => {
  const verifiedBalcony = {
    key: "balcony",
    value: "есть",
    provenance: { source: "operator" as const, observedAt: at, verifiedAt: at },
  };
  const saysAbsent = analyzeDescriptionIntelligence({
    content: content("В квартире нет балкона. Напишите для просмотра."),
    facts: [...facts, verifiedBalcony],
  });
  assert.equal(saysAbsent.factIntegrity.status, "BLOCK");
  assert.ok(saysAbsent.factIntegrity.contradictoryFactClaims.includes("balcony=есть"));
  assert.ok(saysAbsent.factIntegrity.issues.some((issue) => issue.code.startsWith("contradictory_verified_fact:")));

  const verifiedNoBalcony = {
    ...verifiedBalcony,
    value: "нет",
  };
  const saysPresent = analyzeDescriptionIntelligence({
    content: content("В квартире есть балкон. Напишите для просмотра."),
    facts: [...facts, verifiedNoBalcony],
  });
  assert.equal(saysPresent.factIntegrity.status, "BLOCK");
  assert.ok(saysPresent.factIntegrity.contradictoryFactClaims.includes("balcony=нет"));
});

test("presence contradiction detection ignores unrelated nearby negative statements", () => {
  const result = analyzeDescriptionIntelligence({
    content: content("В квартире есть балкон. Нет комиссии агентства. Напишите для просмотра."),
    facts: [...facts, {
      key: "balcony",
      value: "есть",
      provenance: { source: "operator" as const, observedAt: at, verifiedAt: at },
    }],
  });
  assert.equal(result.factIntegrity.contradictoryFactClaims.length, 0);
});



test("all four default BuyerFit segments remain available alongside optional operator Buyer Brief", () => {
  const cases = [
    { audience: "Семья с детьми", segment: "FAMILY" },
    { audience: "Первое собственное жильё", segment: "FIRST_HOME" },
    { audience: "Инвестиция под аренду", segment: "INVESTMENT" },
    { audience: "Практичный покупатель, важна функциональная планировка", segment: "PRACTICAL" },
  ] as const;
  for (const item of cases) {
    const result = analyzeDescriptionIntelligence({
      content: { ...content("Квартира. Напишите для просмотра."), audience: item.audience },
      facts,
      buyerBrief: { hardRequirements: ["Нужна подтверждённая планировка"] },
    });
    assert.equal(result.buyerFit.segment, item.segment);
    assert.equal(result.buyerBrief.items[0]?.classification, "HARD_REQUIREMENT");
    assert.equal(result.buyerBrief.items[0]?.evidenceStatus, "GROUNDED");
    assert.ok(result.buyerBrief.items[0]?.evidenceFactKeys.includes("layout"));
  }
});

test("buyer fact verification questions are prioritized by segment with explicit rationale", () => {
  const result = analyzeDescriptionIntelligence({
    content: {
      ...content("Квартира. Напишите для просмотра."),
      audience: "Семья с детьми",
    },
    facts: [],
  });
  assert.equal(result.buyerFit.verificationQuestions[0]?.factKey, "layout");
  assert.equal(result.buyerFit.verificationQuestions[0]?.priority, "CRITICAL");
  assert.equal(result.buyerFit.verificationQuestions[0]?.requirement, "HARD_REQUIREMENT");
  assert.match(result.buyerFit.verificationQuestions[0]?.priorityReason ?? "", /планировк/);
  const school = result.buyerFit.verificationQuestions.find((item) => item.factKey === "school");
  const park = result.buyerFit.verificationQuestions.find((item) => item.factKey === "park");
  assert.equal(school?.priority, "HIGH");
  assert.equal(park?.priority, "NORMAL");
  assert.equal(park?.requirement, "OPTIONAL_SIGNAL");
});

test("investment fact priorities put confirmed price before rental evidence and avoid claiming expected returns", () => {
  const result = analyzeDescriptionIntelligence({
    content: {
      ...content("Квартира. Напишите для просмотра."),
      audience: "Инвестиция под аренду",
    },
    facts: [],
  });
  assert.equal(result.buyerFit.verificationQuestions[0]?.factKey, "priceRubles");
  assert.equal(result.buyerFit.verificationQuestions[0]?.priority, "CRITICAL");
  const rent = result.buyerFit.verificationQuestions.find((item) => item.factKey === "rent");
  assert.equal(rent?.priority, "HIGH");
  assert.match(rent?.question ?? "", /фактической аренде/);
});


test("readability flags average sentence length above 15 words as review-only guidance", () => {
  const result = analyzeDescriptionIntelligence({
    content: { ...content("В объявлении последовательно раскрываются характеристики объекта, особенности планировки, состояние отделки, параметры дома и условия сделки, чтобы покупатель мог спокойно сравнить предложение с другими вариантами. Отдельный абзац объясняет расположение, доступные документы, порядок просмотра и важные ограничения простым языком, без повторов, оценок и неподтверждённых обещаний. Напишите для просмотра."), title: "Квартира" },
    facts: [],
  });
  assert.ok(result.quality.readability.averageSentenceWords > 15);
  assert.ok(result.quality.issues.some((issue) => issue.code === "average_sentence_length" && issue.severity === "REVIEW"));
  assert.equal(result.quality.dimensions.find((item) => item.key === "READABILITY")?.status, "NEEDS_WORK");
});

test("readability flags sentences above 25 words without blocking otherwise reviewable copy", () => {
  const result = analyzeDescriptionIntelligence({
    content: { ...content("В объявлении последовательно и без лишних повторов раскрываются характеристики объекта, особенности планировки, состояние отделки, параметры дома, расположение, условия сделки и другие сведения, которые покупателю важно проверить перед принятием решения о просмотре. Напишите для просмотра."), title: "Квартира" },
    facts: [],
  });
  assert.ok(result.quality.readability.longSentenceCount > 0);
  assert.ok(result.quality.issues.some((issue) => issue.code === "long_sentences" && issue.severity === "REVIEW"));
  assert.notEqual(result.verdict, "BLOCK");
});


test("lead magnet readiness needs an attached passport asset and concrete buyer benefit, not separate approval or SLA", () => {
  const valid = {
    kind: "PRESENTATION" as const,
    title: "Подробная презентация ЖК",
    ready: true,
    approved: true,
    deliverable: true,
    deliverableSummary: "Планировки, инфраструктура и условия покупки",
    operationalEvidence: {
      passportMediaId: "media-1",
      passportArtifactId: "artifact-1",
      passportVersionId: "passport-version-2",
      passportVersion: 2,
      assetLocator: "artifact:presentation-1",
      sha256: "a".repeat(64),
    },
  };
  assert.equal(isOperationallyReadyLeadMagnet(valid, at), true);
  assert.equal(isOperationallyReadyLeadMagnet({ ...valid, operationalEvidence: { ...valid.operationalEvidence, syntheticOnly: true } }, at), false);
  assert.equal(isOperationallyReadyLeadMagnet({ ...valid, deliverableSummary: "" }, at), false);
  assert.equal(isOperationallyReadyLeadMagnet({ ...valid, operationalEvidence: { ...valid.operationalEvidence, passportArtifactId: "" } }, at), false);
  assert.equal(isOperationallyReadyLeadMagnet({ ...valid, operationalEvidence: { ...valid.operationalEvidence, sha256: "bad" } }, at), false);
  assert.equal(isOperationallyReadyLeadMagnet({ ...valid, operationalEvidence: { ...valid.operationalEvidence, assetLocator: "" } }, at), false);
});
