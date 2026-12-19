import { createHash } from "node:crypto";
import type { ActionPlan, ContentVersion, Listing, Property, ISODateTime } from "../../domain/model.js";
import type { ListingMediaCandidate } from "../content/cover-intelligence.js";
import { preflightPublication, type PublicationPreflight } from "../content/publication-preflight.js";

export interface PublicationPlanResult { preflight: PublicationPreflight; plan?: ActionPlan; }
function stableJson(value: unknown): string {
  if (value === undefined) return "undefined";
  if (Array.isArray(value)) return "[" + value.map(stableJson).join(",") + "]";
  if (value && typeof value === "object") {
    return "{" + Object.entries(value as Record<string, unknown>)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => JSON.stringify(key) + ":" + stableJson(item))
      .join(",") + "}";
  }
  return JSON.stringify(value);
}
function hash(value: unknown): string { return createHash("sha256").update(stableJson(value)).digest("hex"); }

/** Builds a deterministic publication intent without calling Avito. */
export function buildPublicationPlan(input: { listing: Listing; property: Property; content: ContentVersion; media: readonly ListingMediaCandidate[]; now: ISODateTime; expiresAt: ISODateTime; decisionId: string; requiresApproval?: boolean; }): PublicationPlanResult {
  const preflight = preflightPublication({ listing: input.listing, property: input.property, content: input.content, media: input.media });
  if (!preflight.ready) return { preflight };
  const payload = { propertyId: input.property.id, listingId: input.listing.id, externalItemId: input.listing.externalItemId ?? null, contentVersionId: input.content.id, title: input.content.title, description: input.content.description, media: [...input.media].sort((a,b)=>a.position-b.position).map(({id,position,kind})=>({id,position,kind})) };
  const payloadHash = hash(payload);
  const plan: ActionPlan = { id: crypto.randomUUID(), decisionId: input.decisionId, actionType: "AVITO_PUBLISH_LISTING", target: { listingId: input.listing.id, propertyId: input.property.id }, payload, payloadHash, preconditions: { publicationPreflight: "READY", propertyStatus: "AVAILABLE", contentCompliance: "PASSED", noUnknownMutationContract: true }, requiresApproval: input.requiresApproval ?? true, expiresAt: input.expiresAt, createdAt: input.now, idempotencyKey: "avito:publish:" + input.listing.id + ":" + input.content.id + ":" + payloadHash };
  return { preflight, plan };
}
