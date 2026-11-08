# Canonical Data Model

## Purpose

This model is the canonical contract between property sources, CRM, Avito integrations, analytics, AI modules and execution. External API payloads must be translated at integration boundaries rather than leaking into the domain.

Core rule: **unknown is not zero, false or empty**.

## Shared provenance

Every externally sourced fact can carry:

```ts
type Provenance = {
  source: "property_system" | "crm" | "avito" | "operator" | "derived" | "ai";
  sourceRecordId?: string;
  observedAt: string;
  verifiedAt?: string;
  confidence?: number;
};
```

AI-generated values are proposals, not verified property facts.

## Property

Canonical physical/commercial object.

Required identity:
- internal ID;
- property type;
- lifecycle status;
- source timestamps.

Supported facts include:
- Avito ID when linked;
- ЖК, address and geo;
- rooms, area, kitchen area, floor/floors;
- price and price/m²;
- availability;
- features, advantages, disclosed disadvantages;
- infrastructure and transport facts;
- layout/media;
- target audiences;
- developer/building/market class;
- commercial margin/revenue data when supplied by an authoritative company source.

A property and an Avito listing are different entities: one property may have a history of multiple legitimate listing records over time.

## Listing

Represents one platform publication lifecycle.

Important fields:
- internal listing ID;
- property ID;
- platform;
- external Avito item ID;
- lifecycle state;
- current content version;
- current media version;
- moderation status/reason;
- published/activated/expiring/archived timestamps;
- last platform sync;
- autonomy policy reference.

Internal lifecycle states:

`DRAFT | VALIDATION | READY | PUBLISHED | MODERATION | ACTIVE | PROMOTED | EXPIRING | EXPIRED | REPUBLISH_REVIEW | REJECTED | BLOCKED | NEEDS_HUMAN_REVIEW | ARCHIVED`

These are internal states, not claims that Avito exposes identical statuses.

## ContentVersion

Immutable version of public copy:
- listing/property ID;
- title;
- description;
- audience;
- selling points;
- factual claims with evidence references;
- generator/model metadata;
- compliance result;
- createdAt.

Never overwrite historical content versions.

## MediaAsset / MediaVersion

MediaAsset:
- immutable source identity;
- source URI/reference;
- checksum;
- media type;
- room classification;
- technical quality;
- duplicate group;
- disclosure/visualization flag;
- provenance.

MediaVersion:
- ordered asset IDs;
- cover asset;
- rationale/hypothesis;
- createdAt.

## PlatformMetricWindow

Metrics are windowed observations, not timeless counters.

Fields:
- listing ID / external item ID;
- from/to;
- impressions?;
- views?;
- contacts?;
- qualifiedLeads?;
- spendRub?;
- revenueRub?;
- source;
- capturedAt.

Nullable/optional values remain unknown. Derived metrics such as CTR, contact conversion, CPL or CPQL return unknown when their denominator/input is unknown or invalid.

## LeadEvent

A funnel event:
- event ID;
- property/listing link;
- pseudonymous person key;
- stage;
- occurredAt;
- source;
- optional response time;
- metadata restricted to non-secret/non-sensitive operational data.

Suggested stages:
`CONTACT | QUALIFIED | VIEWING | RESERVATION | DEAL | LOST`

The CRM/source system remains authoritative for stages it owns.

## CohortDefinition

Versioned comparison definition:
- dimensions;
- filters;
- minimum sample requirements;
- validity interval.

Examples: ЖК, district, price band, rooms, area band, primary/secondary, class, listing age and period.

## Decision

Immutable recommendation object:

```json
{
  "problem": "...",
  "evidence": [],
  "hypothesis": "...",
  "recommendedAction": {},
  "expectedEffect": {},
  "confidence": 0.0,
  "costRub": null,
  "risk": "...",
  "autonomyLevel": "L1",
  "measurementPlan": {},
  "rollbackCondition": {}
}
```

Additionally store:
- decision ID;
- listing/property scope;
- snapshot timestamp;
- policy/guardrail version;
- status;
- actor/model identity.

## ActionPlan

Executable representation is separate from Decision:
- action type;
- exact target;
- expected preconditions;
- payload hash;
- monetary commitment;
- idempotency key where supported;
- approval requirement;
- expiry;
- rollback plan.

A Decision cannot directly mutate Avito.

## Approval

- action plan ID;
- requestedAt;
- approver;
- decision;
- decidedAt;
- optional reason.

No client-supplied actor is trusted as an approver identity.

## ExecutionRecord

- action plan ID;
- startedAt/completedAt;
- result: `SUCCEEDED | FAILED | UNCERTAIN | CANCELLED`;
- external request/correlation ID when available;
- monetary amount actually committed;
- sanitized error;
- reconciliation status.

`UNCERTAIN` must not be blindly retried.

## Experiment

- hypothesis;
- treatment;
- control/comparison strategy;
- primary metric;
- guardrail metrics;
- start/end;
- confounders;
- sample requirements;
- status.

Changing multiple major factors without accounting for them invalidates simple causal attribution.

## Outcome

Links a Decision/Execution to a defined measurement window:
- baseline;
- post window;
- comparable/control context;
- observed effect;
- uncertainty;
- verdict;
- caveats.

Verdicts should distinguish evidence strength; an observed before/after change is not automatically causal.

## ComplianceRule

- rule ID/version;
- statement;
- source URL/reference;
- source class;
- verifiedAt;
- appliesTo;
- severity;
- examples;
- blocking behavior.

Stale/unverified rules must be identifiable.

## Incident

Used for moderation, integration, spend and safety incidents:
- type;
- severity;
- listing/action;
- detectedAt;
- source evidence;
- classification;
- remediation;
- human escalation;
- resolvedAt.

## Source of truth matrix

| Data | Primary source |
|---|---|
| Property availability | company property/inventory system |
| Property factual attributes | verified property source / operator |
| CRM funnel stages (contact/qualified/viewing/reservation) | CRM |
| Closed deal count, revenue and contribution margin | CRM/accounting deal financial outcomes |
| Avito item ID/status | Avito |
| Avito platform metrics | Avito |
| Content/media version | this system |
| AI recommendation | this system, explicitly AI-derived |
| Approval | authenticated approval subsystem |
| Execution result | execution subsystem + Avito reconciliation |
| Compliance rule | versioned rule registry with source |

Actual company integrations may change the owner, but ownership must be explicit before production.

## Identity rules

Use internal stable UUIDs for domain entities. External IDs are attributes with uniqueness constraints where appropriate. Never use a mutable title/address as identity.

## Time rules

Store timestamps as timezone-aware instants. Reporting timezone is a presentation/business-window concern and must not alter stored event time.

## Money rules

Store RUB as integer kopecks for transactional/limit calculations. Display conversion happens at presentation boundaries.

## PII

Minimize collection. Do not store raw phone/email identifiers unless required and covered by the company's lawful process. Prefer keyed pseudonymization for cross-event matching. Secrets never enter domain metadata.

## Data quality

Each ingestion path must distinguish:
- absent field;
- explicit zero;
- explicit false;
- empty collection;
- invalid field;
- stale field.

Invalid/stale facts must not silently become valid defaults.


## Financial completeness

The daily analytics dataset may expose `crmFinancialsCompleteThrough` only when the CRM/accounting connector has confirmed that its financial outcome export is complete through that timestamp. This is a completeness watermark, not the latest record timestamp.

The general economic snapshot requires the lead completeness watermark `crmLeadsCompleteThrough` to reach the end of the Avito exposure interval, and the financial completeness watermark `crmFinancialsCompleteThrough` to reach the end of the lead-to-deal maturation horizon, before it can infer zero cohort margin. Its initial horizon is 90 days after the Avito exposure window and is an explicit assumption pending calibration against the agency's observed lead-to-deal delay distribution. Financial deals must be joined by exact `leadSourceRecordId` to CRM contact leads from the exposure cohort; close date or listing ID alone is not causal attribution. A matured cohort with no matched deal may show zero margin only when its CRM/accounting export is complete through the cohort maturity boundary.
