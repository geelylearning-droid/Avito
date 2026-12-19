import assert from "node:assert/strict";
import test from "node:test";
import { buildDeterministicDraft } from "../src/application/content/content-engine.js";
import { validateContent } from "../src/application/content/content-validator.js";

const property = {
  id: "p1", propertyType: "apartment", status: "AVAILABLE",
  features: [], advantages: [], disadvantages: [], infrastructureFacts: [],
  transportFacts: [], targetAudiences: [], provenance: {},
  createdAt: "2026-10-29T00:00:00Z", updatedAt: "2026-10-29T00:00:00Z",
} as const;

test("draft uses only supplied non-AI property facts", () => {
  const facts = [
    { key: "rooms", value: 2, provenance: { source: "crm" as const, observedAt: "2026-10-29T00:00:00Z" } },
    { key: "areaM2", value: 61.4, provenance: { source: "property_system" as const, observedAt: "2026-10-29T00:00:00Z" } },
    { key: "complex", value: "К15", provenance: { source: "ai" as const, observedAt: "2026-10-29T00:00:00Z" } },
  ];
  const draft = buildDeterministicDraft({ property, facts });
  assert.match(draft.content.title, /2-комн/);
  assert.match(draft.content.title, /61.4/);
  assert.doesNotMatch(draft.content.title, /К15/);
  assert.equal(validateContent(draft.content, facts).status, "PASSED");
});

test("AI provenance cannot validate a property claim", () => {
  const content = buildDeterministicDraft({ property, facts: [] }).content;
  content.claims.push({
    claim: "view=на Кремль",
    provenance: { source: "ai", observedAt: "2026-10-29T00:00:00Z" },
  });
  assert.equal(validateContent(content, []).status, "BLOCKED");
});


test("derived facts require explicit verification before entering copy", () => {
  const facts = [
    { key: "complex", value: "К15", provenance: { source: "derived" as const, observedAt: "2026-10-29T00:00:00Z" } },
  ];
  const draft = buildDeterministicDraft({ property, facts });
  assert.doesNotMatch(draft.content.title, /К15/);
  assert.equal(validateContent(draft.content, facts).status, "PASSED");
});

test("verified derived facts may be used", () => {
  const facts = [
    { key: "complex", value: "К15", provenance: { source: "derived" as const, observedAt: "2026-10-29T00:00:00Z", verifiedAt: "2026-10-29T01:00:00Z" } },
  ];
  const draft = buildDeterministicDraft({ property, facts });
  assert.match(draft.content.title, /К15/);
});


test("no platform title limit is assumed when none is supplied", () => {
  const longComplexName = "ЖК Жилой квартал с длинным названием для проверки отсутствия универсального лимита";
  const facts = [
    { key: "rooms", value: 2, provenance: { source: "crm" as const, observedAt: "2026-10-29T00:00:00Z" } },
    { key: "areaM2", value: 61.4, provenance: { source: "property_system" as const, observedAt: "2026-10-29T00:00:00Z" } },
    { key: "complex", value: longComplexName, provenance: { source: "crm" as const, observedAt: "2026-10-29T00:00:00Z" } },
  ];
  const draft = buildDeterministicDraft({ property, facts });
  assert.ok(draft.content.title.length > 50);
  assert.ok(draft.content.title.includes(longComplexName));
  assert.equal(validateContent(draft.content, facts).issues.includes("title_too_long"), false);
});

test("title truncation never cuts a trusted fact when a shorter complete candidate fits", () => {
  const facts = [
    { key: "rooms", value: 3, provenance: { source: "crm" as const, observedAt: "2026-10-29T00:00:00Z" } },
    { key: "areaM2", value: 84.2, provenance: { source: "property_system" as const, observedAt: "2026-10-29T00:00:00Z" } },
    { key: "complex", value: "ЖК Очень Длинное Название", provenance: { source: "crm" as const, observedAt: "2026-10-29T00:00:00Z" } },
  ];
  const draft = buildDeterministicDraft({ property, facts, maxTitleLength: 40 });
  assert.equal(draft.content.title, "3-комн. квартира, 84.2 м²");
});

test("title falls back to a complete room title instead of a partial token", () => {
  const facts = [
    { key: "rooms", value: 2, provenance: { source: "crm" as const, observedAt: "2026-10-29T00:00:00Z" } },
    { key: "areaM2", value: 999.9, provenance: { source: "property_system" as const, observedAt: "2026-10-29T00:00:00Z" } },
    { key: "complex", value: "Очень Длинный Жилой Комплекс", provenance: { source: "crm" as const, observedAt: "2026-10-29T00:00:00Z" } },
  ];
  const draft = buildDeterministicDraft({ property, facts, maxTitleLength: 20 });
  assert.equal(draft.content.title, "2-комн. квартира");
});


test("title builder fails closed when configured limit cannot fit the minimal title", () => {
  const facts = [
    { key: "rooms", value: 2, provenance: { source: "crm" as const, observedAt: "2026-10-29T00:00:00Z" } },
  ];
  assert.throws(
    () => buildDeterministicDraft({ property, facts, maxTitleLength: 10 }),
    /maxTitleLength 10 is too short/,
  );
});


test("deterministic draft leads with one verified differentiator and tracks its provenance", () => {
  const facts = [
    { key: "rooms", value: 2, provenance: { source: "crm" as const, observedAt: "2026-10-29T00:00:00Z" } },
    { key: "areaM2", value: 56, provenance: { source: "property_system" as const, observedAt: "2026-10-29T00:00:00Z" } },
    { key: "view", value: "на парк", provenance: { source: "crm" as const, observedAt: "2026-10-29T00:00:00Z" } },
    { key: "transport", value: "8 минут пешком до метро", provenance: { source: "ai" as const, observedAt: "2026-10-29T00:00:00Z" } },
  ];
  const draft = buildDeterministicDraft({ property, facts });
  assert.match(draft.content.description, /^Вид: на парк\./);
  assert.ok(draft.content.claims.some((claim) => claim.claim === "view=на парк"));
  assert.ok(draft.usedFactKeys.includes("view"));
  assert.doesNotMatch(draft.content.description, /8 минут/);
  assert.equal(validateContent(draft.content, facts).status, "PASSED");
});

test("deterministic title prioritizes rooms, area and floor before long complex name", () => {
  const facts = [
    { key: "rooms", value: 2, provenance: { source: "crm" as const, observedAt: "2026-10-29T00:00:00Z" } },
    { key: "areaM2", value: 56, provenance: { source: "property_system" as const, observedAt: "2026-10-29T00:00:00Z" } },
    { key: "floor", value: 8, provenance: { source: "crm" as const, observedAt: "2026-10-29T00:00:00Z" } },
    { key: "floorsTotal", value: 16, provenance: { source: "crm" as const, observedAt: "2026-10-29T00:00:00Z" } },
    { key: "complex", value: "ЖК Очень Длинное Название", provenance: { source: "crm" as const, observedAt: "2026-10-29T00:00:00Z" } },
  ];
  const draft = buildDeterministicDraft({ property, facts, maxTitleLength: 40 });
  assert.equal(draft.content.title, "2-комн. квартира, 56 м², 8/16 эт.");
});
