import type { Listing, Property, UUID } from "../../domain/model.js";
import type { ContentValidationResult } from "../content/content-validator.js";
import type { GalleryVersion } from "../media/gallery-engine.js";
import type { PhotoAssessment } from "../media/photo-intelligence.js";
import type { ComplianceFinding, ComplianceReport } from "./types.js";

export type PreflightStatus = "READY" | "NEEDS_HUMAN_REVIEW" | "BLOCKED";

export interface DuplicateCheck {
  exactDuplicateListingIds: UUID[];
  possibleDuplicateListingIds: UUID[];
}

export interface BudgetCheck {
  paidActionRequested: boolean;
  maxCommitmentKopecks?: number;
  approvedBudgetKopecks?: number;
}

export interface PreflightInput {
  listing: Listing;
  property: Property;
  content: ContentValidationResult;
  gallery?: GalleryVersion;
  photoAssessments: readonly PhotoAssessment[];
  avitoFindings: readonly ComplianceFinding[];
  duplicates: DuplicateCheck;
  budget: BudgetCheck;
  checkedAt: string;
}

export interface PreflightResult {
  listingId: UUID;
  status: PreflightStatus;
  findings: ComplianceFinding[];
  report: ComplianceReport;
}

export function runPreflight(input: PreflightInput): PreflightResult {
  const findings: ComplianceFinding[] = [...input.avitoFindings];

  if (input.property.status !== "AVAILABLE" || input.property.available === false) {
    findings.push({ ruleId: "object.available", severity: "BLOCK", message: "Объект не подтвержден как доступный к продаже." });
  }
  if (!input.property.priceKopecks) {
    findings.push({ ruleId: "data.price", severity: "REVIEW", message: "Цена объекта отсутствует или не подтверждена." });
  }

  for (const issue of input.content.issues) {
    findings.push({
      ruleId: `content.${issue}`,
      severity: input.content.status === "BLOCKED" ? "BLOCK" : "REVIEW",
      message: issue,
    });
  }

  if (!input.gallery || input.gallery.orderedPhotoIds.length === 0) {
    findings.push({ ruleId: "photo.gallery", severity: "REVIEW", message: "Нет готовой галереи для публикации." });
  }
  if (input.photoAssessments.some((x) => x.issues.includes("misleading_visual_change"))) {
    findings.push({ ruleId: "photo.misleading", severity: "BLOCK", message: "Обнаружено изображение, способное искажать характеристики объекта." });
  }

  if (input.duplicates.exactDuplicateListingIds.length > 0) {
    findings.push({
      ruleId: "duplicate.exact",
      severity: "BLOCK",
      message: "Обнаружено активное объявление того же объекта; автоматическая публикация запрещена.",
      evidence: { listingIds: input.duplicates.exactDuplicateListingIds },
    });
  }
  if (input.duplicates.possibleDuplicateListingIds.length > 0) {
    findings.push({
      ruleId: "duplicate.possible",
      severity: "REVIEW",
      message: "Есть возможные дубли; требуется проверка человеком.",
      evidence: { listingIds: input.duplicates.possibleDuplicateListingIds },
    });
  }

  if (input.budget.paidActionRequested) {
    if (input.budget.maxCommitmentKopecks === undefined || input.budget.approvedBudgetKopecks === undefined) {
      findings.push({ ruleId: "budget.missing_limit", severity: "BLOCK", message: "Платное действие без подтвержденного лимита бюджета." });
    } else if (input.budget.maxCommitmentKopecks > input.budget.approvedBudgetKopecks) {
      findings.push({ ruleId: "budget.exceeds_limit", severity: "BLOCK", message: "Максимальное финансовое обязательство превышает одобренный бюджет." });
    }
  }

  const status: PreflightStatus = findings.some((x) => x.severity === "BLOCK")
    ? "BLOCKED"
    : findings.some((x) => x.severity === "REVIEW") ? "NEEDS_HUMAN_REVIEW" : "READY";

  return {
    listingId: input.listing.id,
    status,
    findings,
    report: {
      id: crypto.randomUUID(),
      listingId: input.listing.id,
      findings,
      checkedAt: input.checkedAt,
    },
  };
}
