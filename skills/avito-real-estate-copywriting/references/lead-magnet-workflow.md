# Lead-magnet workflow for Avito real-estate listings

This workflow adapts the useful-asset and fulfillment principles from the MIT-licensed `tderoussel/agent-skills` `lead-magnet-builder`. It is narrowed to the Avito chat journey and must follow our current copywriting and compliance specification.

## Choose a real buyer task

A lead magnet must help the buyer make one immediate decision. Examples:
- compare room dimensions and layout options;
- understand what is included in the finish and what remains to be done;
- estimate a mortgage payment under disclosed assumptions;
- inspect the property or complex through an available video;
- understand documented purchase stages and transaction structure.

Do not create a generic PDF just to have something to offer. Use recurring buyer questions and the specific facts available for this property.

## Readiness gate

Before offering an asset, the manager must confirm:

| Check | Evidence |
|---|---|
| Asset exists | Exact file or service record, not a planned document |
| Correct object | ЖК, building/section and lot match |
| Current | Version and checked date |
| Approved | Owner/approver and sharing permission |
| Useful | Contents solve the named buyer task |
| Deliverable | Manager and channel can send/provide it |
| Timing | Real response or delivery SLA |

For payment calculations, additionally require the current bank/program, down payment, rate, term, calculation date and eligibility caveats. Never imply approval or guaranteed rate.

## Select one CTA

For NEW_BUILD, the preferred default is an existing, approved presentation for the
specific ЖК/building/lot. It should help the buyer inspect the offer visually and
understand the key purchase facts without first having to ask several basic questions.
Use the presentation CTA when its contents and delivery are verified.

Priority order:
1. Existing, approved presentation or dimensioned plan.
2. Current preliminary payment calculation with assumptions.
3. Confirmed video or in-person viewing slot.
4. If none is ready, ask the manager for a supported next step or return `NEEDS_DATA`.

The CTA must state the exact value and realistic delivery timing. Never promise a file, design project, calculation, video, discount or viewing slot that does not exist.

## Output contract

Return to the manager:
- chosen buyer task;
- selected asset and its ID/version;
- readiness checklist result;
- one buyer-facing CTA;
- missing readiness fields and responsible follow-up.

A draft can be written while an asset is being prepared, but it must not be marked publish-ready until the asset and delivery promise are confirmed.
