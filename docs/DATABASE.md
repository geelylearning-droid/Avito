# Database / Observe Persistence

The first migration persists the L0 Observe layer. PostgreSQL is the intended production database.

## Safety semantics

### Unknown is NULL

A missing metric is stored as SQL NULL. Zero is reserved for an explicit observed zero. This applies to impressions, views, contacts, qualified leads, spend and revenue.

### Inventory is append-observed

Each inventory read creates a `sync_runs` record and item observations. A listing is not archived merely because an item was absent from a failed or incomplete run.

`snapshot_complete=true` is allowed only after the inventory source reports the final page successfully.

### Missing evidence is separate from listing state

`listing_missing_evidence` records consecutive misses from complete inventory snapshots. Missing evidence does not itself mean archived. The application policy currently requires two complete misses before absence can be treated as confirmed.

A successful complete observation of the item clears its missing evidence.

### Metric windows are immutable observations

Metrics are stored with explicit `window_from`, `window_to` and `captured_at`. Do not merge overlapping windows by summing them unless the analytics operation proves the windows are disjoint.

### Raw source evidence

`source_records` is for immutable external evidence/provenance. Secrets and unnecessary PII must never be stored in payloads.

## Property Passport storage (migration 0055)

`property_passport_versions` stores immutable JSON snapshots by passport/version. `property_source_artifacts` stores the exact fetched public HTML bytes with URL, source ID, media type, SHA-256, byte size and capture time. Both tables reject UPDATE/DELETE. The application adapter writes a version and its new raw artifacts in one transaction, verifies the content hash/size, and checks that HTML artifacts referenced from prior snapshots already exist in durable storage. Candidate facts remain review-required; an APPROVED snapshot is rejected while validation reports review issues. Migration `0055_property_passport_storage.sql` is implemented and CI-tested, but has not yet been applied or verified against a live database.

## Migration discipline

Migrations are forward-only and ordered numerically. Production migration execution must use a database-level lock so two application instances cannot migrate concurrently. Application startup should not silently modify production schema.

## Not implemented yet

This migration does not yet contain decisions, approvals, executions, experiments, compliance rules or CRM funnel events. Those belong to subsequent migrations as their application contracts are implemented.


## Property Passport normalized fact registry (migration 0057)

Migration `0057_property_passport_fact_registry.sql` adds a version-scoped relational read model for passport subjects, sources, artifact metadata, evidence, fact observations, explicit applicability and media. It also exposes `property_passport_latest_facts` for the latest saved passport snapshot.

The immutable `property_passport_versions.snapshot` remains the canonical source of truth. The normalized tables are a transactionally written query projection, not a second independently editable truth store. Each projection row is keyed by passport and version; prior versions remain available for audit/history. Database triggers reject UPDATE/DELETE. The save adapter writes the snapshot, normalized projection and any new raw artifact bytes in one transaction, so a failed projection rolls back the whole version.

Fact values are stored as JSONB to preserve string/number/boolean/null types. Facts retain canonical scope, subject ID, fact key, raw and normalized values, source/evidence references, status, extraction method/confidence, observation/effective dates, reviewer metadata and source-recheck metadata. Applicability target IDs are separate rows with exact target scope. Querying the latest view does not imply publication readiness; callers must still apply canonical status, conflict, authority, freshness and applicability policies.

Migration 0057 is code-level until it is applied and verified against the target PostgreSQL database. Notion remains an interim operator register, not the normalized backend evidence store.

## Operator read API for normalized passport facts

The authenticated Content Studio endpoint `GET /api/property-passport/:passportId/facts` reads only the latest passport version from migration 0057's relational projection. Optional filters: `scope=COMPLEX|BUILDING|LOT`, `subjectId`, `status`, `limit` (1–100) and `offset`. The query joins exact version-scoped subject, source and evidence rows. It is read-only; manager decisions still go through the existing review/application service and create a new immutable JSON snapshot plus projection. If migration 0057 is absent, the endpoint returns HTTP 503 with `PASSPORT_FACT_REGISTRY_NOT_READY`; it does not fall back silently to a different source. CI run `50361771476` passed TypeScript, repository sanity and all 1,020 tests (0 failures).
