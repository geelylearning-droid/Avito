# Bulk preparation acceptance fixture v1

Synthetic, deterministic 100-row fixture for the Content Studio bulk-preparation acceptance contract.

- 60 baseline-valid rows and 40 fault/edge rows.
- `source_namespace` is intentionally absent from CSV; the authoritative value is in `mapping-snapshot.json`.
- `expected_*`, `fault_injection_key`, and `test_case_id` columns are test-oracle metadata only. They must never be passed to the production model prompt or treated as property facts.
- The CSV mapping template maps only the reviewed identity and factual input fields.
- Multi-step concurrency/recovery scenarios live in `orchestration-scenarios.json`; they do not add input rows.
- All names, UUIDs, addresses and review assertions are synthetic. Do not treat this fixture as production inventory.

Verify SHA-256 values in `fixture-manifest.json` before using the bundle.
