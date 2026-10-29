import type { ISODateTime, UUID } from "../../domain/model.js";

export type ComplianceSeverity = "INFO" | "REVIEW" | "BLOCK";
export type ComplianceEvidenceClass = "A" | "B" | "C" | "D" | "E";

export interface ComplianceRule {
  id: string;
  scope: "OBJECT" | "DATA" | "CONTENT" | "PHOTO" | "AVITO" | "DUPLICATE" | "BUDGET";
  description: string;
  severity: ComplianceSeverity;
  evidenceClass: ComplianceEvidenceClass;
  sourceReference: string;
  verifiedAt?: ISODateTime;
  staleAfter?: ISODateTime;
}

export interface ComplianceFinding {
  ruleId: string;
  severity: ComplianceSeverity;
  message: string;
  evidence?: Record<string, unknown>;
}

export interface ComplianceReport {
  id: UUID;
  listingId: UUID;
  findings: ComplianceFinding[];
  checkedAt: ISODateTime;
}
