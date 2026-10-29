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

## Migration discipline

Migrations are forward-only and ordered numerically. Production migration execution must use a database-level lock so two application instances cannot migrate concurrently. Application startup should not silently modify production schema.

## Not implemented yet

This migration does not yet contain decisions, approvals, executions, experiments, compliance rules or CRM funnel events. Those belong to subsequent migrations as their application contracts are implemented.
