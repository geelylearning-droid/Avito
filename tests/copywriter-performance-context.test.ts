import assert from "node:assert/strict";
import test from "node:test";
import { buildCopywriterPerformanceContext } from "../src/application/content/copywriter-performance-context.js";
import { OpenAICopywriterModel } from "../src/integrations/openai/openai-copywriter-model.js";
import type { ListingConversionObservation } from "../src/application/content/listing-conversion-intelligence.js";
import type { Property } from "../src/domain/model.js";

const property = {
  id: "lot-1", propertyType: "APARTMENT", rooms: 2, areaM2: 50, complex: "ЖК Пример",
  status: "AVAILABLE", features: [], advantages: [], disadvantages: [],
  infrastructureFacts: [], transportFacts: [], targetAudiences: [], provenance: {},
  createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z",
} as Property;

function observation(index: number, withNumericTitle: boolean, pricePerM2: number): ListingConversionObservation {
  return {
    listingId: "listing-" + index,
    capturedAt: "2026-12-19T10:00:00.000Z",
    features: {
      listingId: "listing-" + index, contentVersionId: "content-" + index,
      titleLength: 30, titleTokenCount: 5, descriptionLength: 300, descriptionTokenCount: 40,
      semanticTokenCount: 25, descriptionParagraphs: 3, hasCta: true, hasHook: true,
      hasStructure: true, hasNumericTitleDetail: withNumericTitle, hasLocationSignal: true,
      mediaCount: 6, coverStrong: true, photoCountHigh: false,
      marketSegmentBaseKey: "apartment|rooms-2|area-50-59|жк пример",
      propertyType: "apartment", complex: "жк пример", rooms: 2, areaM2: 50,
      priceKopecks: pricePerM2 * 50,
      pricePerM2Kopecks: pricePerM2,
      featureFlags: {
        TITLE_HAS_NUMERIC_DETAIL: withNumericTitle,
        TITLE_HAS_LOCATION_SIGNAL: undefined,
        DESCRIPTION_HAS_CTA: undefined,
        DESCRIPTION_HAS_HOOK: undefined,
        DESCRIPTION_HAS_STRUCTURE: undefined,
        SEMANTIC_DIVERSITY_HIGH: undefined,
        VERIFIED_FACT_COVERAGE_HIGH: undefined,
        COVER_STRONG: undefined,
        PHOTO_COUNT_HIGH: undefined,
        FAST_RESPONSE: undefined,
      },
      source: "observed",
    },
    performance: { impressions: 1000, views: 100, contacts: withNumericTitle ? 20 : 10,
      viewToContactRate: withNumericTitle ? 0.2 : 0.1, source: "avito+crm" },
    evidence: "OBSERVATIONAL",
  };
}

test("copywriter performance context requires a conservative exact-segment observational hypothesis", () => {
  const rows = Array.from({ length: 36 }, (_, index) => {
    const cohort = Math.floor(index / 12);
    return observation(index, index % 2 === 0, [700_000, 1_000_000, 1_300_000][cohort]!);
  });
  const context = buildCopywriterPerformanceContext(property, rows);
  assert.ok(context);
  assert.equal(context.evidence, "OBSERVATIONAL_HYPOTHESIS");
  assert.equal(context.sampleSize, 36);
  assert.equal(context.matchedCohorts, 3);
  assert.equal(context.hypotheses[0]?.feature, "TITLE_HAS_NUMERIC_DETAIL");
  assert.equal(context.hypotheses[0]?.direction, "PRESENT_ASSOCIATED_WITH_HIGHER_CONVERSION");
  assert.ok(context.hypotheses.every((item) => item.sampleSize >= 30));
});

test("copywriter performance context does not cross residential-complex or property-type boundaries", () => {
  const rows = Array.from({ length: 36 }, (_, index) => observation(index, index % 2 === 0, [700_000, 1_000_000, 1_300_000][Math.floor(index / 12)]!))
    .map((item) => ({ ...item, features: { ...item.features, marketSegmentBaseKey: "apartment|rooms-2|area-50-59|другой жк", complex: "другой жк" } }));
  assert.equal(buildCopywriterPerformanceContext(property, rows), undefined);
  assert.equal(buildCopywriterPerformanceContext({ ...property, propertyType: "UNKNOWN" }, rows), undefined);
});

test("OpenAI copywriter receives performance context as non-causal internal guidance", async () => {
  const originalFetch = globalThis.fetch;
  let request: { instructions: string; input: string } | undefined;
  globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
    request = JSON.parse(String(init?.body)) as { instructions: string; input: string };
    return new Response(JSON.stringify({ output_text: JSON.stringify({ variants: [{
      angle: "FACT_FIRST", title: "Квартира 50 м²", description: "Площадь квартиры — 50 м².",
      usedFactKeys: ["areaM2"],
      strategyMap: { buyerNeed: null, primaryArgument: "Площадь квартиры", supportingFactKeys: ["areaM2"],
        objectionAddressed: null, narrativeLogic: "Сначала указываем точную площадь." },
    }] }) }), {
      status: 200, headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;
  try {
    const model = new OpenAICopywriterModel("test-api-key", "test-model");
    await model.generate({
      allowedFacts: { areaM2: 50 }, requiredAngles: ["FACT_FIRST"],
      performanceContext: {
        scope: "Точный сопоставимый сегмент",
        evidence: "OBSERVATIONAL_HYPOTHESIS",
        sampleSize: 36, matchedCohorts: 3, capturedThrough: "2026-12-19T10:00:00.000Z",
        hypotheses: [{ feature: "TITLE_HAS_NUMERIC_DETAIL", direction: "PRESENT_ASSOCIATED_WITH_HIGHER_CONVERSION",
          adjustedDeltaPercentagePoints: 10, sampleSize: 36, confidence: "MEDIUM" }],
      },
    });
  } finally { globalThis.fetch = originalFetch; }
  assert.ok(request);
  const payload = JSON.parse(request!.input) as { performanceContext: { evidence: string; sampleSize: number } };
  assert.equal(payload.performanceContext.evidence, "OBSERVATIONAL_HYPOTHESIS");
  assert.equal(payload.performanceContext.sampleSize, 36);
  assert.match(request!.instructions, /HISTORICAL PERFORMANCE CONTEXT/i);
  assert.match(request!.instructions, /not randomized visitor-level tests and not causal evidence/i);
});
