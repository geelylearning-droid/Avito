# New-build lot data and public description blocks

This file is the intake and content-block reference for `avito-realty-listing`. Publication acceptance remains canonical in `AVITO_COPYWRITING_SPEC.md`; do not maintain a duplicate scorecard here.

## Lot data inventory (not a separate publication gate)

This is a collection checklist, not an independent list of hard blockers. Canonical
critical fields and readiness rules live in `docs/PROPERTY_DATA_CONTRACT.md`;
the current automated new-build LOT gate is implemented in
`src/application/content/newbuild-copy-acceptance.ts`. If this file and the shared
contract differ, follow the shared contract and report the drift.

Capture provenance, passport status, source authority, evidence locator and date
for every field. Missing optional fields may remain UNKNOWN; missing critical
fields follow the publication profile in the shared contract.

| Field | Required data | Notes |
|---|---|---|
| ЖК and developer | Official complex name, legal/brand developer name | Keep ЖК-level facts separate from the specific unit |
| Geography | City, district/micro-location, address or verified map pin | Never infer district from the city |
| Listing scope | Exact unit / complex card / multi-unit series; building and section | Do not mix unit and project facts |
| Room format | Avito room count, number of isolated rooms, kitchen-living format | Confirm euro-layout classification with the actual plan and Avito field semantics |
| Area and floor | Total area, apartment floor, total floors; room/kitchen areas where available | Use the same values in title, copy, structured fields and gallery |
| Price | Current total price and checked/validity date | No bait price or unsupported discount |
| Delivery | Contractual date/quarter for exact building/section and source | Marketing target is not a contractual date |
| Deal | Exact contract structure (e.g. DDU) and payment mechanism (e.g. escrow) | Do not conflate DDU and escrow |
| Finish | Included works/materials and explicit exclusions; “no finish” may be explicit | Never estimate renovation/completion cost without a sourced estimate |
| Location | At least one named destination with verified walking time; standard intake requests school, kindergarten and public-transport stop | Store route source, mode, minutes and checked date; metres alone are insufficient |
| Payment / mortgage | If stated: bank/program, price, down payment, rate, term, payment type, calculation date, eligibility and source | Without complete inputs, do not state a payment amount |
| Lead magnet | Real file/service, owner, approval, delivery path, exact buyer benefit and SLA | No fictional presentation, calculation or video promise |

## Public description blocks

Use only blocks supported by facts. Do not force every block into every description.

1. **First screen:** segment + strongest verified fact + ЖК + 2–3 concise parameters selected from room format, area and floor. Do not overload the opening by forcing every parameter into it. Align the cover overlay with the same hook.
2. **Plan and use:** room count, room sizes, kitchen-living area and one grounded scenario sentence. Do not promise furniture fit from area alone.
3. **Building and complex:** only unique, relevant, verified project facts; no generic amenity dump.
4. **Location:** named destinations and verified walking times. Include route source/date in the internal evidence record, not necessarily public prose.
5. **Delivery and deal:** exact delivery date/quarter and documented deal/payment structure.
6. **What matters to know:** a concise, neutral statement of what is included in the price and what is not. For example, specify included pre-finish works and exclusions; identify a design project as a visualization and not included in price only when that is true and approved.
7. **One CTA:** one supported lead magnet or action, clear buyer benefit and confirmed response time.

## “What matters to know” honesty rule

- State what is included and excluded without euphemisms.
- Do not hide additional costs or imply that a visualization, furniture, appliances or finish is included when it is not.
- Do not call pre-finish “ready to move in”.
- Do not calculate the cost of completing the finish unless a current sourced estimate exists.
- Neutrality is preferred to defensive phrasing. The purpose is to let the buyer understand the actual scope.
