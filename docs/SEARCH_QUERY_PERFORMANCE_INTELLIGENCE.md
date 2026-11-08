# Search-query performance intelligence

## Purpose

Connect manually observed exact buyer search queries with the agency's own Avito Stats and CRM outcomes. This is an agency-specific cross-source report, not a duplicate of Avito's native statistics.

## Data contract

Each search-position observation already records the exact query, city, property type, room count, placement, device, sort order, listing ID and a date window. The integration joins the observation to Avito Stats for the exact same listing/window and CRM events in that same interval.

The report groups by exact normalized query plus city, property type, rooms, placement, device and sort order. It deduplicates repeated observations for a listing/window, then uses the latest eligible window per listing so one frequently measured listing cannot dominate the cohort. It additionally keeps only observations within ±20% of the cohort median area and median price per square metre.

## Funnel

- CTR = views / impressions, but it is the listing's CTR during the observed query window, not a per-query CTR.
- Post-click contact rate = Avito contacts / views.
- Contact-to-qualified rate = CRM qualified leads / CRM contacts, only when CRM coverage exists.
- Missing CRM coverage stays unknown, never zero.
- Cost per qualified lead is intentionally not allocated to a search query. Avito Stats and CRM data are listing/window-level; they do not identify which query generated each contact. Query-level CPQL would be fabricated without query-attributed leads.

## Evidence and limitations

- Twenty independent listings is the minimum for a cohort to be labelled observational; below that it is explicitly insufficient.
- Ten CRM-covered listings are required before any quality interpretation; raw totals remain visible with a coverage count.
- This is descriptive, not causal. Price, photos, listing age, placement, position, promotion and seasonality remain confounders.
- Search-position observations are manual and reflect one moment; they do not represent impression share or total query demand.
- The report measures the agency's own listing performance during windows in which a query was observed. It cannot prove that the query caused those impressions, views or leads, and it does not measure competitors' private performance or market-wide query volume.
- No automatic title changes, publication, or budget changes are triggered.

## Operational use

Record the exact buyer query in the existing search-position form, using the same city, device, placement, sort and filters as the intended comparison. Synchronize Avito Stats and CRM for the exact same window. Use this report to identify query cohorts with strong CTR but weak post-click contact quality, or vice versa. Validate hypotheses with controlled tests before changing copy strategy.
