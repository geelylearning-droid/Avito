# Repository instructions for AI coding agents

Before planning or changing Content Studio code, read:
1. `docs/MASTER_PROMPT.md`
2. `docs/PRODUCT_DOMAINS.md` — mandatory product-boundary decision
3. `docs/ARCHITECTURE.md`
4. The relevant domain specification and current roadmap entry.

## Mandatory product boundaries

Content Studio has three independent product directions:
- **Publication** — prepare our own listing from verified property facts, title, description and photos.
- **Analytics & Optimization** — analyze and optimize our own listings using performance, funnel and economic evidence.
- **Competitive Intelligence Lab** — independently research competitors and market patterns, producing reusable findings and hypotheses.

They share canonical data and a governed knowledge layer, but must retain separate workflows, responsibilities and product surfaces. Do not merge them into one workflow.

In particular:
- Never make competitor analysis an automatic prerequisite for creating or editing each listing.
- Do not treat competitor observations as our own listing metrics.
- Analytics must diagnose our own listing performance and recommend measurable, economically grounded actions.
- The research lab must distinguish frequency, association and validated effectiveness; popularity is not proof.
- Publication may consume validated reusable practices, but every generated claim must match the property's verified facts.
- For every task, identify its owning direction or Shared Foundation and define explicit data contracts when crossing boundaries.

## Existing project constraints

- Do not connect Avito or CRM, access live accounts, or imply live data is available until the owner explicitly authorizes that phase and provides access/data.
- Reuse official/allowed Avito-native metrics instead of duplicating Avito analytics; build additional agency-specific economic intelligence.
- Preserve provenance, uncertainty and sample-size gates. Unknown is not zero; report insufficient data when evidence is inadequate.
- Do not claim a feature is implemented merely because it is specified in documentation.
- Follow the active branch/PR instructions in the conversation; do not merge without explicit owner approval.
