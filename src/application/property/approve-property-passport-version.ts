import {
  validatePropertyPassportVersion,
  type PassportValidationReport,
  type PropertyPassportVersion,
} from "../../domain/property-passport.js";

export interface ApprovePropertyPassportVersionInput {
  current: PropertyPassportVersion;
  reviewerId: string;
  approvedAt: string;
  createId: () => string;
}

export interface ApprovePropertyPassportVersionResult {
  version: PropertyPassportVersion;
  validation: PassportValidationReport;
}

/**
 * Creates a new immutable APPROVED passport version from the exact current
 * DRAFT snapshot. It never mutates the source version or approves stale input.
 */
export function approvePropertyPassportVersion(
  input: ApprovePropertyPassportVersionInput,
): ApprovePropertyPassportVersionResult {
  const reviewerId = input.reviewerId.trim();
  if (input.current.status !== "DRAFT") {
    throw new Error("Утвердить можно только текущую DRAFT-версию паспорта.");
  }
  if (!reviewerId || reviewerId.length > 160 ||
      !Number.isFinite(Date.parse(input.approvedAt)) ||
      typeof input.createId !== "function") {
    throw new Error("Для утверждения нужны авторизованный менеджер и корректная дата решения.");
  }

  const version: PropertyPassportVersion = {
    id: input.createId(),
    passportId: input.current.passportId,
    version: input.current.version + 1,
    status: "APPROVED",
    snapshot: input.current.snapshot,
    createdAt: input.approvedAt,
    createdBy: reviewerId,
    approvedBy: reviewerId,
    approvedAt: input.approvedAt,
  };
  if (!version.id.trim() || version.id === input.current.id) {
    throw new Error("Не удалось создать уникальный ID утверждённой версии паспорта.");
  }

  const validation = validatePropertyPassportVersion(version, input.approvedAt);
  if (validation.status !== "VALID") {
    const blockers = validation.issues.map((issue) => issue.code).join(", ");
    throw new Error("Паспорт нельзя утвердить: сначала устраните все ошибки и замечания проверки." +
      (blockers ? " " + blockers : ""));
  }
  return { version, validation };
}
