import type { PropertyFactStatus } from "../../domain/property-knowledge.js";
import type { Provenance } from "../../domain/model.js";

export interface FactVerificationDb {
  query(sql: string, params?: unknown[]): Promise<{ rows: any[] }>;
}

export type FactVerificationReason =
  | "fact_not_found"
  | "not_confirmed"
  | "no_evidence"
  | "no_trusted_supporting_evidence"
  | "contradictory_evidence"
  | "source_access_not_approved"
  | "expired"
  | "future_dated_evidence"
  | "evidence_too_old"
  | "manual_review_missing"
  | "competing_values"
  | "no_matching_property_fact"
  | "human_review_missing"
  | "verification_timestamp_missing";

export interface FactVerificationResult {
  factId: string;
  status: PropertyFactStatus;
  eligible: boolean;
  reasons: FactVerificationReason[];
  evidence: { total: number; trustedSupporting: number; trustedContradicting: number };
  provenance?: Provenance;
  evaluatedAt: string;
}

export interface FactVerificationPolicy {
  asOf?: Date;
  maxEvidenceAgeDaysByField?: Readonly<Record<string, number>>;
}

/**
 * A confirmed status is necessary but not sufficient for an advertising claim.
 * Only explicitly approved registered sources or a human-reviewed passport
 * snapshot can provide trusted evidence. Unknown source-record mappings fail closed.
 */
export async function verifyFactForListingClaim(
  db: FactVerificationDb,
  factId: string,
  policy: FactVerificationPolicy = {},
): Promise<FactVerificationResult> {
  const asOf = policy.asOf ?? new Date();
  if (!Number.isFinite(asOf.getTime())) throw new Error("asOf must be a valid date.");

  const result = await db.query(
    `SELECT f.id, f.status, f.field_key, f.valid_until, f.verified_at,
            e.id AS evidence_id, e.observed_at, e.evidence_role, e.source_url,
            e.source_record_id, s.access_review_status,
            latest_review.decision AS latest_review_decision,
            latest_review.resulting_status AS latest_review_status,
            latest_review.created_at AS latest_review_at,
            group_state.active_value_count
     FROM property_facts f
     LEFT JOIN property_fact_evidence e ON e.fact_id = f.id
     LEFT JOIN knowledge_sources s ON s.id = e.source_id
     LEFT JOIN LATERAL (
       SELECT decision, resulting_status, created_at
       FROM property_fact_reviews
       WHERE fact_id = f.id
       ORDER BY created_at DESC, id DESC
       LIMIT 1
     ) latest_review ON true
     LEFT JOIN LATERAL (
       SELECT COUNT(DISTINCT other.normalized_value)::integer AS active_value_count
       FROM property_facts other
       WHERE other.property_id = f.property_id
         AND other.scope = f.scope
         AND other.field_key = f.field_key
         AND other.status IN ('confirmed','pending_review','conflict','stale')
     ) group_state ON true
     WHERE f.id = $1::uuid
     ORDER BY e.observed_at DESC NULLS LAST, e.id`,
    [factId],
  );

  const evaluatedAt = asOf.toISOString();
  if (!result.rows.length) {
    return { factId, status: "unknown", eligible: false, reasons: ["fact_not_found"],
      evidence: { total: 0, trustedSupporting: 0, trustedContradicting: 0 }, evaluatedAt };
  }

  const first = result.rows[0];
  const status = first.status as PropertyFactStatus;
  const reasons: FactVerificationReason[] = [];
  const rows = result.rows.filter((row: any) => row.evidence_id != null);
  let trustedSupporting = 0;
  let trustedContradicting = 0;
  const trustedSupportingRows: any[] = [];
  let hasUnapprovedSource = false;
  let hasManualReviewMissing = false;
  let hasFutureEvidence = false;
  let hasOldEvidence = false;
  const fieldKey = String(first.field_key);
  const defaultMaxAgeDays = fieldKey === "price" ? 7 :
    /^transport\d+$/.test(fieldKey) ? 90 :
    /^feature\d+$/.test(fieldKey) ? 365 : undefined;
  const maxAgeDays = policy.maxEvidenceAgeDaysByField?.[fieldKey] ?? defaultMaxAgeDays;

  if (status !== "confirmed") reasons.push("not_confirmed");
  if (first.latest_review_decision !== "confirm" || first.latest_review_status !== "confirmed") reasons.push("human_review_missing");
  if (first.verified_at == null && first.latest_review_at == null) reasons.push("verification_timestamp_missing");
  if (Number(first.active_value_count ?? 0) > 1) reasons.push("competing_values");
  if (rows.length === 0) reasons.push("no_evidence");

  for (const row of rows) {
    const observedAt = new Date(row.observed_at);
    if (!Number.isFinite(observedAt.getTime()) || observedAt.getTime() > asOf.getTime()) {
      hasFutureEvidence = true;
      continue;
    }
    if (maxAgeDays !== undefined) {
      if (!Number.isFinite(maxAgeDays) || maxAgeDays < 0) throw new Error("Evidence age policy must be a non-negative number of days.");
      if (asOf.getTime() - observedAt.getTime() > maxAgeDays * 86400000) {
        hasOldEvidence = true;
        continue;
      }
    }

    const approvedRegisteredSource = row.access_review_status === "approved";
    const reviewedPassport = typeof row.source_url === "string" &&
      row.source_url.startsWith("passport-document:") &&
      row.latest_review_decision === "confirm" &&
      row.latest_review_status === "confirmed";
    if (!approvedRegisteredSource && !reviewedPassport) {
      if (typeof row.source_url === "string" && row.source_url.startsWith("passport-document:")) {
        hasManualReviewMissing = true;
      } else {
        hasUnapprovedSource = true;
      }
      continue;
    }

    if (row.evidence_role === "supports") { trustedSupporting += 1; trustedSupportingRows.push(row); }
    if (row.evidence_role === "contradicts") trustedContradicting += 1;
  }

  if (hasUnapprovedSource) reasons.push("source_access_not_approved");
  if (hasManualReviewMissing) reasons.push("manual_review_missing");
  if (rows.length > 0 && trustedSupporting === 0) reasons.push("no_trusted_supporting_evidence");
  if (trustedContradicting > 0) reasons.push("contradictory_evidence");
  if (hasFutureEvidence) reasons.push("future_dated_evidence");
  if (hasOldEvidence) reasons.push("evidence_too_old");

  if (first.valid_until != null) {
    const validUntil = new Date(first.valid_until);
    if (!Number.isFinite(validUntil.getTime()) || validUntil.getTime() <= asOf.getTime()) reasons.push("expired");
  }

  const uniqueReasons = [...new Set(reasons)];
  const eligible = uniqueReasons.length === 0;
  const bestEvidence = trustedSupportingRows
    .slice()
    .sort((a, b) => new Date(b.observed_at).getTime() - new Date(a.observed_at).getTime())[0];
  const verifiedAt = first.verified_at ?? first.latest_review_at;
  const provenance: Provenance | undefined = eligible && bestEvidence && verifiedAt
    ? {
        source: typeof bestEvidence.source_url === "string" && bestEvidence.source_url.startsWith("passport-document:")
          ? "operator"
          : "property_system",
        sourceRecordId: String(bestEvidence.source_record_id ?? bestEvidence.source_url ?? ("pkp-fact:" + first.id)),
        observedAt: new Date(bestEvidence.observed_at).toISOString(),
        verifiedAt: new Date(verifiedAt).toISOString(),
      }
    : undefined;
  return {
    factId: String(first.id), status, eligible, reasons: uniqueReasons,
    evidence: { total: rows.length, trustedSupporting, trustedContradicting },
    ...(provenance ? { provenance } : {}), evaluatedAt,
  };
}


export interface DraftClaimToVerify {
  key: string;
  value: string | number;
}

export interface DraftClaimVerification {
  key: string;
  value: string | number;
  factId?: string;
  provenance?: Provenance;
  eligible: boolean;
  reasons: FactVerificationReason[];
}

/** Verify every proposed draft claim against the canonical PKP record for this property. */
export async function verifyDraftClaims(
  db: FactVerificationDb,
  propertyId: string,
  claims: readonly DraftClaimToVerify[],
  policy: FactVerificationPolicy = {},
): Promise<DraftClaimVerification[]> {
  const fieldKeyByClaim: Record<string, string> = {
    rooms: "rooms",
    areaM2: "area",
    complex: "complex",
    address: "address",
    floor: "floor",
    floorsTotal: "floorsTotal",
    priceRubles: "price",
    kitchenAreaM2: "kitchenArea",
  };
  const rows = await db.query(
    "SELECT id, field_key, normalized_value FROM property_facts WHERE property_id=$1::uuid",
    [propertyId],
  );
  return Promise.all(claims.map(async (claim): Promise<DraftClaimVerification> => {
    const fieldKey = fieldKeyByClaim[claim.key] ??
      (/^(feature|transport)\d+$/.test(claim.key) ? claim.key : undefined);
    if (!fieldKey) {
      return { ...claim, eligible: false, reasons: ["no_matching_property_fact"] };
    }
    const normalized = String(claim.value).trim();
    const matches = rows.rows.filter((row: any) =>
      row.field_key === fieldKey && String(row.normalized_value).trim() === normalized,
    );
    if (!matches.length) {
      return { ...claim, eligible: false, reasons: ["no_matching_property_fact"] };
    }
    const assessments = await Promise.all(matches.map((match: any) =>
      verifyFactForListingClaim(db, String(match.id), policy),
    ));
    const eligible = assessments.find((assessment) => assessment.eligible);
    if (eligible) {
      return { ...claim, factId: eligible.factId, provenance: eligible.provenance, eligible: true, reasons: [] };
    }
    const reasons = [...new Set(assessments.flatMap((assessment) => assessment.reasons))];
    return { ...claim, factId: assessments[0]?.factId, eligible: false, reasons };
  }));
}
