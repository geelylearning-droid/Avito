# Avito API verification notes

## 2026-10-29

The current project repository does not yet contain the bundled official OpenAPI snapshot/reference sections needed to reproduce exact contracts for item inventory, Stats v2, spendings, CPX promotion, Autoload and publication/editing.

Evidence available from the user's prior audit material says that 12 API paths in the older audited project were checked against its bundled official OpenAPI snapshot. That audit also records these contract facts:

- Stats v2 item response uses `result.groupings[].metrics[]` entries shaped as `{slug,value}`.
- `grouping: day` is a day series, not item grouping.
- Spendings uses `groupings[].spendings[{slug,value,services}]`; an `itemIDs` filter did not imply per-item rows in the response.
- The audited promotion request schema used `itemIds`, 1..100 elements; `item_ids` was a bug in the older implementation.
- Contacts must not be substituted for qualified leads.
- Mutation POSTs must not be blindly retried after uncertain completion.

These facts are useful for defensive design, but they do **not** authorize an endpoint in this repository. Exact mutation paths remain disabled until the official source files are imported and checked.

This project intentionally prefers an unavailable capability over an invented API.
