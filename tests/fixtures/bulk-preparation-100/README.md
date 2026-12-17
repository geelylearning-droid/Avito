# Bulk preparation 100-row deterministic acceptance fixture

**Synthetic test data only.** No real agency, buyer, property, employee, or passport records are included.

- Exactly 100 input rows: 60 baseline-valid + 40 edge/fault rows.
- Import source-ID column: `source_record_id`.
- `source_namespace` is absent from CSV; authoritative namespace comes from immutable template/snapshot.
- `test_case_id` and `fault_injection_key` are unmapped test metadata and must never enter the generation prompt.
- Expected outcomes and orchestration steps are separate from production input.
- Only `Квартира` maps to `apartment`; unsupported property types block before identity binding.
- Successful results are review drafts only. No Avito publication occurs.

Files: fixture.csv, mapping-template.json, mapping-snapshot.json, expected-outcomes.json, orchestration-scenarios.json, fixture-manifest.json.

The current export-first resolver consumes explicit verified UUIDs and does not perform ambiguous multi-match source lookup. Missing canonical IDs and duplicate source IDs are tested here; true zero/multiple source-to-canonical lookup is reserved for a future read-only Notion REST resolver.

Run twice against isolated PostgreSQL databases. Assert row dispositions separately from attempt history, zero stale/unauthorized writes, exact idempotent replay without extra writes, and no live publication. Synthetic CI is not employee acceptance.
