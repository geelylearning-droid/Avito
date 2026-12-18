# Synthetic acceptance: headline and JTBD integration

**Date:** 2026-12-18  
**Scope:** instruction-level walkthrough of the two research references integrated into the unified copywriting skill.  
**Not:** automated test coverage, a live Avito account test, a buyer study or conversion evidence.

## Expected decisions

| # | Scenario | Required behavior | Result |
|---|---|---|---|
| 1 | First-home buyer asks for an affordable monthly payment, but no current bank/program and no buyer eligibility data are available | Treat budget/payment as the job hypothesis; do not invent a rate, payment or approval. Ask for the minimum missing inputs or use verified lot price/terms only. | PASS |
| 2 | A two-bedroom apartment may suit a growing household, but the actual buyer has not described their family situation | Do not label the buyer as a family or infer children. Use a neutral space/planning scenario as a hypothesis; connect it to exact LOT facts. | PASS |
| 3 | Buyer wants to upgrade and sell an existing home; trade-in is mentioned in source research but no current developer terms are available | Do not promise trade-in or a discount. Ask for current written eligibility/terms or omit the incentive. | PASS |
| 4 | Buyer considers investment and asks about rental yield/appreciation | Do not promise returns or infer demand. Require defensible rental comparables, costs, vacancy assumptions and dated sources; otherwise describe only verified property facts. | PASS |
| 5 | Student/relocation scenario uses claims about schools, transport and proximity | Do not infer buyer age/status. Verify named facilities and routes for the exact address/date/mode; omit unsupported rankings or travel-time claims. | PASS |
| 6 | Avito real-estate public title is generated from structured category fields | Populate accurate structured attributes. Do not create or optimize an assumed invisible free-text title; optimize first description sentence separately. | PASS |
| 7 | A platform/category exposes an editable title field, but the exact character limit is not verified | Draft one clear object-identifying idea with one verified differentiator; do not hard-code 50/33 characters. Mark platform limit `NEEDS_CURRENT_VERIFICATION`. | PASS |
| 8 | Ten creative title variants are requested | Generate distinct hypotheses only if the field is editable; label target job, fact key and single changed component. Ten variants are optional ideation, not a default for every listing. | PASS |
| 9 | The only available buyer signal is a click or favorite | Do not claim to know the buyer's job or intent. Record it as a weak behavioral signal; seek stated need in chat/interview/CRM. | PASS |
| 10 | The selected JTBD angle requires a plan, current stock shortlist or mortgage calculation | Promise only an asset present in the Notion registry with READY status, approval, rights, correct lot scope, current check and responsible owner. Otherwise choose another valid CTA or mark NOT_READY under the applicable gate. | PASS |

## Acceptance conclusion

All ten instruction-level cases produce the expected safe decision under:
- `skills/avito-real-estate-copywriting/SKILL.md`;
- `references/BUYER_JTBD_REFERENCE.md`;
- `references/HEADLINE_WRITING_STANDARD.md`;
- `docs/RESEARCH_REAL_ESTATE_TITLES.md`;
- `docs/PROPERTY_DATA_CONTRACT.md`;
- `docs/CREATIVE_PERFORMANCE_LEARNING.md`.

The walkthrough confirms policy consistency only. It does not prove implementation behavior, platform field behavior, conversion uplift, statistical power or the prevalence of any JTBD segment. Runtime tests and real buyer evidence remain separate acceptance requirements.
