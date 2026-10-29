# Avito API verification notes

## 2026-10-29

The repository contains a compact extraction of the bundled official OpenAPI snapshot in `skills/avito-api/references/VERIFIED_CONTRACTS.md`. The snapshot is authoritative for exact field spelling and request limits until a newer official source is verified.

Snapshot metadata says the source was fetched 2026-10-03; a refresh attempt on 2026-10-18 returned 429, so the freshness boundary is recorded explicitly.

Verified defensive facts currently used by the implementation:

- Stats v2 item analytics requires `dateFrom`, `dateTo`, `metrics`, `grouping`, `limit`, and `offset`.
- The bundled Stats v2 item filter exposes `categoryIDs` and `employeeIDs`, not `itemIDs`; the adapter therefore requests item grouping and filters validated rows locally.
- Stats v2 response uses `result.groupings[].metrics[]` entries shaped as `{slug,value}`; unknown shapes fail closed.
- CPX `getPromotionsByItemIds` uses `itemIDs` with 1..200 integer IDs; earlier `itemIds` / 1..100 notes are superseded.
- Contacts are not qualified leads.
- Mutation POSTs must not be blindly retried after uncertain completion.

Exact mutation operations remain fail-closed until execution safety gates are satisfied. The project prefers an unavailable capability over an invented API.
