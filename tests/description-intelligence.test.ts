import assert from "node:assert/strict";
import test from "node:test";
import { analyzeDescriptionIntelligence } from "../src/application/content/description-intelligence.js";
import { analyzeSemanticCoverage } from "../src/application/content/semantic-intelligence.js";
import type { ContentVersion } from "../src/domain/model.js";

const at = "2026-11-09T10:00:00.000Z";
const facts = [
  { key: "rooms", value: 2, provenance: { source: "operator" as const, observedAt: at, verifiedAt: at } },
  { key: "areaM2", value: 56, provenance: { source: "operator" as const, observedAt: at, verifiedAt: at } },
  { key: "layout", value: "кухня-гостиная 18 м²", provenance: { source: "operator" as const, observedAt: at, verifiedAt: at } },
  { key: "transport", value: "12 минут пешком до метро", provenance: { source: "operator" as const, observedAt: at, verifiedAt: at } },
];
function content(description: string, claims: ContentVersion["claims"] = []): ContentVersion {
  return { id: "c1", propertyId: "p1", title: "2-комнатная квартира, 56 м²", description, sellingPoints: [], claims, complianceStatus: "PENDING", createdAt: at };
}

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

test("ready lead magnet is optional, but a promised unavailable asset blocks the draft", () => {
  const promised = analyzeDescriptionIntelligence({
    content: content("Кухня-гостиная 18 м². Напишите «Видео» — отправлю видеообзор квартиры."),
    facts,
  });
  assert.equal(promised.verdict, "BLOCK");
  const available = analyzeDescriptionIntelligence({
    content: content("Кухня-гостиная 18 м². Напишите «Видео» — отправлю видеообзор квартиры."),
    facts,
    leadMagnetAssets: [{ kind: "VIDEO", title: "Видеообзор", ready: true, approved: true, deliverable: true }],
  });
  assert.notEqual(available.verdict, "BLOCK");
  const noOffer = analyzeDescriptionIntelligence({ content: content("Кухня-гостиная 18 м². Напишите, чтобы договориться о просмотре."), facts });
  assert.equal(noOffer.quality.leadMagnet.proposed, false);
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

test("score is diagnostic and explicitly disclaims conversion or ranking prediction", () => {
  const result = analyzeDescriptionIntelligence({
    content: content("Кухня-гостиная 18 м². Напишите, чтобы договориться о просмотре."),
    facts,
  });
  assert.match(result.scoreDisclaimer, /не прогноз CTR/);
  assert.ok(result.quality.score >= 0 && result.quality.score <= 100);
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


test("Metropol synthetic-only finish, window view and courtyard claims require verification", () => {
  const metropolFacts = [
    { key: "propertyType", value: "Студия", provenance: { source: "property_system" as const, observedAt: at, verifiedAt: at } },
    { key: "areaM2", value: 34.8, provenance: { source: "property_system" as const, observedAt: at, verifiedAt: at } },
    { key: "floor", value: 8, provenance: { source: "property_system" as const, observedAt: at, verifiedAt: at } },
    { key: "complex", value: "Метрополь", provenance: { source: "property_system" as const, observedAt: at, verifiedAt: at } },
  ];
  const result = analyzeDescriptionIntelligence({
    content: {
      ...content("Чистовая отделка. Вид во двор. Закрытый двор без машин. Напишите для просмотра."),
      title: "Студия 34,8 м², 8 этаж",
    },
    facts: metropolFacts,
  });
  assert.equal(result.verdict, "REVIEW");
  assert.ok(result.factIntegrity.unverifiedDescriptorClaims.some((claim) => /чистов/i.test(claim)));
  assert.ok(result.factIntegrity.unverifiedDescriptorClaims.some((claim) => /вид во двор/i.test(claim)));
  assert.ok(result.factIntegrity.unverifiedDescriptorClaims.some((claim) => /закрытый двор/i.test(claim)));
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


test("explainable rubric reports independent dimensions and does not rely on a single score", () => {
  const result = analyzeDescriptionIntelligence({
    content: {
      ...content("Двухкомнатная квартира площадью 56 м². Кухня-гостиная 18 м². Напишите для просмотра."),
      audience: "Семья с детьми",
    },
    facts,
  });
  const dimensions = result.quality.dimensions;
  assert.deepEqual(dimensions.map(item => item.key), [
    "FACTUAL_SUPPORT", "BUYER_RELEVANCE", "HOOK_SPECIFICITY", "ARGUMENT_CHAIN",
    "SEMANTIC_COVERAGE", "READABILITY", "CTA",
  ]);
  assert.equal(dimensions.find(item => item.key === "FACTUAL_SUPPORT")?.status, "GOOD");
  assert.equal(dimensions.find(item => item.key === "HOOK_SPECIFICITY")?.status, "GOOD");
  assert.ok(dimensions.every(item => item.explanation.length > 0 && item.recommendation.length > 0));
  assert.match(result.scoreDisclaimer, /семи измерениям/);
});

test("rubric reports not enough data instead of guessing buyer relevance", () => {
  const result = analyzeDescriptionIntelligence({
    content: content("Квартира. Напишите для просмотра."),
    facts: [],
  });
  assert.equal(result.quality.dimensions.find(item => item.key === "BUYER_RELEVANCE")?.status, "NOT_ENOUGH_DATA");
  assert.equal(result.quality.dimensions.find(item => item.key === "ARGUMENT_CHAIN")?.status, "NOT_ENOUGH_DATA");
});

test("critical factual contradiction blocks the factual-support dimension regardless of other dimensions", () => {
  const result = analyzeDescriptionIntelligence({
    content: content("В квартире нет балкона. Напишите для просмотра."),
    facts: [...facts, {
      key: "balcony",
      value: "есть",
      provenance: { source: "operator" as const, observedAt: at, verifiedAt: at },
    }],
  });
  assert.equal(result.quality.dimensions.find(item => item.key === "FACTUAL_SUPPORT")?.status, "BLOCKED");
  assert.equal(result.verdict, "BLOCK");
});

test("missing optional lead magnet does not lower rubric dimensions", () => {
  const withoutOffer = analyzeDescriptionIntelligence({
    content: content("Кухня-гостиная 18 м². Напишите для просмотра."),
    facts,
  });
  assert.equal(withoutOffer.quality.leadMagnet.issues.length, 0);
  assert.notEqual(withoutOffer.quality.dimensions.find(item => item.key === "CTA")?.status, "BLOCKED");
});
