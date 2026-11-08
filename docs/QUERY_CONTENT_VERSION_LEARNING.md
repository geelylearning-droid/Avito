# Query-to-content-version learning

The report connects an exact observed buyer query with the confirmed-live content version on each agency listing during a complete Avito Stats window, then groups versions by recurring semantic patterns in the title and first 220 characters of the description.

## Attribution rule

A metric window is eligible only if one content assignment covers the entire half-open window [window_from, window_to). Windows crossing a content-version boundary are excluded. The assignment is operator-confirmed; generating or editing a draft does not imply publication.

## Comparison

Cohorts are separated by city, exact normalized query, property type, rooms, placement, device and sort order. Area and price per square metre are matched within ±20%. Repeated windows are reduced to the latest eligible window per listing within each exact query cohort, so one listing cannot inflate multiple content-pattern arms.

A comparative observational signal requires at least two recurring combinations of title and description-opening patterns, each represented by at least 10 independent listings after matching. Individual content version IDs are not compared directly because each generated version is normally unique to a property. CTR, view-to-contact rate and CRM contact-to-qualified rate are reported separately. CRM absence remains unknown.

## Interpretation limits

Pattern extraction is heuristic and should be reviewed before turning a pattern into a copywriting rule. This is not a randomized A/B test. A version may correlate with different inventory, timing, price, promotion, images, search position, listing age or demand. Metrics describe the whole listing during a version window; they do not isolate the title from the description, photos or other changes.

No automatic copy change, publication or promotion mutation is triggered. Treat any apparent winner as a hypothesis for a controlled test.
