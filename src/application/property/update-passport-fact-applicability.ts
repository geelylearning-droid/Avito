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
  const decision = input.decision;
  if (decision.action === "REVOKE") {
    const existing = current.find((item) => item.id === decision.applicabilityId);
    if (!existing) throw new Error("Связь применимости не найдена в текущей версии.");
    const fact = input.passport.facts.find((item) => item.id === existing.factId);
    if (!fact) throw new Error("Исходный факт отозванной связи не найден.");
    const evidenceId = input.createId();
    if (!evidenceId.trim() || input.passport.evidence.some((item) => item.id === evidenceId)) {
      throw new Error("Сгенерирован повторяющийся ID доказательства отзыва.");
    }
    const revocationEvidence: PassportEvidence = {
      id: evidenceId,
      sourceId: fact.sourceId,
      locatorKind: "MANUAL_CONFIRMATION",
      locator: "manager-applicability-revocation:" + existing.id,
      excerpt: rationale,
    };
    const passport = {
      ...input.passport,
      evidence: [...input.passport.evidence, revocationEvidence],
      applicability: current.filter((item) => item.id !== existing.id),
    };
    const validation = validatePropertyPassportDraft(passport, input.reviewedAt);
    if (validation.status === "BLOCKED") throw new Error("Отзыв связи не прошёл проверку паспорта.");
    return { passport };
  }

  const fact = input.passport.facts.find((item) => item.id === decision.factId);
  if (!fact) throw new Error("Исходный факт не найден.");
  if (fact.status !== "VERIFIED" && fact.status !== "OPERATOR_CONFIRMED") {
    throw new Error("Применимость можно назначать только подтверждённому факту.");
  }
  const source = input.passport.sources.find((item) => item.id === fact.sourceId);
  if (!source || source.accessStatus !== "ALLOWED") throw new Error("Для применимости нужен доступный зарегистрированный источник факта.");
  if (fact.scope === "LOT") throw new Error("Факт квартиры нельзя распространять на другие объекты.");
  if ((fact.scope === "COMPLEX" && decision.targetScope !== "BUILDING" && decision.targetScope !== "LOT") ||
      (fact.scope === "BUILDING" && decision.targetScope !== "LOT")) {
    throw new Error("Разрешены только связи ЖК → корпус/квартира и корпус → квартира.");
  }
  const targets = [...new Set(decision.targetSubjectIds.map((id) => id.trim()).filter(Boolean))];
  if (!targets.length || targets.length !== decision.targetSubjectIds.length) {
    throw new Error("Выберите хотя бы один конкретный корпус или квартиру без повторов.");
  }
  if (decision.effectiveAt && !Number.isFinite(Date.parse(decision.effectiveAt))) {
    throw new Error("Дата начала применимости указана некорректно.");
  }
  if (decision.expiresAt && !Number.isFinite(Date.parse(decision.expiresAt))) {
    throw new Error("Дата окончания применимости указана некорректно.");
  }
  if (decision.effectiveAt && decision.expiresAt && Date.parse(decision.effectiveAt) >= Date.parse(decision.expiresAt)) {
    throw new Error("Дата окончания применимости должна быть позже даты начала.");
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
    targetScope: decision.targetScope,
    targetSubjectIds: targets,
    evidenceId,
    rationale,
    reviewedBy: reviewerId,
    reviewedAt: input.reviewedAt,
    ...(decision.effectiveAt ? { effectiveAt: decision.effectiveAt } : {}),
    ...(decision.expiresAt ? { expiresAt: decision.expiresAt } : {}),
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
