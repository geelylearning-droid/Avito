import type { PropertyFactStatus } from "../../domain/property-knowledge.js";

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
  | "manual_review_missing";

export interface FactVerificationResult {
  factId: string;
  status: PropertyFactStatus;
  eligible: boolean;
  reasons: FactVerificationReason[];
  evidence: { total: number; trustedSupporting: number; trustedContradicting: number };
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
    `SELECT f.id, f.status, f.field_key, f.valid_until,
            e.id AS evidence_id, e.observed_at, e.evidence_role, e.source_url,
            e.source_record_id, s.access_review_status,
            latest_review.decision AS latest_review_decision,
            latest_review.resulting_status AS latest_review_status
     FROM property_facts f
     LEFT JOIN property_fact_evidence e ON e.fact_id = f.id
     LEFT JOIN knowledge_sources s ON s.id = e.source_id
     LEFT JOIN LATERAL (
       SELECT decision, resulting_status
       FROM property_fact_reviews
       WHERE fact_id = f.id
       ORDER BY created_at DESC, id DESC
       LIMIT 1
     ) latest_review ON true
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
  let hasUnapprovedSource = false;
  let hasFutureEvidence = false;
  let hasOldEvidence = false;
  const maxAgeDays = policy.maxEvidenceAgeDaysByField?.[String(first.field_key)];

  if (status !== "confirmed") reasons.push("not_confirmed");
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
      hasUnapprovedSource = true;
      continue;
    }

    if (row.evidence_role === "supports") trustedSupporting += 1;
    if (row.evidence_role === "contradicts") trustedContradicting += 1;
  }

  if (hasUnapprovedSource) reasons.push("source_access_not_approved");
  if (rows.length > 0 && trustedSupporting === 0) {
    const hasPassportEvidence = rows.some((row: any) => typeof row.source_url === "string" && row.source_url.startsWith("passport-document:"));
    if (hasPassportEvidence && first.latest_review_decision !== "confirm") reasons.push("manual_review_missing");
    else reasons.push("no_trusted_supporting_evidence");
  }
  if (trustedContradicting > 0) reasons.push("contradictory_evidence");
  if (hasFutureEvidence) reasons.push("future_dated_evidence");
  if (hasOldEvidence) reasons.push("evidence_too_old");

  if (first.valid_until != null) {
    const validUntil = new Date(first.valid_until);
    if (!Number.isFinite(validUntil.getTime()) || validUntil.getTime() <= asOf.getTime()) reasons.push("expired");
  }

  const uniqueReasons = [...new Set(reasons)];
  return {
    factId: String(first.id), status, eligible: uniqueReasons.length === 0, reasons: uniqueReasons,
    evidence: { total: rows.length, trustedSupporting, trustedContradicting }, evaluatedAt,
  };
}
