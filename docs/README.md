# Documentation

Project documentation lives here.

## Product architecture
- `PRODUCT_DOMAINS.md` — mandatory three-direction architecture: Publication, Analytics & Optimization, and Competitive Intelligence Lab. Read this before designing or implementing Content Studio work.
- `ARCHITECTURE.md` — system-level architecture, domain boundaries and integration constraints.
- `MASTER_PROMPT.md` — persistent instructions for AI coding agents.
- `ROADMAP.md` — implementation priorities and evidence gates.
- `adr/2026-12-17-vertical-slice-first-delivery.md` — owner-approved vertical-slice-first delivery decision.
- `VERTICAL_SLICE_100_OBJECT_ACCEPTANCE.md` — next 100-object synthetic Publication Studio end-to-end acceptance contract; confirms the existing single-property path and defines the next measurable employee outcome.
- `100_OBJECT_ORCHESTRATION_REUSE_AUDIT_2026-12-17.md` — targeted reuse/build decision for the 100-object workflow, including identity constraints and the required reusable draft-generation service.
- `OPEN_SOURCE_FIRST_DEVELOPMENT_POLICY.md` — mandatory open-source-first discovery, reuse/build decision gate, repository watchlist and audit requirements before substantial implementation.

## Audits and implementation contracts
- `OPEN_SOURCE_REUSE_AUDIT_2026-12-17.md` — general open-source reuse decisions and the controlled Dedoc vs Mammoth/PDF.js passport-parser benchmark plan.
- `BULK_PUBLICATION_REUSE_AUDIT_2026-12-17.md` — source-level comparison of residential Avito feed projects, batch pipelines, PostgreSQL workers, XML serializers/validators and Avito API/MCP adapters.
- `BULK_MAPPING_REUSE_AUDIT_2026-12-17.md` — source-level comparison of mapping/ETL candidates for B2, license evidence and build-versus-reuse decisions.
- `PASSPORT_IMPORT.md` — DOCX/PDF passport extraction, employee fact review, provenance, limits and parser evaluation gate.
- `BULK_PUBLICATION_STUDIO.md` — offline-first bulk import, batch processing, official-schema gate and XML export plan.

## Other references
- `architecture/` — detailed architecture and data-flow decisions
- `api/` — external/internal API notes
- `audits/` — independent audit reports and remediation notes
- `adr/` — Architecture Decision Records
- `runbooks/` — operational procedures
- `PROPERTY_INVENTORY_SOURCE_CONTRACT.md` — requirements for an authoritative agency property inventory source

Do not store secrets or credentials in documentation.
