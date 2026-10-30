import assert from "node:assert/strict";
import test from "node:test";
import { buildPublicationActionPlan } from "../src/application/content/publication-action-plan.js";
import type { ContentVersion, Listing, Property } from "../src/domain/model.js";

const property: Property = {
  id: "property-1",
  propertyType: "APARTMENT",
  priceKopecks: 120000000,
  status: "AVAILABLE",
  available: true,
  features: ["balcony"],
  advantages: ["renovated"],
  disadvantages: [],
  infrastructureFacts: [],
  transportFacts: [],
  targetAudiences: ["family"],
  provenance: {},
  createdAt: "2026-10-30T10:00:00.000Z",
  updatedAt: "2026-10-30T10:00:00.000Z",
};

const listing: Listing = {
  id: "listing-1",
  propertyId: property.id,
  platform: "avito",
  state: "READY",
  mediaVersionId: "media-v1",
  autonomyLevel: "L1",
  createdAt: "2026-10-30T10:00:00.000Z",
  updatedAt: "2026-10-30T10:00:00.000Z",
};

const content: ContentVersion = {
  id: "content-v1",
  propertyId: property.id,
  listingId: listing.id,
  title: "Светлая квартира рядом с парком",
  description: "Текст объявления с проверенными характеристиками объекта.",
  sellingPoints: ["парк"],
  claims: [],
  complianceStatus: "PASSED",
  createdAt: "2026-10-30T10:00:00.000Z",
};

const media = [{
  id: "photo-1",
  position: 0,
  kind: "PHOTO" as const,
  width: 1600,
  height: 1200,
}];

test("publication action plan is created only after preflight passes", () => {
  const result = buildPublicationActionPlan({
    listing,
    property,
    content,
    media,
    decisionId: "decision-1",
    createdAt: "2026-10-30T10:01:00.000Z",
    expiresAt: "2026-10-30T10:16:00.000Z",
  });

  assert.equal(result.preflight.ready, true);
  assert.ok(result.plan);
  assert.equal(result.plan!.actionType, "AVITO_PUBLISH_LISTING");
  assert.equal(result.plan!.target.listingId, listing.id);
  assert.equal(result.plan!.requiresApproval, true);
  assert.equal(result.plan!.preconditions.externalItemIdAbsent, true);
  assert.match(result.plan!.payloadHash, /^[a-f0-9]{64}$/);
  assert.match(result.plan!.idempotencyKey!, /^[a-f0-9]{64}$/);
});

test("blocked preflight prevents publication action plan creation", () => {
  const result = buildPublicationActionPlan({
    listing,
    property: { ...property, priceKopecks: undefined },
    content,
    media,
    decisionId: "decision-1",
    createdAt: "2026-10-30T10:01:00.000Z",
    expiresAt: "2026-10-30T10:16:00.000Z",
  });

  assert.equal(result.preflight.ready, false);
  assert.ok(result.preflight.blockers.includes("price_missing"));
  assert.equal(result.plan, undefined);
});

test("existing external item ID prevents new publication plan", () => {
  const result = buildPublicationActionPlan({
    listing: { ...listing, externalItemId: "12345" },
    property,
    content,
    media,
    decisionId: "decision-1",
    createdAt: "2026-10-30T10:01:00.000Z",
    expiresAt: "2026-10-30T10:16:00.000Z",
  });

  assert.equal(result.preflight.ready, false);
  assert.ok(result.preflight.blockers.includes("external_item_exists"));
  assert.equal(result.plan, undefined);
});
