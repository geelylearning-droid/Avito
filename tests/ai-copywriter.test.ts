import assert from "node:assert/strict";
import test from "node:test";
import { createReviewedVariants } from "../src/application/content/content-pipeline.js";
import type { CopywriterModel } from "../src/application/content/ai-copywriter.js";

const property = {
  id: "p1", propertyType: "apartment", status: "AVAILABLE",
  features: [], advantages: [], disadvantages: [], infrastructureFacts: [],
  transportFacts: [], targetAudiences: [], provenance: {},
  createdAt: "2026-10-29T00:00:00Z", updatedAt: "2026-10-29T00:00:00Z",
} as const;

test("AI variant cannot smuggle an unsupported fact key into claims", async () => {
  const model: CopywriterModel = {
    async generate() {
      return [{
        angle: "FACT_FIRST",
        title: "Квартира",
        description: "Описание объекта с неподтвержденным видом, которое должно быть остановлено до публикации.",
        usedFactKeys: ["view"],
      }];
    },
  };

  await assert.rejects(
    () => createReviewedVariants(model, { property, facts: [] }),
    /unsupported fact/,
  );
});

test("reviewed variants preserve non-AI provenance", async () => {
  const model: CopywriterModel = {
    async generate() {
      return [{
        angle: "FACT_FIRST",
        title: "2-комн. квартира, 61.4 м²",
        description: "Квартира площадью 61.4 м². Две комнаты. Факты получены из карточки объекта и не дополнены предположениями.",
        usedFactKeys: ["rooms", "areaM2"],
      }];
    },
  };
  const facts = [
    { key: "rooms", value: 2, provenance: { source: "crm" as const, observedAt: "2026-10-29T00:00:00Z" } },
    { key: "areaM2", value: 61.4, provenance: { source: "property_system" as const, observedAt: "2026-10-29T00:00:00Z" } },
  ];

  const [reviewed] = await createReviewedVariants(model, { property, facts });
  assert.equal(reviewed?.content.claims.length, 2);
  assert.equal(reviewed?.content.claims[0]?.provenance.source, "crm");
  assert.notEqual(reviewed?.content.complianceStatus, "BLOCKED");
});


test("AI variant with an ungrounded sentence is sent to review", async () => {
  const model: CopywriterModel = {
    async generate() {
      return [{
        angle: "LIFESTYLE",
        title: "2-комн. квартира",
        description: "Квартира площадью 61.4 м². Рядом метро в двух минутах пешком, хотя такого факта в источниках нет.",
        usedFactKeys: ["areaM2"],
      }];
    },
  };
  const facts = [
    { key: "areaM2", value: 61.4, provenance: { source: "crm" as const, observedAt: "2026-10-29T00:00:00Z" } },
  ];

  const [reviewed] = await createReviewedVariants(model, { property, facts });
  assert.equal(reviewed?.content.complianceStatus, "REVIEW");
});


test("declaring one trusted fact does not authorize other factual claims", async () => {
  const model: CopywriterModel = {
    async generate() {
      return [{
        angle: "LIFESTYLE",
        title: "2-комн. квартира",
        description: "Рядом метро в двух минутах пешком.",
        usedFactKeys: ["areaM2"],
      }];
    },
  };
  const facts = [
    { key: "areaM2", value: 61.4, provenance: { source: "crm" as const, observedAt: "2026-10-29T00:00:00Z" } },
    { key: "transport", value: "10 минут пешком", provenance: { source: "crm" as const, observedAt: "2026-10-29T00:00:00Z" } },
  ];

  const [reviewed] = await createReviewedVariants(model, { property, facts });
  assert.equal(reviewed?.content.complianceStatus, "REVIEW");
  assert.ok(reviewed?.critique.issues.some((issue) => issue.code.includes("ungrounded_semantic_claim:transport")));
});

test("a declared fact must be represented by its value in generated copy", async () => {
  const model: CopywriterModel = {
    async generate() {
      return [{
        angle: "FACT_FIRST",
        title: "Квартира рядом с метро",
        description: "Площадь объекта 61.4 м².",
        usedFactKeys: ["areaM2", "transport"],
      }];
    },
  };
  const facts = [
    { key: "areaM2", value: 61.4, provenance: { source: "crm" as const, observedAt: "2026-10-29T00:00:00Z" } },
    { key: "transport", value: "10 минут пешком", provenance: { source: "crm" as const, observedAt: "2026-10-29T00:00:00Z" } },
  ];

  const [reviewed] = await createReviewedVariants(model, { property, facts });
  assert.equal(reviewed?.content.complianceStatus, "REVIEW");
  assert.ok(reviewed?.critique.issues.some((issue) => issue.code.startsWith("claim_not_mentioned:transport=")));
});
