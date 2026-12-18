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
  reviewerUserId: string,
  observedAt: string = new Date().toISOString(),
): Promise<PassportKnowledgeImportResult> {
  const reviewedFields = await reviewPassportDocument(
    db,
    passportId,
    propertyId,
    submittedFields,
    reviewerUserId,
  );

  await knowledge.ensureProfile(propertyId);
  const importedFactIds: string[] = [];

  for (const [fieldKey, originalValue] of Object.entries(reviewedFields)) {
    const expandedValues: Array<{ fieldKey: string; value: string }> =
      fieldKey === "features" || fieldKey === "transport"
        ? originalValue.split(/\r?\n/).map((value) => value.trim()).filter(Boolean)
            .map((value, index) => ({
              fieldKey: (fieldKey === "features" ? "feature" : "transport") + (index + 1),
              value,
            }))
        : [{ fieldKey, value: originalValue }];

    for (const item of expandedValues) {
      const scope = FIELD_SCOPE[item.fieldKey] ??
        (/^feature\d+$/.test(item.fieldKey) ? "unit" :
          /^transport\d+$/.test(item.fieldKey) ? "location" : undefined);
      if (!scope) continue;

      const factId = await knowledge.upsertReviewedPassportFact({
        propertyId,
        passportId,
        scope,
        fieldKey: item.fieldKey,
        value: item.value,
        observedAt,
      });
      importedFactIds.push(factId);
    }
  }

  return {
    reviewedFields,
    importedFactIds,
    status: "pending_review",
  };
}
