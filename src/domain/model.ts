export type UUID = string;
export type ISODateTime = string;
export type MoneyKopecks = number;

export type SourceKind =
  | "property_system"
  | "crm"
  | "avito"
  | "operator"
  | "derived"
  | "ai";

export interface Provenance {
  source: SourceKind;
  sourceRecordId?: string;
  observedAt: ISODateTime;
  verifiedAt?: ISODateTime;
  confidence?: number;
  /** Exact evidence lineage when a claim originates in the Property Passport. */
  sourceReference?: string;
  evidenceReference?: string;
  passportId?: string;
  passportVersion?: number;
  passportScope?: "COMPLEX" | "BUILDING" | "LOT";
  passportSubjectId?: string;
  applicabilityRelationId?: string;
}

export type AutonomyLevel = "L0" | "L1" | "L2" | "L3";

export type PropertyStatus =
  | "AVAILABLE"
  | "RESERVED"
  | "SOLD"
  | "UNAVAILABLE"
  | "UNKNOWN";

export interface GeoPoint {
  lat: number;
  lon: number;
}

export interface Property {
  id: UUID;
  avitoItemId?: string;
  complex?: string;
  address?: string;
  geo?: GeoPoint;
  propertyType: string;
  rooms?: number;
  areaM2?: number;
  kitchenAreaM2?: number;
  floor?: number;
  floorsTotal?: number;
  priceKopecks?: MoneyKopecks;
  pricePerM2Kopecks?: MoneyKopecks;
  status: PropertyStatus;
  available?: boolean;
  appearedAt?: ISODateTime;
  features: readonly string[];
  advantages: readonly string[];
  disadvantages: readonly string[];
  infrastructureFacts: readonly string[];
  transportFacts: readonly string[];
  targetAudiences: readonly string[];
  provenance: Record<string, Provenance>;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export type ListingState =
  | "DRAFT"
  | "VALIDATION"
  | "READY"
  | "PUBLISHED"
  | "MODERATION"
  | "ACTIVE"
  | "PROMOTED"
  | "EXPIRING"
  | "EXPIRED"
  | "REPUBLISH_REVIEW"
  | "REJECTED"
  | "BLOCKED"
  | "NEEDS_HUMAN_REVIEW"
  | "ARCHIVED";

export interface Listing {
  id: UUID;
  propertyId: UUID;
  platform: "avito";
  externalItemId?: string;
  state: ListingState;
  contentVersionId?: UUID;
  mediaVersionId?: UUID;
  moderationReason?: string;
  publishedAt?: ISODateTime;
  activatedAt?: ISODateTime;
  expiresAt?: ISODateTime;
  archivedAt?: ISODateTime;
  lastPlatformSyncAt?: ISODateTime;
  autonomyLevel: AutonomyLevel;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface ClaimEvidence {
  claim: string;
  provenance: Provenance;
}

export interface ContentCriticFeedback {
  id: UUID;
  contentVersionId: UUID;
  issueCode: string;
  route: "FACT" | "BUYER_STRATEGY" | "STRUCTURE" | "EXPRESSION" | "COMPLIANCE";
  severity: "INFO" | "REVIEW" | "BLOCK";
  excerpt?: string;
  reason: string;
  suggestedAction: string;
  decision: "ACCEPTED" | "REJECTED";
  rationale: string;
  /** Operator-entered label; not an authenticated identity assertion. */
  reviewerLabel: string;
  recordedAt: ISODateTime;
}

export interface ContentCriticFeedbackPattern {
  issueCode: string;
  route: ContentCriticFeedback["route"];
  totalCount: number;
  acceptedCount: number;
  rejectedCount: number;
  distinctContentVersions: number;
  latestRecordedAt: ISODateTime;
  patternStatus: "ACCEPTED_PATTERN_CANDIDATE" | "REJECTED_PATTERN_CANDIDATE" | "MIXED_REVIEW_REQUIRED";
  sampleRationales: string[];
  suggestedAction: string;
}

export interface ContentVersion {
  id: UUID;
  propertyId: UUID;
  listingId?: UUID;
  title: string;
  description: string;
  audience?: string;
  sellingPoints: string[];
  claims: ClaimEvidence[];
  generator?: {
    provider?: string;
    model?: string;
    promptVersion?: string;
    angle?: "FACT_FIRST" | "LIFESTYLE" | "INVESTMENT";
    passportId?: string;
    passportVersion?: number;
    selectedLotId?: string;
    constructionStage?: "PLANNED" | "UNDER_CONSTRUCTION" | "COMMISSIONED" | "UNKNOWN";
    /** Immutable content-version lineage for an operator-edited successor. */
    editedFromVersionId?: UUID;
    /** Version-scoped structured fields prepared for Avito export. */
    displayedCharacteristics?: string[];
    /** Source references for owner context used in this generation; raw document text is not copied into content history. */
    ownerContextSources?: Array<{ artifactId: string; sourceId: string; sourceTitle: string; sha256: string; capturedAt: string; excerptCharacters: number; truncated: boolean }>;
    /** Owner-attached lead-magnet evidence bound to the exact passport version. */
    leadMagnetAttestations?: unknown[];
    audience?: string;
    buyerBrief?: {
      audienceContext?: string;
      situation?: string;
      trigger?: string;
      primaryGoal?: string;
      financialContext?: string;
      decisionProgress?: string;
      hardRequirements?: readonly string[];
      preferences?: readonly string[];
      decisionCriteria?: readonly string[];
      concerns?: readonly string[];
      alternativesConsidered?: readonly string[];
      reportedStatements?: readonly string[];
      observedActions?: readonly string[];
      inferences?: readonly string[];
      hypotheses?: readonly string[];
      evidenceSource?: "BUYER_INTERVIEW" | "CRM_RECORD" | "AVITO_CHAT" | "CALL" | "VIEWING_FEEDBACK" | "MANAGER_NOTE" | "SEGMENT_RESEARCH" | "MULTIPLE" | "UNSPECIFIED";
      evidenceCapturedAt?: string;
    };
    newBuildAcceptance?: {
      status: "READY" | "NOT_READY" | "NEEDS_DATA";
      score: number;
      maximumScore: number;
      threshold: number;
      hardBlockers: string[];
      managerQuestions: string[];
      criteria?: Array<{ key: string; score: number; maximumScore: number }>;
      checks?: Array<{
        id: string;
        criterion: "HOOK" | "BUYER_PAIN" | "JTBD" | "LEAD_MAGNET" | "COMPLIANCE";
        passed: boolean;
        evidence: string[];
        failure?: string;
      }>;
    };
    automatedReview?: {
      verdict: "PASS" | "REVIEW" | "BLOCK";
      issues: Array<{
        code: string;
        severity: "INFO" | "REVIEW" | "BLOCK";
        message: string;
        reason: string;
        suggestedAction: string;
        route: "FACT" | "BUYER_STRATEGY" | "STRUCTURE" | "EXPRESSION" | "COMPLIANCE";
        excerpt?: string;
      }>;
      reviewedAt: ISODateTime;
    };
    strategyMap?: {
      buyerNeed: string | null;
      primaryArgument: string;
      supportingFactKeys: string[];
      objectionAddressed: string | null;
      narrativeLogic: string;
      /** Provisional buyer-task hypothesis with traceable source/fact references; never a reported buyer need. */
      buyerHypothesis?: {
        statement: string;
        evidenceReferences: string[];
        confidence: "LOW" | "MEDIUM";
      } | null;
    };
  };
  operatorReviewHistory?: Array<{
    decision: "APPROVED" | "REJECTED" | "NEEDS_CHANGES";
    rationale: string;
    reviewerLabel: string;
    recordedAt: ISODateTime;
  }>;
  operatorReview?: {
    decision: "APPROVED" | "REJECTED" | "NEEDS_CHANGES";
    rationale: string;
    reviewerLabel: string;
    recordedAt: ISODateTime;
  };
  complianceStatus: "PENDING" | "PASSED" | "REVIEW" | "BLOCKED";
  createdAt: ISODateTime;
}

export interface PlatformMetricWindow {
  id: UUID;
  listingId: UUID;
  externalItemId?: string;
  from: ISODateTime;
  to: ISODateTime;
  impressions?: number;
  views?: number;
  contacts?: number;
  qualifiedLeads?: number;
  spendKopecks?: MoneyKopecks;
  source: "avito" | "crm" | "derived";
  capturedAt: ISODateTime;
}

export type LeadStage =
  | "CONTACT"
  | "QUALIFIED"
  | "VIEWING"
  | "RESERVATION"
  | "DEAL"
  | "LOST";

export interface LeadEvent {
  id: UUID;
  propertyId?: UUID;
  listingId?: UUID;
  personKey: string;
  stage: LeadStage;
  occurredAt: ISODateTime;
  source: "crm" | "operator" | "avito";
  sourceRecordId?: string;
  /** Stable sourceRecordId of the originating CRM CONTACT event for later pipeline stages. */
  originatingContactSourceRecordId?: string;
  firstResponseSeconds?: number;
}

export interface DealFinancialOutcome {
  id: UUID;
  dealId: string;
  propertyId?: UUID;
  listingId?: UUID;
  personKey: string;
  /** Stable CRM sourceRecordId of the originating lead event; required for causal deal attribution. */
  leadSourceRecordId?: string;
  revenueKopecks?: MoneyKopecks;
  marginKopecks: MoneyKopecks;
  occurredAt: ISODateTime;
  source: "crm" | "operator";
  sourceRecordId: string;
}

export interface DecisionEvidence {
  kind: string;
  reference: string;
  observedAt?: ISODateTime;
  value?: unknown;
}

export interface Decision {
  id: UUID;
  propertyId?: UUID;
  listingId?: UUID;
  problem: string;
  evidence: DecisionEvidence[];
  hypothesis: string;
  recommendedAction: Record<string, unknown>;
  expectedEffect: Record<string, unknown>;
  confidence: number;
  costKopecks?: MoneyKopecks;
  risk: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  autonomyLevel: AutonomyLevel;
  measurementPlan: Record<string, unknown>;
  rollbackCondition: Record<string, unknown>;
  policyVersion: string;
  createdAt: ISODateTime;
}

export type ExecutionResult = "IN_PROGRESS" | "SUCCEEDED" | "FAILED" | "UNCERTAIN" | "CANCELLED";

export interface ActionPlan {
  id: UUID;
  decisionId: UUID;
  actionType: string;
  target: Record<string, string>;
  payload: Record<string, unknown>;
  payloadHash: string;
  preconditions: Record<string, unknown>;
  maxCommitmentKopecks?: MoneyKopecks;
  idempotencyKey?: string;
  requiresApproval: boolean;
  expiresAt: ISODateTime;
  createdAt: ISODateTime;
}

export interface ExecutionRecord {
  id: UUID;
  actionPlanId: UUID;
  result: ExecutionResult;
  startedAt: ISODateTime;
  completedAt?: ISODateTime;
  externalCorrelationId?: string;
  committedKopecks?: MoneyKopecks;
  sanitizedError?: string;
  reconciledAt?: ISODateTime;
}
