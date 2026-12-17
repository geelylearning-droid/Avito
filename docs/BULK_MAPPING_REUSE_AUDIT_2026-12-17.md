# B2d mapping application — open-source reuse audit (2026-12-17)

## Capability under review

Apply a saved, immutable, owner-scoped column mapping to up to 9,000 persisted import rows. Requirements:

- deterministic, allowlisted transformations only; no arbitrary user expressions;
- bounded chunks, persistent cursor, transactional recovery and idempotent retry;
- source values retained unchanged;
- canonical mapped values stored separately;
- field-level provenance includes original file, row, source column, raw value, transformation, template version, snapshot hash and processing timestamp;
- malformed values and duplicate canonical source IDs become row-level blockers;
- imported values remain unverified and employee review is still required;
- no Avito/CRM access or listing creation/update.

## Existing internal capability

At the audited base (964d8dab265c620d1ce2aa27fcc26a43e4a894ac), the repository already contains:

- src/application/bulk-publication/field-mapping.ts: explicit union of supported transformations, schema validation, typed value conversion, per-field source provenance, and mapBulkRows;
- src/infrastructure/db/postgres-bulk-publication-mapping-template-store.ts: owner-scoped immutable mapping versions and immutable per-batch snapshots;
- src/infrastructure/db/postgres-bulk-publication-batch-store.ts: persistent PostgreSQL batch items, bounded claims, leases, resumable intake cursor and append-only events;
- CSV/XLSX parsing and 9,000-row import acceptance.

The missing capability is durable application of the selected snapshot to stored rows, with independent resumable progress and persisted canonical values/provenance.

## Candidates inspected

### 1. snatalenko/morphos

- Repository: https://github.com/snatalenko/morphos
- Inspected revision: 8e07988293384658e381425306ed545ec05342c2 (package 2.0.2; default branch master).
- License: Apache-2.0, verified from repository license metadata and LICENSE.
- Inspected files: package.json, src/createMapper.ts, src/createScript.ts, src/mappingTypes.ts.
- Relevant capability: JSON mapping specifications, typed mapping model, optional React editor, V8 VM execution with code generation restrictions and timeout support.
- Gaps/risks: its mapper compiles mapping expression strings into JavaScript; the repository's field mapping deliberately accepts a small allowlisted transformation union instead. Adding a second mapping language/VM and React editor would not improve current correctness or durable batch processing.
- Releases/open issues at inspection: no GitHub releases and no open issues returned by the public API.
- Decision: PATTERN ONLY / DO NOT ADOPT AS RUNTIME. Keep the idea of declarative, versioned mappings; do not copy code or execute user expressions.

### 2. pujansrt/data-genie

- Repository: https://github.com/pujansrt/data-genie
- Inspected revision: 4f06d90241ab919b0d4f1bf9e0ad8802ea634dca (release 2.1.8; branch production).
- License: MIT, verified from repository license metadata and LICENSE.
- Inspected files: package.json, src/index.ts, src/core/job.ts, src/transformers/field-transformers.ts.
- Relevant capability: streaming reader/writer pipelines, progress metrics, transform stages, retrying writers, SQL and file transports.
- Gaps/risks: broad ETL framework introduces a second pipeline abstraction and a wide IO/dependency surface; it does not provide our owner-scoped immutable snapshot, PostgreSQL lease/cursor model or real-estate fact provenance. Inspected generic transformers include permissive parseFloat/parseInt and a new Function expression transformer explicitly marked dangerous.
- Releases/open issues: release 2.1.8 exists; open issue #3 still requests a custom CSV writer delimiter; release 2.1.8 includes custom delimiter support, but the issue remained open at inspection.
- Decision: PATTERN ONLY / DEFER. Reuse bounded pipeline/progress concepts, not runtime code or arbitrary transformation helpers.

### 3. k61b/elekcsv

- Repository: https://github.com/k61b/elekcsv
- Inspected revision: 6f2c630370c95be839829675183d79f361efa542 (branch main; latest inspected commit 2026-02-21).
- License: Apache-2.0, verified from repository license metadata and LICENSE.
- Inspected files: root package.json, packages/core/src/mapper/mapper.ts, packages/core/src/mapper/types.ts, packages/core/src/mapper/index.ts.
- Relevant capability: header matching with exact, alias and fuzzy confidence; explicit mapping review counts; mapping application and validation.
- Gaps/risks: Bun workspaces with multiple framework adapters; fuzzy matching is useful for suggestions but must never auto-approve a real-estate fact or silently bind ambiguous source columns. Does not provide durable row-level provenance, immutable snapshots or batch recovery.
- Releases/open issues: package releases exist; no open issues returned by the public API at inspection.
- Decision: PATTERN ONLY / DEFER. Consider confidence-scored suggestions in a later UX task, always requiring employee confirmation. No runtime dependency now.

### 4. microsoft/datashaper

- Repository: https://github.com/microsoft/datashaper
- Inspected revision: d101fcd167e87d406228a3b8929bbd55736b92b2.
- License: MIT, verified from repository license metadata and LICENSE.
- Inspected files: javascript/workflow/package.json, javascript/workflow/src/index.ts, repository README and package structure.
- Relevant capability: declarative processing schemas and workflow primitives.
- Gaps/risks: broad monorepo with Yarn workspaces, React/UI-oriented packages and a dependency graph substantially beyond this single server-side mapping stage. No reason to import a workflow engine when the project already has a PostgreSQL-backed durable job model.
- Releases/open issues: no GitHub releases and no open issues returned by the public API at inspection.
- Decision: PATTERN ONLY / REJECT AS RUNTIME DEPENDENCY.

### 5. Existing manticorp/csv-mapper review

See the earlier audit in docs/OPEN_SOURCE_REUSE_AUDIT_2026-12-17.md. Its column-mapping UX is useful as a reference, but browser-side whole-file parsing and unsafe HTML rendering patterns make it unsuitable as the authoritative processing runtime. The current server remains authoritative.

## Build-versus-buy decision

BUILD the narrow mapping application worker on existing code. No new runtime dependency is justified.

The implementation reuses mapBulkRows, the immutable batch snapshot, original persisted source rows and the existing PostgreSQL store conventions. It adds separate mapping-stage state and cursor; it does not create a second queue or alter intake completion state.

## Safety boundary

- Original value_payload is retained unchanged.
- Canonical values are written to mapped_payload.
- field_provenance records per-field source and transformation lineage.
- Mapping failures and duplicate canonical IDs block affected rows.
- Successfully mapped rows remain NEEDS_REVIEW; mapping is not truth verification.
- Passport linking, inventory reconciliation, fact approval, XML and live Autoload remain separate gates.
