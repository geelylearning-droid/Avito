import type {
  PassportFactObservation,
  PassportSource,
  PassportValidationIssue,
  PropertyPassportDraft,
} from "./property-passport.js";

export interface PassportFactPolicy {
  allowedAuthorities: readonly PassportSource["authority"][];
  maxAgeDays: number;
  reviewAuthorities: readonly PassportSource["authority"][];
}

const OFFICIAL_DOCUMENTS: PassportSource["authority"][] = [
  "OFFICIAL_PROJECT_DOCUMENT",
  "OFFICIAL_DEVELOPER",
  "OPERATOR_CONFIRMATION",
];

const LOT_DOCUMENT_AUTHORITIES: PassportSource["authority"][] = [
  ...OFFICIAL_DOCUMENTS,
  "AUTHORIZED_INVENTORY",
];

const POLICIES: Array<{ matches: (key: string) => boolean; policy: PassportFactPolicy }> = [
  {
    matches: (key) => /(?:^|\.)(?:price|availability|mortgage|installment|payment_terms|promotion)(?:$|\.)/i.test(key),
    policy: {
      allowedAuthorities: ["AUTHORIZED_INVENTORY", "OPERATOR_CONFIRMATION"],
      maxAgeDays: 1,
      reviewAuthorities: [],
    },
  },
  {
    matches: (key) => /(?:handover|commissioning|construction_deadline|delivery_date)/i.test(key),
    policy: {
      allowedAuthorities: OFFICIAL_DOCUMENTS,
      maxAgeDays: 365,
      reviewAuthorities: [],
    },
  },
  {
    matches: (key) => /(?:total_area|living_area|kitchen_area|rooms|floor|floors_total|finish|ceiling_height)/i.test(key),
    policy: {
      allowedAuthorities: LOT_DOCUMENT_AUTHORITIES,
      maxAgeDays: 365,
      reviewAuthorities: [],
    },
  },
  {
    matches: (key) => /(?:location|distance|walking_time|route|poi)/i.test(key),
    policy: {
      allowedAuthorities: ["MAP_PROVIDER", "OPERATOR_CONFIRMATION"],
      maxAgeDays: 30,
      reviewAuthorities: [],
    },
  },
  {
    matches: (key) => /(?:yard|courtyard|facade|elevator|parking|infrastructure|amenity|engineering)/i.test(key),
    policy: {
      allowedAuthorities: OFFICIAL_DOCUMENTS,
      maxAgeDays: 365,
      reviewAuthorities: [],
    },
  },
];

const DEFAULT_POLICY: PassportFactPolicy = {
  allowedAuthorities: OFFICIAL_DOCUMENTS,
  maxAgeDays: 365,
  reviewAuthorities: ["SECONDARY"],
};

export function passportFactPolicyFor(factKey: string): PassportFactPolicy {
  return POLICIES.find((entry) => entry.matches(factKey))?.policy ?? DEFAULT_POLICY;
}

const VOLATILE_OFFER_FACT_KEYS = new Set(["price", "availability", "mortgage", "installment", "payment_terms", "promotion"]);

/** Volatile offer facts need a distinct, evidence-linked currentness check before trusted hand-off. */
export function passportFactRequiresExplicitRecheck(factKey: string): boolean {
  const parts = factKey.toLowerCase().split(".");
  return VOLATILE_OFFER_FACT_KEYS.has(parts[parts.length - 1] ?? "");
}

function ageInDays(observedAt: string, asOf: string): number | undefined {
  const observed = Date.parse(observedAt);
  const reference = Date.parse(asOf);
  if (!Number.isFinite(observed) || !Number.isFinite(reference)) return undefined;
  return (reference - observed) / 86_400_000;
}

export function evaluatePassportFactPolicies(
  passport: Pick<PropertyPassportDraft, "facts" | "sources">,
  asOf = new Date().toISOString(),
): PassportValidationIssue[] {
  const issues: PassportValidationIssue[] = [];
  const sources = new Map(passport.sources.map((source) => [source.id, source]));
  const grouped = new Map<string, PassportFactObservation[]>();

  for (const fact of passport.facts) {
    const identity = [fact.scope, fact.subjectId, fact.factKey].join("::");
    const observations = grouped.get(identity) ?? [];
    observations.push(fact);
    grouped.set(identity, observations);

    if (fact.status === "UNKNOWN" || fact.status === "REJECTED") continue;
    const source = sources.get(fact.sourceId);
    if (!source) continue;

    const policy = passportFactPolicyFor(fact.factKey);
    if (passportFactRequiresExplicitRecheck(fact.factKey) &&
        (fact.status === "VERIFIED" || fact.status === "OPERATOR_CONFIRMED") &&
        (!fact.checkedAt || !fact.checkedBy || !fact.checkEvidenceId)) {
      issues.push({
        code: "fact_recheck_required",
        severity: "BLOCK",
        message: `Для актуального коммерческого условия «${fact.factKey}» нужна отдельная повторная проверка с датой, проверяющим и доказательством.`,
        subjectId: fact.subjectId,
        recordId: fact.id,
      });
    }
    if (!policy.allowedAuthorities.includes(source.authority)) {
      issues.push({
        code: "fact_authority_not_allowed",
        severity: fact.status === "VERIFIED" || fact.status === "OPERATOR_CONFIRMED" ? "BLOCK" : "REVIEW",
        message: `Источник «${source.authority}» не подходит для подтверждения характеристики «${fact.factKey}».`,
        subjectId: fact.subjectId,
        recordId: fact.id,
      });
    } else if (policy.reviewAuthorities.includes(source.authority)) {
      issues.push({
        code: "fact_authority_requires_review",
        severity: "REVIEW",
        message: `Источник требует дополнительной проверки для характеристики «${fact.factKey}».`,
        subjectId: fact.subjectId,
        recordId: fact.id,
      });
    }

    const age = ageInDays(fact.checkedAt ?? fact.observedAt, asOf);
    if (age !== undefined && age < 0) {
      issues.push({
        code: "fact_recheck_date_in_future",
        severity: "BLOCK",
        message: `Дата проверки характеристики «${fact.factKey}» находится в будущем.`,
        subjectId: fact.subjectId,
        recordId: fact.id,
      });
    } else if (age !== undefined && age > policy.maxAgeDays) {
      issues.push({
        code: "fact_stale_by_policy",
        severity: "REVIEW",
        message: `Данные «${fact.factKey}» старше допустимого срока обновления (${policy.maxAgeDays} дн.).`,
        subjectId: fact.subjectId,
        recordId: fact.id,
      });
    }
  }

  for (const observations of grouped.values()) {
    const confirmedValues = new Set(observations
      .filter((fact) => fact.status === "VERIFIED" || fact.status === "OPERATOR_CONFIRMED")
      .filter((fact) => fact.normalizedValue !== undefined && fact.normalizedValue !== null)
      .map((fact) => `${typeof fact.normalizedValue}:${String(fact.normalizedValue)}`));
    if (confirmedValues.size > 1) {
      for (const fact of observations) {
        issues.push({
          code: "fact_conflict_detected",
          severity: "BLOCK",
          message: "Для одной характеристики найдены разные подтверждённые значения; требуется ручное разрешение конфликта.",
          subjectId: fact.subjectId,
          recordId: fact.id,
        });
      }
    }
  }

  return issues;
}
