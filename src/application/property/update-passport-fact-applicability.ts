import {
  validatePropertyPassportDraft,
  type PassportEvidence,
  type PassportFactApplicability,
  type PropertyPassportDraft,
} from "../../domain/property-passport.js";

export type ApplicabilityDecision =
  | { action: "CREATE"; factId: string; targetScope: "BUILDING" | "LOT"; targetSubjectIds: string[]; rationale: string; effectiveAt?: string; expiresAt?: string }
  | { action: "REVOKE"; applicabilityId: string; rationale: string };

export function updatePassportFactApplicability(input: {
  passport: PropertyPassportDraft;
  decision: ApplicabilityDecision;
  reviewerId: string;
  reviewedAt: string;
  createId: () => string;
}): { passport: PropertyPassportDraft; applicability?: PassportFactApplicability } {
  const reviewerId = input.reviewerId.trim();
  const rationale = input.decision.rationale.trim();
  if (!reviewerId || !rationale || rationale.length > 1000 || !Number.isFinite(Date.parse(input.reviewedAt))) {
    throw new Error("Укажите проверяющего, дату и основание решения (до 1000 символов).");
  }
  const current = input.passport.applicability ?? [];
  if (input.decision.action === "REVOKE") {
    const existing = current.find((item) => item.id === input.decision.applicabilityId);
    if (!existing) throw new Error("Связь применимости не найдена в текущей версии.");
    const passport = { ...input.passport, applicability: current.filter((item) => item.id !== existing.id) };
    return { passport };
  }

  const fact = input.passport.facts.find((item) => item.id === input.decision.factId);
  if (!fact) throw new Error("Исходный факт не найден.");
  const source = input.passport.sources.find((item) => item.id === fact.sourceId);
  if (!source || source.accessStatus !== "ALLOWED") throw new Error("Для применимости нужен доступный зарегистрированный источник факта.");
  if (fact.scope === "LOT") throw new Error("Факт квартиры нельзя распространять на другие объекты.");
  if ((fact.scope === "COMPLEX" && input.decision.targetScope !== "BUILDING" && input.decision.targetScope !== "LOT") ||
      (fact.scope === "BUILDING" && input.decision.targetScope !== "LOT")) {
    throw new Error("Разрешены только связи ЖК → корпус/квартира и корпус → квартира.");
  }
  const targets = [...new Set(input.decision.targetSubjectIds.map((id) => id.trim()).filter(Boolean))];
  if (!targets.length || targets.length !== input.decision.targetSubjectIds.length) {
    throw new Error("Выберите хотя бы один конкретный корпус или квартиру без повторов.");
  }
  const evidenceId = input.createId();
  const applicabilityId = input.createId();
  if (!evidenceId.trim() || !applicabilityId.trim() ||
      input.passport.evidence.some((item) => item.id === evidenceId) ||
      current.some((item) => item.id === applicabilityId)) throw new Error("Сгенерированы повторяющиеся ID.");
  const evidence: PassportEvidence = {
    id: evidenceId,
    sourceId: fact.sourceId,
    locatorKind: "MANUAL_CONFIRMATION",
    locator: "manager-applicability:" + applicabilityId,
    excerpt: rationale,
  };
  const applicability: PassportFactApplicability = {
    id: applicabilityId,
    factId: fact.id,
    targetScope: input.decision.targetScope,
    targetSubjectIds: targets,
    evidenceId,
    rationale,
    reviewedBy: reviewerId,
    reviewedAt: input.reviewedAt,
    ...(input.decision.effectiveAt ? { effectiveAt: input.decision.effectiveAt } : {}),
    ...(input.decision.expiresAt ? { expiresAt: input.decision.expiresAt } : {}),
  };
  const passport = {
    ...input.passport,
    evidence: [...input.passport.evidence, evidence],
    applicability: [...current, applicability],
  };
  const validation = validatePropertyPassportDraft(passport, input.reviewedAt);
  if (validation.status === "BLOCKED") throw new Error("Связь не прошла проверку иерархии, доказательства или дат.");
  return { passport, applicability };
}
