import type { PropertyPassportDraft, PassportFactObservation, PassportFactApplicability, PassportMediaAsset, PassportSource } from "../../domain/property-passport.js";
import { isPassportFactApplicabilityCurrent } from "../../domain/property-passport.js";
import {
  validatePropertyPassportDraft,
  type PassportValidationReport,
} from "../../domain/property-passport.js";
import {
  validateNewBuildIntake,
  type NewBuildBuildingFacts,
  type NewBuildConstructionStage,
  type NewBuildIntakeProfile,
  type NewBuildIntakeReport,
  type NewBuildListingScope,
  type NewBuildMediaItem,
  type NewBuildMediaKind,
} from "../../application/content/newbuild-intake.js";

export interface PassportToNewBuildOptions {
  listingScope: NewBuildListingScope;
  constructionStage: NewBuildConstructionStage;
  /** Required for LOT; explicit selection prevents accidentally mixing units. */
  selectedLotIds?: readonly string[];
}

export interface PassportToNewBuildResult {
  profile: NewBuildIntakeProfile;
  passportValidation: PassportValidationReport;
  intakeValidation: NewBuildIntakeReport;
  adapterIssues: Array<{ code: string; severity: "REVIEW" | "BLOCK"; message: string; recordId?: string }>;
}

const VERIFIED_STATUSES = new Set(["VERIFIED", "OPERATOR_CONFIRMED"]);

function toNewBuildFact(
  fact: PassportFactObservation,
  sources: Map<string, PassportSource>,
  evidenceLocators: Map<string, string>,
  policyBlockedFactIds: Set<string>,
  applicability?: PassportFactApplicability,
  applicabilityTargetId?: string,
): { key: string; value: string | number; scope: "LOT" | "BUILDING" | "COMPLEX"; verified: boolean; passportFactId: string; observedAt: string; reviewedAt?: string; confidence: number; sourceKind?: PassportSource["kind"]; subjectId: string; sourceReference?: string; evidenceReference?: string; checkedAt?: string; checkedBy?: string; checkEvidenceReference?: string; buildingId?: string; appliesTo?: { relationId: string; targetScope: "LOT"; targetSubjectId: string; rationale: string; evidenceReference: string; reviewedBy: string; reviewedAt: string } } | undefined {
  // Nearby POI observations are consumed by the marketing profile, not listing facts.
  if (fact.factKey.startsWith("location.poi.")) return undefined;
  if (typeof fact.normalizedValue !== "string" && typeof fact.normalizedValue !== "number") return undefined;
  const source = sources.get(fact.sourceId);
  const locator = evidenceLocators.get(fact.evidenceId);
  return {
    key: fact.factKey,
    value: fact.normalizedValue,
    scope: fact.scope,
    passportFactId: fact.id,
    observedAt: fact.observedAt,
    ...(fact.reviewedAt ? { reviewedAt: fact.reviewedAt } : {}),
    confidence: fact.confidence,
    ...(source ? { sourceKind: source.kind } : {}),
    subjectId: fact.subjectId,
    ...(fact.scope === "BUILDING" ? { buildingId: fact.subjectId } : {}),
    verified: VERIFIED_STATUSES.has(fact.status) && !policyBlockedFactIds.has(fact.id),
    ...(source?.url ? { sourceReference: source.url } : {}),
    ...(locator ? { evidenceReference: locator } : {}),
    ...(fact.checkedAt ? { checkedAt: fact.checkedAt } : {}),
    ...(fact.checkedBy ? { checkedBy: fact.checkedBy } : {}),
    ...(fact.checkEvidenceId && evidenceLocators.get(fact.checkEvidenceId)
      ? { checkEvidenceReference: evidenceLocators.get(fact.checkEvidenceId)! }
      : {}),
    ...(applicability ? {
      appliesTo: {
        relationId: applicability.id,
        targetScope: "LOT" as const,
        targetSubjectId: applicabilityTargetId ?? applicability.targetSubjectIds[0]!,
        rationale: applicability.rationale,
        evidenceReference: evidenceLocators.get(applicability.evidenceId) ?? applicability.evidenceId,
        reviewedBy: applicability.reviewedBy,
        reviewedAt: applicability.reviewedAt,
      },
    } : {}),
  };
}

function mediaKind(kind: PassportMediaAsset["kind"]): NewBuildMediaKind {
  const mapping: Record<PassportMediaAsset["kind"], NewBuildMediaKind> = {
    UNIT_PLAN: "UNIT_PLAN",
    MASTER_PLAN: "MASTER_PLAN",
    REAL_PHOTO: "OTHER",
    VISUALIZATION: "VISUALIZATION",
    CONSTRUCTION_PROGRESS: "CONSTRUCTION_PROGRESS",
    VIDEO: "VIDEO",
    PRESENTATION: "OTHER",
    DOCUMENT: "OTHER",
    OTHER: "OTHER",
  };
  return mapping[kind];
}

function mediaSource(source: PassportSource | undefined): NewBuildMediaItem["source"] {
  if (!source) return "UNKNOWN";
  switch (source.kind) {
    case "DEVELOPER_WEBSITE":
    case "PROJECT_DOCUMENT":
      return "DEVELOPER";
    case "AUTHORIZED_INVENTORY":
      return "AGENCY";
    case "OPERATOR":
      return "OPERATOR_UPLOAD";
    default:
      return "UNKNOWN";
  }
}

/**
 * Compatibility boundary from the evidence-first passport into the existing
 * NewBuild Intake. It deliberately requires the listing scope and construction
 * stage from the caller; it never infers a lot selection from page markup.
 *
 * Only LOT and COMPLEX facts are representable in the current intake contract.
 * BUILDING facts remain in the canonical passport and are reported for review.
 */
export function toNewBuildIntakeProfile(
  passport: PropertyPassportDraft,
  options: PassportToNewBuildOptions,
): PassportToNewBuildResult {
  const adapterIssues: PassportToNewBuildResult["adapterIssues"] = [];
  const selectedLotIds = options.selectedLotIds ?? [];
  const passportValidation = validatePropertyPassportDraft(passport);
  const policyBlockedFactIds = new Set(passportValidation.issues
    .filter((issue) => ["fact_authority_not_allowed", "fact_stale_by_policy", "fact_conflict_detected", "fact_recheck_required", "fact_recheck_date_in_future"].includes(issue.code))
    .map((issue) => issue.recordId)
    .filter((id): id is string => !!id));
  const knownLotIds = new Set(passport.lots.map((lot) => lot.id));

  if (options.listingScope === "LOT" && selectedLotIds.length !== 1) {
    adapterIssues.push({ code: "lot_selection_required", severity: "BLOCK", message: "Для объявления квартиры выберите ровно один ID лота." });
  }
  if (options.listingScope === "MULTI_LOT_SERIES" && selectedLotIds.length < 2) {
    adapterIssues.push({ code: "series_selection_required", severity: "BLOCK", message: "Для серии выберите минимум два ID лотов." });
  }
  if (options.listingScope === "COMPLEX_CARD" && selectedLotIds.length > 0) {
    adapterIssues.push({ code: "complex_scope_lot_selection_ignored", severity: "REVIEW", message: "Для карточки ЖК выбор отдельных лотов не используется." });
  }
  for (const lotId of selectedLotIds) {
    if (!knownLotIds.has(lotId)) {
      adapterIssues.push({ code: "selected_lot_not_found", severity: "BLOCK", message: `Выбранный лот «${lotId}» отсутствует в паспорте.`, recordId: lotId });
    }
  }

  const sources = new Map(passport.sources.map((source) => [source.id, source]));
  const evidenceLocators = new Map(passport.evidence.map((evidence) => [evidence.id, evidence.locator]));
  const lots = passport.lots
    .filter((lot) => selectedLotIds.includes(lot.id))
    .map((lot) => ({
      id: lot.id,
      buildingId: lot.buildingId,
      facts: (() => {
        const directFacts = passport.facts
          .filter((fact) => fact.scope === "LOT" && fact.subjectId === lot.id)
          .flatMap((fact) => {
            const mapped = toNewBuildFact(fact, sources, evidenceLocators, policyBlockedFactIds);
          if (!mapped) {
          adapterIssues.push({
            code: fact.status === "UNKNOWN" && (fact.normalizedValue === undefined || fact.normalizedValue === null)
              ? "unknown_fact_not_exported"
              : "unsupported_lot_fact_value",
            severity: "REVIEW",
            message: fact.status === "UNKNOWN" && (fact.normalizedValue === undefined || fact.normalizedValue === null)
              ? "Неизвестное значение сохранено в паспорте и намеренно не передано в генератор как факт."
              : "Логический факт лота сохранён в паспорте, но текущий NewBuild Intake поддерживает только текст и числа.",
            recordId: fact.id,
          });
          return [];
        }
            return [mapped];
          });
        const inheritedCandidates = (passport.applicability ?? [])
          .filter((relation) => relation.targetScope === "LOT" &&
            relation.targetSubjectIds.includes(lot.id) &&
            isPassportFactApplicabilityCurrent(relation) &&
            !passportValidation.issues.some((issue) =>
              issue.recordId === relation.id &&
              ["fact_applicability_metadata_invalid", "fact_applicability_target_mismatch"].includes(issue.code)))
          .flatMap((relation) => {
            const fact = passport.facts.find((item) => item.id === relation.factId);
            if (!fact) return [];
            const mapped = toNewBuildFact(fact, sources, evidenceLocators, policyBlockedFactIds, relation, lot.id);
            return mapped ? [{ mapped, relation }] : [];
          });
        const inheritedByKey = new Map<string, typeof inheritedCandidates>();
        for (const candidate of inheritedCandidates) {
          const group = inheritedByKey.get(candidate.mapped.key) ?? [];
          group.push(candidate);
          inheritedByKey.set(candidate.mapped.key, group);
        }
        const inheritedFacts = [...inheritedByKey.entries()].flatMap(([key, candidates]) => {
          const direct = directFacts.find((item) => item.key === key && item.verified);
          const distinctValues = new Set(candidates.map(({ mapped }) => JSON.stringify(mapped.value)));
          if (distinctValues.size > 1 || (direct && candidates.some(({ mapped }) => mapped.value !== direct.value))) {
            adapterIssues.push({
              code: "applicable_fact_value_collision",
              severity: "BLOCK",
              message: `Для факта «${key}» лота «${lot.id}» найдены противоречащие прямые или унаследованные значения; требуется разрешить конфликт.`,
              recordId: candidates[0]!.relation.id,
            });
            return [];
          }
          if (direct) return [];
          // Equal inherited values may be repeated at complex/building scope.
          // Prefer the nearest explicit scope; break same-scope ties by stable fact ID.
          const selected = [...candidates].sort((a, b) => {
            const rank = (scope: string) => scope === "BUILDING" ? 2 : scope === "COMPLEX" ? 1 : 0;
            return rank(b.mapped.scope) - rank(a.mapped.scope) ||
              a.mapped.passportFactId.localeCompare(b.mapped.passportFactId);
          })[0];
          return selected ? [selected.mapped] : [];
        });
        // An unverified direct candidate must not shadow a verified fact explicitly applicable to this lot.
        // Keep only the verified inherited value in the generation adapter; the candidate remains in the passport.
        const directFactsForOutput = directFacts.filter((fact) =>
          !(inheritedFacts.some((inherited) => inherited.key === fact.key && inherited.verified) && !fact.verified),
        );
        return [...directFactsForOutput, ...inheritedFacts];
      })(),
    }));

  const complexFacts = passport.facts
    .filter((fact) => fact.scope === "COMPLEX" && fact.subjectId === passport.complex.id)
    .flatMap((fact) => {
      const mapped = toNewBuildFact(fact, sources, evidenceLocators, policyBlockedFactIds);
      if (!mapped) {
          adapterIssues.push({
            code: fact.status === "UNKNOWN" && (fact.normalizedValue === undefined || fact.normalizedValue === null)
              ? "unknown_fact_not_exported"
              : "unsupported_complex_fact_value",
            severity: "REVIEW",
            message: fact.status === "UNKNOWN" && (fact.normalizedValue === undefined || fact.normalizedValue === null)
              ? "Неизвестное значение сохранено в паспорте и намеренно не передано в генератор как факт."
              : "Логический факт ЖК сохранён в паспорте, но текущий NewBuild Intake поддерживает только текст и числа.",
            recordId: fact.id,
          });
          return [];
        }
      return [mapped];
    });

  const buildingFacts: NewBuildBuildingFacts[] = passport.buildings.map((building) => ({
    buildingId: building.id,
    facts: passport.facts
      .filter((fact) => fact.scope === "BUILDING" && fact.subjectId === building.id)
      .flatMap((fact) => {
        const mapped = toNewBuildFact(fact, sources, evidenceLocators, policyBlockedFactIds);
        if (!mapped) {
          adapterIssues.push({
            code: fact.status === "UNKNOWN" && (fact.normalizedValue === undefined || fact.normalizedValue === null)
              ? "unknown_fact_not_exported"
              : "unsupported_building_fact_value",
            severity: "REVIEW",
            message: fact.status === "UNKNOWN" && (fact.normalizedValue === undefined || fact.normalizedValue === null)
              ? "Неизвестное значение сохранено в паспорте и намеренно не передано в генератор как факт."
              : "Логический факт корпуса сохранён в паспорте, но NewBuild Intake поддерживает только текст и числа.",
            recordId: fact.id,
          });
          return [];
        }
        return [mapped];
      }),
  }));

  const media: NewBuildMediaItem[] = passport.media
    .filter((asset) => asset.subjectScope !== "LOT" || selectedLotIds.includes(asset.subjectId))
    .map((asset) => {
      const source = sources.get(asset.sourceId);
      const isVisualization = asset.kind === "VISUALIZATION";
      return {
        id: asset.id,
        name: asset.displayLabel ?? asset.kind,
        kind: mediaKind(asset.kind),
        subjectScope: asset.subjectScope,
        ...(asset.subjectScope === "LOT" ? { lotId: asset.subjectId } : {}),
        ...(asset.subjectScope === "BUILDING" ? { buildingId: asset.subjectId } : {}),
        source: mediaSource(source),
        ...(source?.url ? { sourceReference: source.url } : {}),
        rights: asset.rightsStatus,
        ...(asset.capturedAt ? { capturedAt: asset.capturedAt } : {}),
        isVisualization,
        ...(asset.displayLabel ? { displayLabel: asset.displayLabel } : {}),
      };
    });

  const profile: NewBuildIntakeProfile = {
    marketType: "NEW_BUILD",
    listingScope: options.listingScope,
    constructionStage: options.constructionStage,
    city: passport.complex.city,
    complexName: passport.complex.name,
    lots,
    complexFacts,
    buildingFacts,
    media,
  };

  return {
    profile,
    passportValidation,
    intakeValidation: validateNewBuildIntake(profile),
    adapterIssues,
  };
}
