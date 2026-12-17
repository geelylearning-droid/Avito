# Bulk preparation 100-row fixture

Synthetic acceptance data only. No real agency, buyer, property, employee or passport records are included.

- 100 rows: 60 baseline + 40 edge/fault.
- `source_namespace` is absent from CSV; it is supplied by the immutable mapping snapshot.
- CSV includes only source data plus unmapped test identifiers (`test_case_id`, `payload_variant`, `fault_injection_key`). All expected outcomes, reason codes, expected version counts and audit outcomes live in `expected-outcomes.json`.
- Test-only oracle data must never be passed to the production importer or generation model.
- Current export-first resolver accepts exact verified UUIDs; it does not perform ambiguous source-to-canonical matching. Two canonical cases cover missing property records; two cover invalid property UUIDs. True multi-match lookup belongs to a future Notion REST resolver.
- Successful outcomes are review drafts only. No Avito publication is attempted.
