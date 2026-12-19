import {
  passportFactPolicyFor,
  passportFactRequiresExplicitRecheck,
  type PassportFactPolicy,
} from "../../domain/passport-fact-policy.js";
import {
  validatePropertyPassportDraft,
  type PassportEvidence,
  type PassportFactObservation,
  type PropertyPassportDraft,
  type PassportValidationReport,
} from "../../domain/property-passport.js";

export type PassportFactDecision =
  | { action: "APPROVE" }
  | { action: "RECHECK"; rationale: string }
  | { action: "REJECT"; rationale: string }
  | { action: "CORRECT"; value: string | number; unit?: string; rationale: string };

export interface ReviewPassportFactInput {
  passport: PropertyPassportDraft;
  factId: string;
  decision: PassportFactDecision;
  reviewerId: string;
  reviewedAt: string;
  createId: (kind: "fact" | "evidence") => string;
}

export interface ReviewPassportFactResult {
  passport: PropertyPassportDraft;
  reviewedFact: PassportFactObservation;
  correctedFact?: PassportFactObservation;
  validation: PassportValidationReport;
}

function allowedForConfirmation(
  fact: PassportFactObservation,
  passport: PropertyPassportDraft,
): { authority: PassportFactPolicy["allowedAuthorities"][number]; sourceKind: string } {
  const source = passport.sources.find((item) => item.id === fact.sourceId);
  if (!source || source.accessStatus !== "ALLOWED") throw new Error("У факта не найден доступный зарегистрированный источник.");
  const policy = passportFactPolicyFor(fact.factKey);
  if (!policy.allowedAuthorities.includes(source.authority)) {
    throw new Error("Источник не имеет полномочий подтверждать это поле. Добавьте подтверждение из допустимого источника.");
  }
  return { authority: source.authority, sourceKind: source.kind };
}

/**
 * Applies an explicit manager decision to a new passport snapshot.
 * Existing observations are never deleted or edited in storage: the caller
 * persists this returned snapshot as a new immutable DRAFT version.
 */
export function reviewPassportFact(input: ReviewPassportFactInput): ReviewPassportFactResult {
  const reviewerId = input.reviewerId.trim();
  const reviewedAt = input.reviewedAt;
  if (!reviewerId || reviewerId.length > 160 || !Number.isFinite(Date.parse(reviewedAt))) {
    throw new Error("Нужны авторизованный проверяющий и корректное время решения.");
  }

  const original = input.passport.facts.find((fact) => fact.id === input.factId);
  if (!original) throw new Error("Факт не найден в текущей версии паспорта.");
  if (!["CANDIDATE", "CONFLICTED", "STALE", "UNKNOWN"].includes(original.status)) {
    throw new Error("Повторное решение для этого статуса не поддерживается; создайте новое наблюдение.");
  }

  const reviewedOriginal: PassportFactObservation = {
    ...original,
    status: input.decision.action === "REJECT" || input.decision.action === "CORRECT"
      ? "REJECTED"
      : original.status,
    reviewedBy: reviewerId,
    reviewedAt,
    ...(input.decision.action === "REJECT" || input.decision.action === "CORRECT"
      ? { reviewRationale: input.decision.rationale.trim() }
      : {}),
  };

  let correctedFact: PassportFactObservation | undefined;
  let evidence: PassportEvidence[] = [];
  let facts: PassportFactObservation[];

  if (input.decision.action === "RECHECK") {
    const rationale = input.decision.rationale.trim();
    if (!rationale || rationale.length > 1000) throw new Error("Укажите основание повторной проверки (до 1000 символов).");
    const source = input.passport.sources.find((item) => item.id === original.sourceId);
    if (!source || source.accessStatus !== "ALLOWED") throw new Error("Для повторной проверки не найден доступный исходный источник.");
    const evidenceId = input.createId("evidence");
    if (!evidenceId.trim() || input.passport.evidence.some((item) => item.id === evidenceId)) {
      throw new Error("Сгенерирован пустой или повторяющийся ID доказательства.");
    }
    const rechecked: PassportFactObservation = {
      ...original,
      checkedAt: reviewedAt,
      checkedBy: reviewerId,
      checkEvidenceId: evidenceId,
    };
    evidence = [{
      id: evidenceId,
      sourceId: source.id,
      ...(input.passport.evidence.find((item) => item.id === original.evidenceId)?.artifactId
        ? { artifactId: input.passport.evidence.find((item) => item.id === original.evidenceId)!.artifactId }
        : {}),
      locatorKind: "MANUAL_CONFIRMATION",
      locator: "manager-recheck:" + original.id,
      excerpt: rationale,
    }];
    facts = input.passport.facts.map((fact) => fact.id === original.id ? rechecked : fact);
    const passport = { ...input.passport, evidence: [...input.passport.evidence, ...evidence], facts };
    const validation = validatePropertyPassportDraft(passport, reviewedAt);
    if (validation.status === "BLOCKED") throw new Error("Повторная проверка не прошла валидацию паспорта.");
    return { passport, reviewedFact: rechecked, validation };
  }

  if (input.decision.action === "APPROVE") {
    const authority = allowedForConfirmation(original, input.passport).authority;
    if (original.status === "UNKNOWN" || original.normalizedValue === undefined || original.normalizedValue === null) {
      throw new Error("Нельзя подтвердить неизвестное значение. Сначала внесите исправление с доказательством.");
    }
    const status = authority === "OPERATOR_CONFIRMATION" ? "OPERATOR_CONFIRMED" : "VERIFIED";
    const approved: PassportFactObservation = {
      ...reviewedOriginal,
      status,
    };
    facts = input.passport.facts.map((fact) => fact.id === original.id ? approved : fact);
    const passport = { ...input.passport, facts };
    const validation = validatePropertyPassportDraft(passport, reviewedAt);
    if (validation.status === "BLOCKED") {
      throw new Error("Подтверждение создаёт блокирующее противоречие или нарушает политику источников.");
    }
    return { passport, reviewedFact: approved, validation };
  }

  if (!input.decision.rationale.trim() || input.decision.rationale.trim().length > 1000) {
    throw new Error("Укажите основание решения (до 1000 символов).");
  }

  facts = input.passport.facts.map((fact) => fact.id === original.id ? reviewedOriginal : fact);

  if (input.decision.action === "CORRECT") {
    if (input.decision.value === "" || (typeof input.decision.value === "number" && !Number.isFinite(input.decision.value))) {
      throw new Error("Исправленное значение должно быть заполнено.");
    }
    const operatorSource = input.passport.sources.find((source) =>
      source.kind === "OPERATOR" && source.authority === "OPERATOR_CONFIRMATION" && source.accessStatus === "ALLOWED");
    if (!operatorSource) {
      throw new Error("Для исправления нужен зарегистрированный источник OPERATOR / OPERATOR_CONFIRMATION.");
    }
    const evidenceId = input.createId("evidence");
    const factId = input.createId("fact");
    if (!evidenceId.trim() || !factId.trim() ||
        input.passport.evidence.some((item) => item.id === evidenceId) ||
        input.passport.facts.some((item) => item.id === factId)) {
      throw new Error("Сгенерированы пустые или повторяющиеся ID доказательства/факта.");
    }
    const value = input.decision.value;
    evidence = [{
      id: evidenceId,
      sourceId: operatorSource.id,
      locatorKind: "MANUAL_CONFIRMATION",
      locator: "manager-correction:" + original.id,
      excerpt: input.decision.rationale.trim(),
    }];
    const requiresRecheck = passportFactRequiresExplicitRecheck(original.factKey);
    correctedFact = {
      id: factId,
      factKey: original.factKey,
      scope: original.scope,
      subjectId: original.subjectId,
      rawValue: value,
      normalizedValue: value,
      ...(input.decision.unit?.trim() ? { unit: input.decision.unit.trim() } : original.unit ? { unit: original.unit } : {}),
      sourceId: operatorSource.id,
      evidenceId,
      status: requiresRecheck ? "CANDIDATE" : "OPERATOR_CONFIRMED",
      extractionMethod: "MANUAL",
      confidence: 1,
      observedAt: reviewedAt,
      ...(!requiresRecheck ? { reviewedBy: reviewerId, reviewedAt } : {}),
    };
    facts = [...facts, correctedFact];
  }

  const passport: PropertyPassportDraft = {
    ...input.passport,
    evidence: [...input.passport.evidence, ...evidence],
    facts,
  };
  const validation = validatePropertyPassportDraft(passport, reviewedAt);
  if (validation.status === "BLOCKED") {
    throw new Error("Решение не прошло проверку паспорта. Устраните блокирующие ошибки перед сохранением.");
  }
  return {
    passport,
    reviewedFact: reviewedOriginal,
    ...(correctedFact ? { correctedFact } : {}),
    validation,
  };
}
