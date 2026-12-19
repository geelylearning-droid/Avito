import {
  validatePropertyPassportDraft,
  type PassportScope,
  type PropertyPassportDraft,
  type PassportFactObservation,
} from "../../domain/property-passport.js";

const ALLOWED_MANUAL_FACTS: Readonly<Record<string, PassportScope>> = {
  "property.name": "COMPLEX",
  "property.description": "COMPLEX",
  "property.city": "COMPLEX",
  "property.street": "COMPLEX",
  "property.postal_code": "COMPLEX",
  "property.developer": "COMPLEX",
  "property.name@building": "BUILDING",
  "property.description@building": "BUILDING",
  "property.city@building": "BUILDING",
  "property.street@building": "BUILDING",
  "property.name@lot": "LOT",
  "property.description@lot": "LOT",
  "property.price": "LOT",
  "property.currency": "LOT",
  "property.area": "LOT",
  "property.rooms": "LOT",
  "property.city@lot": "LOT",
  "property.street@lot": "LOT",
};

export interface AddPassportFactInput {
  passport: PropertyPassportDraft;
  scope: PassportScope;
  factKey: string;
  subjectId: string;
  value: string | number;
  unit?: string;
  rationale: string;
  reviewerId: string;
  observedAt: string;
  createId: (kind: "fact" | "evidence") => string;
}

export interface AddPassportFactResult {
  passport: PropertyPassportDraft;
  fact: PassportFactObservation;
  validation: ReturnType<typeof validatePropertyPassportDraft>;
}

function subjectExists(passport: PropertyPassportDraft, scope: PassportScope, subjectId: string): boolean {
  if (scope === "COMPLEX") return passport.complex.id === subjectId;
  if (scope === "BUILDING") return passport.buildings.some((item) => item.id === subjectId);
  return passport.lots.some((item) => item.id === subjectId);
}

/** Adds a manager-entered observation as an unconfirmed candidate in a new passport snapshot. */
export function addPassportFact(input: AddPassportFactInput): AddPassportFactResult {
  const factKey = input.factKey.trim();
  const subjectId = input.subjectId.trim();
  const reviewerId = input.reviewerId.trim();
  const rationale = input.rationale.trim();
  const value = typeof input.value === "string" ? input.value.trim() : input.value;
  if (!factKey || ALLOWED_MANUAL_FACTS[factKey] !== input.scope) {
    throw new Error("Эта характеристика недоступна для ручного ввода на выбранном уровне объекта.");
  }
  if (!subjectId || !subjectExists(input.passport, input.scope, subjectId)) {
    throw new Error("Выбранный объект не найден в текущей версии паспорта.");
  }
  if ((typeof value === "string" && !value) || (typeof value === "number" && !Number.isFinite(value))) {
    throw new Error("Укажите корректное значение факта.");
  }
  if (typeof value === "string" && value.length > 300) throw new Error("Значение не должно превышать 300 символов.");
  if (input.unit && input.unit.trim().length > 40) throw new Error("Единица измерения не должна превышать 40 символов.");
  if (!rationale || rationale.length > 1000) throw new Error("Укажите происхождение значения (до 1000 символов).");
  if (!reviewerId || reviewerId.length > 160 || !Number.isFinite(Date.parse(input.observedAt))) {
    throw new Error("Нужны авторизованный менеджер и корректная дата наблюдения.");
  }
  const source = input.passport.sources.find((item) =>
    item.kind === "OPERATOR" && item.authority === "OPERATOR_CONFIRMATION" && item.accessStatus === "ALLOWED");
  if (!source) throw new Error("В паспорте не найден разрешённый источник ручного подтверждения менеджера.");
  const factId = input.createId("fact");
  const evidenceId = input.createId("evidence");
  if (!factId.trim() || !evidenceId.trim() ||
      input.passport.facts.some((item) => item.id === factId) ||
      input.passport.evidence.some((item) => item.id === evidenceId)) {
    throw new Error("Сгенерированы пустые или повторяющиеся ID факта/доказательства.");
  }
  const fact: PassportFactObservation = {
    id: factId,
    factKey,
    scope: input.scope,
    subjectId,
    rawValue: value,
    normalizedValue: value,
    ...(input.unit?.trim() ? { unit: input.unit.trim() } : {}),
    sourceId: source.id,
    evidenceId,
    status: "CANDIDATE",
    extractionMethod: "MANUAL",
    confidence: 1,
    observedAt: input.observedAt,
  };
  const passport: PropertyPassportDraft = {
    ...input.passport,
    evidence: [...input.passport.evidence, {
      id: evidenceId,
      sourceId: source.id,
      locatorKind: "MANUAL_CONFIRMATION",
      locator: "manager-entry:" + factId,
      excerpt: rationale,
    }],
    facts: [...input.passport.facts, fact],
  };
  const validation = validatePropertyPassportDraft(passport, input.observedAt);
  if (validation.status === "BLOCKED") throw new Error("Ручной факт не прошёл проверку структуры и происхождения паспорта.");
  return { passport, fact, validation };
}
