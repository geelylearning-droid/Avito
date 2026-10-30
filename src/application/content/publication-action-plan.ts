import { createHash, randomUUID } from "node:crypto";
import type { ContentVersion, Listing, Property, ActionPlan, ISODateTime } from "../../domain/model.js";
import type { ListingMediaCandidate } from "./cover-intelligence.js";
import { preflightPublication, type PublicationPreflight } from "./publication-preflight.js";

export interface PublicationActionPlanResult {
  preflight: PublicationPreflight;
  plan?: ActionPlan;
}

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

function payloadHash(payload: Record<string, unknown>): string {
  return createHash("sha256").update(stableJson(payload)).digest("hex");
}

function idempotencyKey(listingId: string, contentVersionId: string, mediaVersionId: string | undefined): string {
  return createHash("sha256")
    .update(["AVITO_PUBLISH_LISTING", listingId, contentVersionId, mediaVersionId ?? "none"].join(":"))
    .digest("hex");
}

export function buildPublicationActionPlan(input: {
  listing: Listing;
  property: Property;
  content?: ContentVersion;
  media: readonly ListingMediaCandidate[];
  decisionId: string;
  createdAt: ISODateTime;
  expiresAt: ISODateTime;
  requiresApproval?: boolean;
}): PublicationActionPlanResult {
  const preflight = preflightPublication({
    listing: input.listing,
    property: input.property,
    content: input.content,
    media: input.media,
  });

  if (!preflight.ready || !input.content) {
    return { preflight };
  }

  const media = [...input.media]
    .sort((a, b) => a.position - b.position)
    .map((item) => ({
      id: item.id,
      position: item.position,
      kind: item.kind,
      width: item.width,
      height: item.height,
    }));

  const payload: Record<string, unknown> = {
    listingId: input.listing.id,
    propertyId: input.property.id,
    contentVersionId: input.content.id,
    mediaVersionId: input.listing.mediaVersionId,
    title: input.content.title,
    description: input.content.description,
    media,
  };

  return {
    preflight,
    plan: {
      id: randomUUID(),
      decisionId: input.decisionId,
      actionType: "AVITO_PUBLISH_LISTING",
      target: {
        listingId: input.listing.id,
      },
      payload,
      payloadHash: payloadHash(payload),
      preconditions: {
        publicationPreflight: preflight,
        listingState: input.listing.state,
        externalItemIdAbsent: input.listing.externalItemId === undefined,
        propertyStatus: input.property.status,
        contentVersionId: input.content.id,
      },
      idempotencyKey: idempotencyKey(
        input.listing.id,
        input.content.id,
        input.listing.mediaVersionId,
      ),
      requiresApproval: input.requiresApproval ?? true,
      expiresAt: input.expiresAt,
      createdAt: input.createdAt,
    },
  };
}
