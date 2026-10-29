import type { ContentVersion, UUID } from "../../domain/model.js";

export interface ContentExperimentLink {
  experimentId: UUID;
  listingId: UUID;
  baselineContentVersionId: UUID;
  candidateContentVersionId: UUID;
  changedFactor: "TITLE" | "DESCRIPTION" | "COVER" | "OFFER";
}

export function assertSingleFactorExperiment(
  baseline: ContentVersion,
  candidate: ContentVersion,
  factor: ContentExperimentLink["changedFactor"],
): void {
  const titleChanged = baseline.title !== candidate.title;
  const descriptionChanged = baseline.description !== candidate.description;

  if (factor === "TITLE" && (!titleChanged || descriptionChanged)) {
    throw new Error("TITLE experiment must change title only");
  }
  if (factor === "DESCRIPTION" && (titleChanged || !descriptionChanged)) {
    throw new Error("DESCRIPTION experiment must change description only");
  }
  if ((factor === "COVER" || factor === "OFFER") && (titleChanged || descriptionChanged)) {
    throw new Error(`${factor} experiment cannot silently change text`);
  }
}
