# CRM batch import contract

The importer accepts normalized JSON from an agency CRM export. It is adapter-neutral: no named CRM API is assumed or scraped.

## Financial record identity

- Each imported financial outcome represents one deal. `dealId` must be unique within a CRM batch, independently of the idempotency `sourceRecordId`; two source rows must not silently overwrite or double-count the same deal under different source IDs.
- Repeated `sourceRecordId` values are rejected within a batch; across retries, the same source ID remains an idempotent upsert identity.

## Privacy and identity

- Use stable opaque sourceRecordId values from the CRM so retries update the same event.
- Use a stable pseudonymous personKey. Do not export names, phone numbers, email addresses, or message contents.
- Provide listingId whenever the CRM can identify the exact Avito listing. A propertyId alone is not direct attribution.
- Financial amounts are integer kopecks. marginKopecks is supplied by the agency CRM/accounting source, not inferred from revenue. Negative margin is valid.

## Example

```json
{
  "leads": [{"sourceRecordId":"crm-event-8472","personKey":"hmac-sha256:opaque-person-token","stage":"CONTACT","occurredAt":"2026-11-07T12:30:00Z","listingId":"00000000-0000-4000-8000-000000000010","firstResponseSeconds":95}],
  "deals": [{"sourceRecordId":"crm-deal-220","dealId":"deal-220","personKey":"hmac-sha256:opaque-person-token","leadSourceRecordId":"crm-event-8472","occurredAt":"2026-11-08T09:00:00Z","listingId":"00000000-0000-4000-8000-000000000010","revenueKopecks":125000000,"marginKopecks":42000000}],
  "financialsCompleteThrough": "2026-11-08T10:00:00Z",
  "leadsCompleteThrough": "2026-11-08T10:00:00Z"
}
```

## Commands

```bash
npm run crm:import -- ./crm-batch.json
DATABASE_URL=... npm run crm:import -- ./crm-batch.json --apply
```

The first command validates the complete batch without writing to the database. The second performs an atomic, idempotent upsert. The importer does not connect to a named CRM until the agency's CRM and supported API/export contract are confirmed.


## Financial completeness watermark for causal promotion experiments

Promotion dose-response observations require an explicit `crmFinancialsCompleteThrough` watermark from the CRM/accounting ingestion source. The watermark must be at or after the observation boundary. An absent or stale watermark means missing financial rows cannot be interpreted as zero contribution margin, so no dose observation is recorded. All financial outcomes in the measurement period must be directly attributed; unresolved outcomes block the observation. Financial deal records are the source of truth for closed-deal counts; CRM `DEAL` stage events are a reconciliation signal, and a larger CRM stage count blocks the observation.


## Publishing a financial completeness watermark

The optional top-level `financialsCompleteThrough` field is an explicit assertion by the CRM/accounting export process that **all** financial deal outcomes from that source up to the stated timestamp have been included, including zero- and negative-margin outcomes. It is not the import time, latest deal timestamp, or latest modified-record timestamp.

Only set this field when the export is complete through that boundary. An incremental export may set it only if the CRM adapter independently guarantees that no financial outcome up to that timestamp was omitted. A watermark-only batch is valid and can advance completeness without new deal rows. The database stores the maximum confirmed watermark; older retries cannot move it backwards. The importer persists the watermark atomically with the batch.


## Causal promotion experiment: deal maturation and lead-level linkage

A promotion dose experiment has two distinct clocks:

- **Exposure window:** Avito impressions and spend are measured only between the registered start and end boundaries.
- **Financial maturation window:** contribution margin is collected for up to 90 days after exposure ends. The experiment cannot become causally validated before this window closes and the CRM financial completeness watermark reaches its end. An additional 30-day retry grace allows late reconciliation; after 120 days from exposure end, incomplete experiments stop being reprocessed.

A deal contributes to an experiment only when the CRM deal record includes `leadSourceRecordId`, matching the exact stable `sourceRecordId` of a lead event from the same listing during the exposure window. Matching only by personKey or deal close date is not sufficient. Existing deal imports without this link remain accepted for general accounting, but cannot be used as causal evidence for promotion experiments. CRM exports must preserve this relationship and include all financial outcomes, including zero/negative margin, through the maturation boundary.


## Daily economic snapshot: exposure cohort attribution

The general listing economic snapshot uses a separate lead-cohort rule; a deal close date inside the Avito spend period is not sufficient attribution.

- The exposure cohort consists of CRM `CONTACT` lead records created inside the contiguous Avito evidence interval, resolved to the exact listing and carrying a stable `sourceRecordId`.
- Cohort membership is event-based: if the same person has multiple distinct `CONTACT` events in the exposure interval, each unique source ID remains a valid exact link target. Person-level funnel deduplication must not discard a later CRM contact event that a deal explicitly references.
- A financial deal contributes to cohort margin only when `leadSourceRecordId` matches that exact contact record, the person matches, the listing identity matches directly, and the deal closes after the lead and no later than the cohort maturation boundary.
- Deals linked to known leads from before/after the exposure cohort are excluded from that cohort. Unlinked or unresolvable financial outcomes in the relevant listing/maturation interval block complete ROMI.
- A link that resolves to a CRM event but not to the original `CONTACT` stage is invalid, not an ordinary outside-cohort deal. Person identity, event chronology, and any jointly supplied listing/property identities must also agree. Such records are surfaced as `FINANCIAL_LINK_INVALID` and block complete cohort ROMI; they must be corrected at the source rather than silently excluded.
- The initial maturation horizon is 90 days after exposure ends. This is a conservative engineering assumption, not a learned agency parameter; calibrate it from actual lead-to-deal delay distributions.
- `FULL_ROMI` requires both the passage of the maturation horizon and a CRM/accounting completeness watermark at or beyond the same boundary. Only then may a cohort with no matched financial deals be represented as zero margin.
- The 90-day financial query is capped at dataset `capturedAt`; future records are never presumed present.

This snapshot is cohort-associated economics, not proof of incremental causal lift. Causal incremental margin still requires a valid counterfactual/experiment.


## CRM lead completeness watermark

The optional top-level `leadsCompleteThrough` field is a separate assertion that **all lead events** through the stated timestamp have been exported and included, not merely that the latest imported lead has that date. It is distinct from `financialsCompleteThrough`: complete financial rows do not prove that the CRM lead cohort itself is complete.

Only publish this watermark after a full or otherwise completeness-guaranteed lead export. Incremental exports may advance it only when the adapter can guarantee no earlier lead event was omitted. The importer stores the maximum confirmed lead watermark independently and atomically with the batch. A lead watermark must reach the Avito exposure interval's end before the daily economic snapshot can establish a complete lead cohort.


For exposure-cohort economics, export the CRM event history rather than only the current lead state. The `leadSourceRecordId` on a financial deal must point to the stable source ID of the original `CONTACT` event. A later `QUALIFIED`, `VIEWING`, `RESERVATION` or `DEAL` stage event is a separate event and must not overwrite the original contact event's source identity. If the CRM only exports mutable current-state lead rows and cannot preserve the initial contact event, cohort attribution remains incomplete and `FULL_ROMI` is withheld.


## Financial amount correction history and authority boundary

A repeated financial `sourceRecordId` identifies the same deal outcome. Its deal ID, person, event time, listing/property, originating CONTACT link, source, and source record ID are immutable. A correction that changes one of those fields is rejected and requires explicit source-side reconciliation.

Revenue and contribution margin may be corrected while the deal identity remains unchanged. Migration `0033_financial_outcome_revision_audit.sql` adds a database-level trigger that records the previous and new amounts, outcome/deal/source identifiers, timestamp, and database user in an append-only revision table within the same transaction. If the update rolls back, its audit revision rolls back too. The trigger also protects identity for writes that bypass the CRM importer.

This audit trail proves that a value changed and preserves the prior value; it does **not** prove that either value is independently verified by accounting. The current `source='crm'` label identifies the ingestion channel only. It must not be interpreted as accounting-system confirmation. Until an accounting feed or independently reconciled accounting document is connected with stable source IDs and its own completeness watermark, financial evidence remains CRM-supplied and its authority must be reported as unverified.


## Pipeline progression: immutable originating CONTACT link

To measure a true acquisition cohort, every CRM pipeline transition after the initial contact should be exported as a separate event, with its own stable `sourceRecordId` and an explicit `originatingContactSourceRecordId` pointing to the original `CONTACT` event's `sourceRecordId`.

Example:

```json
{
  "leads": [
    {"sourceRecordId":"crm-contact-8472","personKey":"hmac-sha256:opaque-person-token","stage":"CONTACT","occurredAt":"2026-11-07T12:30:00Z","listingId":"00000000-0000-4000-8000-000000000010"},
    {"sourceRecordId":"crm-qualified-9101","originatingContactSourceRecordId":"crm-contact-8472","personKey":"hmac-sha256:opaque-person-token","stage":"QUALIFIED","occurredAt":"2026-11-07T13:10:00Z","listingId":"00000000-0000-4000-8000-000000000010"},
    {"sourceRecordId":"crm-viewing-9102","originatingContactSourceRecordId":"crm-contact-8472","personKey":"hmac-sha256:opaque-person-token","stage":"VIEWING","occurredAt":"2026-11-08T09:00:00Z","listingId":"00000000-0000-4000-8000-000000000010"}
  ],
  "leadsCompleteThrough": "2026-11-09T00:00:00Z"
}
```

The importer validates that the referenced event exists, is a CRM `CONTACT`, has the same pseudonymous person identity, precedes the later event, and does not conflict with any jointly supplied listing/property identity. The originating contact link is immutable once stored. A correction to the relationship requires source-side reconciliation; it must not silently rewrite cohort membership.

Legacy stage events without this field remain importable for backward compatibility, but they are not eligible for contact-cohort conversion counts. When relevant unlinked or invalid events exist, the affected cohort is marked incomplete and its qualified-lead count/CPQL is withheld rather than inferred from `personKey` or status-change date.

A CRM adapter should export event history, not just the current mutable stage. If the CRM only exposes a current status, it cannot provide reliable stage conversion by acquisition cohort. Deal financial outcomes continue to use `leadSourceRecordId` to point directly to the original `CONTACT` event.


## Fixed follow-up horizon for cohort funnel metrics

Daily CRM pipeline conversion and cohort CPQL use the same initial 90-day follow-up horizon as the financial maturation policy. A CONTACT-day cohort is not considered complete for pipeline conversion until the entire day plus 90 days has elapsed and the lead completeness watermark reaches that boundary. Stage events after that boundary do not change the measured 90-day cohort result. Comparisons use two adjacent seven-day CONTACT cohorts with identical follow-up duration; current, not-yet-matured contacts are deliberately withheld from cohort CPQL. This is a conservative initial policy, not a claim that every agency lead converts within 90 days. Calibrate the horizon from actual agency stage-delay distributions before shortening it.
