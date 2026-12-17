# Content Studio — demo catalog (20 fictional apartments)

Purpose: demonstrate passport structure, field mapping, completeness checks, editorial reasoning and draft-generation UX.

## Files
- `demo_inventory_20.csv` — 20 fictional property rows.
- `demo_catalog_20.json` — 3 fictional residential complexes and 20 property passport records.
- `README.md` — limitations and safe-use rules.

## Non-production guardrails
- All names, addresses, prices, areas, floors, layouts and amenities are invented.
- Source namespace: `demo_content_studio_v1`.
- All facts are `DEMO_ONLY_NOT_VERIFIED`; no source URLs or evidence are fabricated.
- No canonical property/passport UUIDs are supplied. Do not invent them to bypass the strict Notion identity resolver.
- Operator review and identity statuses remain unconfirmed.
- `publication_allowed=false` for every record.
- Do not publish, export to Avito Autoload, or represent this catalog as agency inventory.

This pack is suitable for UI/demo and prompt/editorial evaluation only. It is not a seed for production database identity, not an operator-confirmed Notion export, and cannot pass the production preparation resolver.
