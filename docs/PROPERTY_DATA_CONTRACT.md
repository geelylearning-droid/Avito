# Unified Property Data Contract

**Purpose:** one shared vocabulary and hand-off contract for the property passport, copywriting, new-build listing and gallery skills. This document governs data semantics; it does not itself verify a fact or make a listing publishable.

## 1. Product boundary

The passport is a platform-independent property data and evidence record. It may feed Avito listings, agency landing pages, presentations and other approved channels.

- Platform/category fields (for example, Avito category and Avito room-count field) belong to a channel-specific publication profile, not to the underlying property fact.
- Copywriting and gallery skills consume approved passport facts; they do not upgrade fact status.
- The current TypeScript domain model is primarily a new-build graph: COMPLEX → BUILDING → LOT. Do not claim it fully models resale/rental until those subject types and their required fields are implemented.
- Passport status metadata is retained for version provenance; it is not a prerequisite for generating, editing, saving or exporting a listing. The owner decides whether to place the listing on Avito.

## 2. Canonical fact-status vocabulary

The TypeScript enum in `src/domain/property-passport.ts` is canonical. Do not invent alternative passport statuses in skills.

| Passport status | Meaning | Copy/claim handling |
|---|---|---|
| `CANDIDATE` | Extracted or imported observation not yet reviewed | `UNVERIFIED`; not usable as a factual public claim |
| `OPERATOR_CONFIRMED` | A named operator reviewed/attested this observation; this is not independent documentary verification | `OPERATOR_ATTESTED`; usable only where field policy permits, and attribution must not be upgraded to “officially documented” |
| `VERIFIED` | An authorized reviewer accepted the observation against appropriate evidence and field-specific source/freshness policy | `VERIFIED`; usable within its exact scope and effective period |
| `CONFLICTED` | The observation participates in an unresolved contradiction | `CONFLICT`; do not use either disputed value |
| `STALE` | Previously usable observation is outside its freshness policy or has been superseded for current use | `STALE`; do not present as current |
| `REJECTED` | Reviewer rejected the observation | `REJECTED`; never use as a claim |
| `UNKNOWN` | No reliable value is known | `MISSING`; do not infer |

**Critical distinction:** `VERIFIED` means evidence was checked against the applicable authority policy. `OPERATOR_CONFIRMED` means a human operator attested to the value. They are not synonyms. If a manager confirms a developer's statement, preserve both facts: source authority remains `OFFICIAL_DEVELOPER`, and the review event records the manager and time. The claim may be described as “заявлено застройщиком, подтверждено менеджером”, but never as “подтверждено официальным документом” unless such a document is the evidence.

A status does not by itself establish source authority, legal truth, currentness, or permission to publish.

## 3. Source authority and evidence quality

Keep these independent dimensions separate:

- `source.authority`: who is responsible for the source (official project document, official developer, authorized inventory, operator confirmation, map provider, secondary source, hypothesis).
- `source.evidenceClass`: provisional evidence-quality tier A–E.
- `fact.confidence`: extraction/mapping confidence only (0–1): how reliably the parser or operator mapped the source fragment to the candidate field. It is not source authority, probability that the fact is true, or review status.
- `fact.status`: review state as defined above.

Use this provisional evidence-class rubric (not yet enforced by the schema/policy):
- **A — first-party primary source:** official state registry, legally published project declaration, signed/issued primary record, or official developer publication that is directly responsible for the exact field and subject. Current synthetic collector fixtures label the official developer source as A.
- **B — authoritative contextual/supporting source:** official municipal/institutional dataset or map provider for the limited field it can establish (for example, route or location), or an official supporting document that is not the primary record for that field.
- **C — authorized operational source:** developer/agency inventory, approved feed, or named operator's recorded confirmation within their authority.
- **D — secondary professional source:** aggregator, broker portal or industry publication with identifiable publisher and date; use for discovery/cross-check only unless field policy explicitly permits it.
- **E — unverified/publicly reposted source:** social post, review, unattributed statement, copied listing or search snippet without a checked underlying source.

These tiers are not a universal ranking across all fields. Field-specific policy decides whether an authority can support a particular fact. A search result or high extraction confidence never upgrades a fact to VERIFIED.

## 4. Search and anti-fabrication verification workflow

The passport workflow includes public-source discovery as a separate phase, not as an implicit property of document parsing.

1. Identify the exact complex, developer legal entity, address, building/phase and (where applicable) lot. Resolve identity before comparing facts.
2. Search primary public sources first: official developer materials and applicable official registries, including ЕИСЖС / наш.дом.рф for project declarations and construction disclosures when relevant and accessible.
3. Register every consulted source with URL, publisher/owner, authority, evidence class, publication/document date, retrieval date and access status.
4. Extract claims with exact page/document/table/record locator. Search snippets are discovery hints only; open and inspect the underlying source before treating it as evidence.
5. Cross-check important claims across independent sources appropriate to the field. Preserve disagreement as separate observations and create a conflict; do not choose “the latest” automatically.
6. Run anomaly checks: price materially below comparable same-project inventory; inconsistent price/date/availability; area/floor/room count mismatch; project/building/lot identity mismatch; impossible or contradictory dates; amenities described as built when only planned; aggregator data older than primary source; reused images or visualization presented as real photography.
7. For each anomaly, state evidence, discrepancy and next verification action. An anomaly is a REVIEW signal, not proof of fraud. Use “подозрение/нестыковка/требует проверки”, never label a person or company fraudulent without authoritative evidence.
8. Do not bypass login, CAPTCHA, paywalls, robots restrictions, rate limits or anti-bot controls. Do not collect from restricted sources. If an official source is unavailable, state that the check was not completed.

Search coverage is field-specific. ЕИСЖС/наш.дом.рф may corroborate project declaration, developer and construction disclosures; it does not automatically verify current unit price, current availability, finishes in a specific apartment, route times or media rights.

## 5. Scope and applicability

Canonical scopes remain exactly one of:
- `COMPLEX`: the residential complex/project.
- `BUILDING`: a specific building/section/phase.
- `LOT`: a specific unit.

A fact's scope identifies where the evidence directly applies. It does not describe every subject to which a claim might eventually be relevant.

**Explicit applicability is implemented in passport schema 1.1.** A separate `PassportFactApplicability` relation links one source fact to a finite, explicit set of lower-scope subjects. It stores target scope/IDs, supporting evidence, rationale, reviewer and review time, plus optional effective/expiry dates. Allowed directions are COMPLEX → BUILDING, COMPLEX → LOT and BUILDING → LOT. The validator checks the real Complex → Building → Lot hierarchy and rejects missing, duplicate or out-of-hierarchy targets.

Applicability does not change the original fact scope and never upgrades its status. A CANDIDATE fact remains CANDIDATE; a conflicted, stale, rejected or policy-blocked fact remains unusable. The NewBuild adapter preserves the original scope and adds an `appliesTo` record for the exact selected lot. It never uses wildcard “all current and future children”; the operator must explicitly select every target subject. If a direct LOT fact and an applicable higher-scope fact have the same key but different values, the adapter emits a BLOCK issue instead of choosing one.

## 6. Freshness policy

The current implementation is `src/domain/passport-fact-policy.ts`. Current code-configured thresholds are:

| Fact group | Current max age |
|---|---:|
| Price, availability, mortgage, installment, payment terms, promotion | 1 day |
| Routes, distances, walking time, POI | 30 days |
| Handover / commissioning / construction deadline / delivery date | 365 days |
| Area, rooms, floor, finish, ceiling height | 365 days |
| Yard, courtyard, facade, elevator, parking, infrastructure, engineering | 365 days |
| Other fields (default policy) | 365 days |

These are current implementation values, not operator-configurable UI settings. Passport schema 1.1 adds `checkedAt`, `checkedBy` and `checkEvidenceId` as a separate, all-or-none source recheck attestation. The check evidence must belong to the same source as the fact and the check date cannot precede the observation. For volatile offer facts (price, availability, mortgage, installment, payment terms and promotions), VERIFIED / OPERATOR_CONFIRMED values require this explicit recheck; freshness is calculated from `checkedAt`, not `observedAt`. Missing or future-dated rechecks block trusted hand-off. Stable facts continue to use `observedAt` for their configured freshness policy.

For campaigns, an operator may demand a stricter threshold than the code default. Missing/invalid dates on volatile fields require manual recheck before publication. A stale historical value may remain in the audit trail but cannot be used as a current offer.

## 7. Critical fields and readiness

Do not maintain competing mandatory-field lists in skills. The passport's universal readiness contract is identity + traceability + field policy; publication-specific required fields depend on publication type and channel.

### Passport structural validity
A structurally valid draft must have:
- unambiguous complex identity (name and city);
- valid linked building and lot identities for every included subject;
- unique IDs and valid source/artifact/evidence links;
- exact evidence locator for every fact;
- explicit scope and subject ID;
- valid dates and confidence range;
- reviewer and reviewedAt for VERIFIED / OPERATOR_CONFIRMED;
- no unresolved structural validation BLOCK issues.

Structural validity is not READY_FOR_COPY.

### READY_FOR_COPY — per publication target

The current TypeScript validator returns only `VALID`, `NEEDS_REVIEW` or `BLOCKED` for passport structural/policy validation. `READY_FOR_COPY`, `NEEDS_DATA`, `BLOCKED_BY_CONFLICTS` and `INVALID_PASSPORT` below are workflow-level derived outcomes for a selected publication target; they are not current persisted enum values or API statuses. Do not claim that the current API already returns them or write them into `PassportFactStatus`.


The labels in this section are descriptive completeness diagnostics, not permission states or workflow gates. They must never block generation, editing, saving or export. Return `READY_FOR_COPY` only when all of the following hold for the selected target:
1. Target subject and publication scope are unambiguous.
2. Every critical field required by the selected publication profile is present.
3. Every factual claim planned for copy is supported by VERIFIED or policy-permitted OPERATOR_CONFIRMED observations with source/evidence/provenance.
4. No used claim is CANDIDATE, CONFLICTED, STALE, REJECTED or UNKNOWN.
5. No unresolved conflict affects a critical field or a claim intended for copy.
6. Volatile values satisfy the current freshness policy and have a usable source/date.
7. Channel-specific category and structured fields have been confirmed separately.
8. The owner-selected target and exact source version are bound to the content. No separate passport or publication approval is required for generation, editing, saving or export.

If critical fields are missing but there is no relevant conflict, return `NEEDS_DATA`. If an unresolved conflict affects a critical field or any proposed public claim, return `BLOCKED_BY_CONFLICTS`. If both missing fields and conflicts exist, return `BLOCKED_BY_CONFLICTS` as the top-level status and report missing data separately. If the passport is structurally invalid, return `INVALID_PASSPORT` before readiness evaluation.

### Critical fields by target (initial publication profile)

**New-build LOT listing (content-completeness profile, not a permission gate):** exact lot ID/building and publication scope; developer; city and district/micro-location; ЖК name; confirmed Avito room count and room-format confirmation; total area; apartment floor and total floors; current availability where claimed; current total price and its validity where claimed; relevant building delivery date/quarter; transaction structure/payment mechanism; finish composition; and evidence-backed walking-time details where those destinations are claimed. These fields feed intake diagnostics and editorial suggestions. Missing fields are surfaced as questions or omitted claims; they do not prevent drafting, editing, saving or exporting the listing when the selected lot exists. A presentation, catalogue, mortgage calculation or viewing offer is optional. If the copy promises a specific deliverable, that exact offer must be operationally confirmed; its absence never blocks the listing workflow. If a payment amount is claimed, require the complete calculation inputs defined in the new-build acceptance spec.

**Availability is a claim-specific freshness rule, not a listing-workflow gate:** a current availability statement must use a trusted LOT-scoped fact with an explicit recheck no older than 24 hours. RESERVED, SOLD, missing, stale or future-dated values must not be presented as a current available offer. The listing can still be drafted, edited, saved and exported; the unsupported availability statement is simply omitted or qualified. Availability cannot be inherited from COMPLEX or BUILDING. Channel-specific Avito category remains a separate publication-profile field, not a property fact.

Missing critical data lowers the diagnostic completeness result and may produce manager questions, but it does not block generation, editing, saving or export. The owner decides whether the resulting draft is suitable to place on Avito.

**COMPLEX_CARD / landing page about the project:** proposed profile, not yet covered by the current automated new-build LOT acceptance checker. Require exact complex identity and city; developer identity if named; status and scope of every project attribute; construction/phase status for any claimed building; verified location evidence for any route claim. Do not import unit-level price, floor or area as project-wide facts. A “price from” requires a current, traceable available lot and checked date. Until a dedicated profile/checker exists, report readiness as `MANUAL_REVIEW_REQUIRED`, not automated READY_FOR_COPY.

**MULTI_LOT_SERIES:** proposed profile, not yet covered by the current automated new-build LOT acceptance checker. Require explicit selected lot ID set; each lot independently satisfies its critical LOT fields; per-lot price/availability and building term independently refreshed; a difference matrix prevents cross-lot claims. One lot's values never fill another lot's missing fields. Until a dedicated batch checker exists, report `MANUAL_REVIEW_REQUIRED` for the series as a whole.

Other property types (resale, rental, house/land/commercial) need their own publication profiles before this passport domain can claim complete readiness for them.

## 8. Conflict handling and responsibility

Conflicts are append-only; do not overwrite or delete the losing observation. The designated passport reviewer/manager for the project resolves the conflict by accepting one observation, recording a new corrected observation, or leaving the issue unresolved. The reviewer must record identity, decision time, rationale and supporting evidence. No automatic SLA is currently configured: show `UNASSIGNED` / `NO_DUE_DATE` until an owner and due date are explicitly assigned. Do not invent a resolution deadline.

When both conflicts and missing fields exist, top-level readiness is `BLOCKED_BY_CONFLICTS`; include a separate missing-fields list. Once conflicts are resolved, recompute readiness and return NEEDS_DATA if gaps remain.

## 9. Media hand-off and rights

The passport media registry is the source of media metadata. Pass media to the gallery skill with media ID, kind, scope/subject, source, artifact, capture date, rights status, display label and any known real/showroom/visualization/plan classification.

- `rightsStatus=CONFIRMED`: may be considered for use subject to scope, attribution and asset-type checks.
- `PENDING` or `UNKNOWN`: do not use in public listing/landing page; request rights confirmation.
- `DENIED`: never use.
- A visualization must be labelled as visualization; showroom imagery must not be presented as the exact lot.
- Images are not evidence of price, legal terms, area or other numeric property facts.

## 10. Document formats and extraction status

Current implemented extraction: HTML and DOCX (DOCX first slice with Mammoth 1.13.1 and source locators). RTF is planned next. PDF and XLSX are not yet implemented in the collector; do not claim OCR or spreadsheet ingestion is available.

Planned order: (1) finish durable DOCX artifact persistence/review, (2) RTF, (3) PDF text extraction plus OCR fallback for scanned pages with page-level provenance, (4) XLSX sheet/row/cell extraction preserving formulas vs displayed values and workbook metadata. Each format must preserve original bytes/hash and exact locators; extracted values remain CANDIDATE. OCR outputs require visual human review and never become VERIFIED automatically.

## 11. Privacy and data minimization

Treat uploads as confidential business data. Extract only property-relevant fields. Detect and redact or exclude personal data not needed for the property record (client names, phone numbers, personal email, passport/ID numbers, signatures, bank details and private correspondence). Do not copy client/manager personal contacts into public copy or share them with external search sources. Preserve originals only under the project's access/retention policy; log who uploaded/accessed/reviewed them. If a document mixes property facts with client personal data, keep the source protected and create a redacted working extraction. Never infer consent to publish personal data from its presence in a file.

## 12. Handoff contracts

### To copywriting
Send selected publication target, passport version ID/status, approved claims, fact keys, original scope/subject IDs, explicit applicability relation IDs and target IDs, source/evidence locators, source wording/authority, review status, observedAt/checkedAt/effective freshness state, Buyer Brief, unknowns, conflicts and operator questions. Do not send unsupported candidate values as copy-ready claims.

### To new-build listing skill
In addition to the above, send target type LOT / COMPLEX_CARD / MULTI_LOT_SERIES, exact lot IDs, channel category confirmation, building handover evidence, transaction/finish details and per-lot difference matrix.

### To gallery skill
Send selected media records and rights state. The gallery skill must exclude PENDING/UNKNOWN/DENIED rights, preserve labels and scope, and check that every image belongs to the selected complex/building/lot or has explicit applicability evidence.

## 13. Drift and fallback

The code/schema is authoritative for actual field names and accepted enum values. The shared semantic rules in this document govern interpretation. Relevant implementation sources:
- `src/domain/property-passport.ts`
- `src/domain/passport-fact-policy.ts`
- `schemas/property-passport.schema.json`
- `docs/PROPERTY_PASSPORT_AND_COLLECTOR.md`

If any file is unavailable, do not invent its fields, enums, mappings or validation behavior. Continue only with the fields explicitly visible in the supplied passport; mark unmapped data `NEEDS_MAPPING` and unavailable validations `NOT_RUN`. If code/schema conflicts with this document, report the discrepancy and treat the runtime/schema as the actual implementation until a reviewed code change aligns them.

## 14. Example fact register row

| factKey | scope / subject | raw → normalized | status | authority / class | source + evidence locator | observedAt | confidence |
|---|---|---|---|---|---|---|---|
| `lot.total_area` | LOT / lot-42 | `54,2 м² → 54.2 m²` | CANDIDATE | OFFICIAL_DEVELOPER / B | developer price list, `table[1]/row[4]/cell[3]` | 2026-12-18 | 0.98 (extraction only) |


## 13. Canonical snapshot and normalized query projection

The immutable `PropertyPassportVersion.snapshot` is the canonical versioned record. PostgreSQL migration `0057_property_passport_fact_registry.sql` materializes its subjects, sources, artifact metadata, evidence, fact observations, applicability relations/targets and media into version-scoped relational tables for querying and reporting.

This is a read projection, not a second editable source of truth:
- every projection row is keyed by `passport_id` and `passport_version`;
- the snapshot and all projection rows are written in one transaction;
- prior versions remain immutable and queryable;
- projection rows reject UPDATE/DELETE;
- failed projection persistence rolls back the snapshot and raw artifacts;
- `property_passport_latest_facts` selects facts from the latest saved version, but does not confer VERIFIED status or publication readiness.

Use `fact_key + subject_scope + subject_id + passport_version` to query an observation. Keep raw and normalized values separate. JSONB preserves primitive value types. Applicability is an explicit relation with a finite target-subject table; never replace it with an implicit all-buildings/all-lots flag. Notion is only the interim human-operated register and does not replace this backend contract.
