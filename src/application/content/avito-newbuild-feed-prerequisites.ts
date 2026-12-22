import type { AgencyPropertyRelationship } from "../ingestion/property-inventory-contract.js";
import {
  validatePropertyPassportDraft,
  type PropertyPassportDraft,
} from "../../domain/property-passport.js";

export type AvitoFeedPrerequisiteBlocker =
  | "evaluation_date_invalid"
  | "selected_lot_missing"
  | "lot_external_identity_missing"
  | "building_identity_missing"
  | "directory_mapping_missing"
  | "directory_mapping_scope_mismatch"
  | "directory_mapping_evidence_missing"
  | "directory_mapping_date_invalid"
  | "agency_relationship_missing"
  | "agency_relationship_unverified"
  | "agency_relationship_identity_mismatch"
  | "agency_relationship_evidence_missing"
  | "seller_contact_profile_missing"
  | "seller_contact_name_missing"
  | "seller_contact_phone_missing"
  | "seller_contact_check_invalid"
  | "seller_contact_evidence_missing"
  | "category_schema_missing"
  | "category_schema_invalid"
  | "passport_structurally_blocked";

export interface AvitoNewDevelopmentDirectoryMapping {
  /** Avito's own directory ID; never a developer's building or apartment ID. */
  avitoDirectoryId: string;
  scope: "BUILDING" | "COMPLEX";
  passportSubjectId: string;
  source: "AVITO_ACCOUNT_DIRECTORY" | "AVITO_MANAGER_CONFIRMATION";
  retrievedAt: string;
  evidenceReference: string;
  /** Required when a complex-level entry is used instead of the selected building. */
  complexFallbackReason?: string;
}

export interface AvitoAgencyRelationshipEvidence {
  externalPropertyKey: string;
  relationship: AgencyPropertyRelationship;
  sourceKey: string;
  sourceRecordId: string;
  observedAt: string;
  evidenceReference: string;
}

export interface AvitoSellerContactProfileCheck {
  source: "AVITO_ACCOUNT_PROFILE";
  checkedAt: string;
  contactNameConfigured: boolean;
  contactPhoneConfigured: boolean;
  evidenceReference: string;
}

export interface AvitoOfficialCategorySchemaSnapshot {
  source: "AVITO_OFFICIAL_TEMPLATE" | "AVITO_USER_DOCS_API";
  categoryPath: string;
  categorySlug: string;
  templateId?: string;
  retrievedAt: string;
  sha256: string;
  snapshotReference: string;
}

export interface AvitoNewBuildFeedPrerequisitesInput {
  passport: PropertyPassportDraft;
  selectedLotId: string;
  asOf: string;
  directoryMapping?: AvitoNewDevelopmentDirectoryMapping;
  agencyRelationship?: AvitoAgencyRelationshipEvidence;
  sellerContact?: AvitoSellerContactProfileCheck;
  categorySchema?: AvitoOfficialCategorySchemaSnapshot;
}

export interface AvitoNewBuildFeedPrerequisitesReport {
  status: "BLOCKED" | "PREREQUISITES_MET";
  canBeginSchemaMapping: boolean;
  /** This evaluator never declares a feed publishable or a listing published. */
  publicationReady: false;
  blockers: AvitoFeedPrerequisiteBlocker[];
  warnings: string[];
  selectedLotId: string;
  selectedBuildingId?: string;
  avitoDirectoryId?: string;
  categoryPath?: string;
  schemaDependentFields: "NOT_EVALUATED";
  nextStage: "RESOLVE_BLOCKERS" | "MAP_FIELDS_FROM_PINNED_SCHEMA";
}

function nonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function validDate(value: unknown, asOf: string): boolean {
  if (!nonEmpty(value)) return false;
  const timestamp = Date.parse(value);
  const reference = Date.parse(asOf);
  return Number.isFinite(timestamp) && Number.isFinite(reference) && timestamp <= reference;
}

/**
 * Checks only prerequisites supported by the current evidence contract.
 * It deliberately does not guess Avito category fields or claim publication readiness.
 */
export function evaluateAvitoNewBuildFeedPrerequisites(
  input: AvitoNewBuildFeedPrerequisitesInput,
): AvitoNewBuildFeedPrerequisitesReport {
  const blockers: AvitoFeedPrerequisiteBlocker[] = [];
  const warnings: string[] = [];
  if (!Number.isFinite(Date.parse(input.asOf))) blockers.push("evaluation_date_invalid");
  const lot = input.passport.lots.find((item) => item.id === input.selectedLotId);
  const building = lot
    ? input.passport.buildings.find((item) => item.id === lot.buildingId)
    : undefined;

  if (!lot) blockers.push("selected_lot_missing");
  if (lot && !nonEmpty(lot.externalPropertyKey)) blockers.push("lot_external_identity_missing");
  if (lot && !building) blockers.push("building_identity_missing");

  const mapping = input.directoryMapping;
  if (!mapping) {
    blockers.push("directory_mapping_missing");
  } else {
    if (!nonEmpty(mapping.avitoDirectoryId) || !nonEmpty(mapping.passportSubjectId) ||
        !nonEmpty(mapping.evidenceReference) ||
        !["AVITO_ACCOUNT_DIRECTORY", "AVITO_MANAGER_CONFIRMATION"].includes(mapping.source)) {
      blockers.push("directory_mapping_evidence_missing");
    }
    if (!validDate(mapping.retrievedAt, input.asOf)) blockers.push("directory_mapping_date_invalid");
    const scopeMatches = mapping.scope === "BUILDING"
      ? !!building && mapping.passportSubjectId === building.id
      : mapping.scope === "COMPLEX" &&
        mapping.passportSubjectId === input.passport.complex.id &&
        nonEmpty(mapping.complexFallbackReason);
    if (!scopeMatches) blockers.push("directory_mapping_scope_mismatch");
  }

  const relationship = input.agencyRelationship;
  if (!relationship) {
    blockers.push("agency_relationship_missing");
  } else {
    if (!["OWNED", "EXCLUSIVE_MANDATE", "AUTHORIZED_PARTNER", "UNVERIFIED"].includes(relationship.relationship)) {
      blockers.push("agency_relationship_unverified");
    } else if (relationship.relationship === "UNVERIFIED") {
      blockers.push("agency_relationship_unverified");
    }
    if (!lot?.externalPropertyKey || relationship.externalPropertyKey !== lot.externalPropertyKey) {
      blockers.push("agency_relationship_identity_mismatch");
    }
    if (!nonEmpty(relationship.sourceKey) || !nonEmpty(relationship.sourceRecordId) ||
        !nonEmpty(relationship.evidenceReference)) {
      blockers.push("agency_relationship_evidence_missing");
    }
    if (!validDate(relationship.observedAt, input.asOf)) blockers.push("agency_relationship_evidence_missing");
  }

  const contact = input.sellerContact;
  if (!contact) {
    blockers.push("seller_contact_profile_missing");
  } else {
    if (contact.source !== "AVITO_ACCOUNT_PROFILE" || !validDate(contact.checkedAt, input.asOf)) {
      blockers.push("seller_contact_check_invalid");
    }
    if (!nonEmpty(contact.evidenceReference)) blockers.push("seller_contact_evidence_missing");
    if (!contact.contactNameConfigured) blockers.push("seller_contact_name_missing");
    if (!contact.contactPhoneConfigured) blockers.push("seller_contact_phone_missing");
  }

  const schema = input.categorySchema;
  if (!schema) {
    blockers.push("category_schema_missing");
  } else if (
    !nonEmpty(schema.categoryPath) ||
    !nonEmpty(schema.categorySlug) ||
    !["AVITO_OFFICIAL_TEMPLATE", "AVITO_USER_DOCS_API"].includes(schema.source) ||
    !/^[a-f0-9]{64}$/i.test(schema.sha256) ||
    !nonEmpty(schema.snapshotReference) ||
    !validDate(schema.retrievedAt, input.asOf)
  ) {
    blockers.push("category_schema_invalid");
  }

  const passportValidation = validatePropertyPassportDraft(input.passport, input.asOf);
  if (passportValidation.status === "BLOCKED") blockers.push("passport_structurally_blocked");
  if (passportValidation.status === "NEEDS_REVIEW") {
    warnings.push("passport_has_review_items");
  }

  const uniqueBlockers = [...new Set(blockers)];
  const canBeginSchemaMapping = uniqueBlockers.length === 0;
  if (canBeginSchemaMapping) {
    warnings.push("category_field_requirements_not_evaluated");
    warnings.push("official_xml_checker_not_run");
  }

  return {
    status: canBeginSchemaMapping ? "PREREQUISITES_MET" : "BLOCKED",
    canBeginSchemaMapping,
    publicationReady: false,
    blockers: uniqueBlockers,
    warnings,
    selectedLotId: input.selectedLotId,
    ...(building ? { selectedBuildingId: building.id } : {}),
    ...(mapping && nonEmpty(mapping.avitoDirectoryId) ? { avitoDirectoryId: mapping.avitoDirectoryId } : {}),
    ...(schema && nonEmpty(schema.categoryPath) ? { categoryPath: schema.categoryPath } : {}),
    schemaDependentFields: "NOT_EVALUATED",
    nextStage: canBeginSchemaMapping ? "MAP_FIELDS_FROM_PINNED_SCHEMA" : "RESOLVE_BLOCKERS",
  };
}
