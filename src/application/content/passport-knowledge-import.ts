import {
  reviewPassportDocument,
  type PassportReviewQueryable,
} from "./passport-review.js";
import {
  PostgresPropertyKnowledgeStore,
} from "../../infrastructure/db/postgres-property-knowledge-store.js";
import type { PropertyFactScope } from "../../domain/property-knowledge.js";

const FIELD_SCOPE: Record<string, PropertyFactScope> = {
  city: "location",
  district: "location",
  address: "location",
  complex: "complex",
  rooms: "unit",
  area: "unit",
  kitchenArea: "unit",
  floor: "unit",
  floorsTotal: "building",
  price: "transaction",
  features: "unit",
  transport: "location",
  windowOrientation: "unit",
};

export interface PassportKnowledgeImportResult {
  reviewedFields: Record<string, string>;
  importedFactIds: string[];
  status: "pending_review";
}

/**
 * Reuses the existing employee review gate, then copies the reviewed snapshot
 * into PKP. Import is retry-safe; it never marks facts confirmed automatically.
 */
export async function reviewAndImportPassportDocument(
  db: PassportReviewQueryable,
  knowledge: PostgresPropertyKnowledgeStore,
  passportId: string,
  propertyId: string,
  submittedFields: unknown,
  observedAt: string = new Date().toISOString(),
): Promise<PassportKnowledgeImportResult> {
  const reviewedFields = await reviewPassportDocument(
    db,
    passportId,
    propertyId,
    submittedFields,
  );

  await knowledge.ensureProfile(propertyId);
  const importedFactIds: string[] = [];

  for (const [fieldKey, value] of Object.entries(reviewedFields)) {
    const scope = FIELD_SCOPE[fieldKey];
    if (!scope) continue;

    const factId = await knowledge.upsertReviewedPassportFact({
      propertyId,
      passportId,
      scope,
      fieldKey,
      value,
      observedAt,
    });
    importedFactIds.push(factId);
  }

  return {
    reviewedFields,
    importedFactIds,
    status: "pending_review",
  };
}
