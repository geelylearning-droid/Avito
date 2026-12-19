# Headline and first-screen writing standard

**Role:** subordinate reference for `avito-real-estate-copywriting`. This is not a second copywriting entrypoint or a platform-rules authority.

## 1. Platform capability comes before copy

Before writing a public title, establish from the current category form, official API/autoload schema or a verified account example whether the field is:
- generated from structured category attributes;
- editable as free text;
- composed from both structured attributes and a custom field.

For Avito real-estate categories, the existing project research indicates that the public title may be generated from structured attributes. Therefore:
1. Populate every applicable structured field accurately from the property passport.
2. Do not assume a free-form title exists.
3. Do not hard-code a universal 50-character limit.
4. If the title is generated, optimize its underlying fields, not an invisible text string.
5. Re-check the actual category and API schema before implementation or publication.

For Cian and Yandex Realty, verify the current field, tariff, feed/API and character limits from the actual account/category. The research note's claimed Cian limit of 33 characters and Avito limit of 50 characters are **not accepted as current platform facts** without official verification.

## 2. Creative principles when a free-form title exists

A title should make the offer identifiable and communicate one relevant distinction. Prefer:
- object type and key parameters;
- one high-value, verified qualifier;
- natural buyer language, where supported by actual query data;
- the most important meaning early, without assuming a universal scan-speed statistic.

A useful construction hierarchy is:

`[object/type + key parameter] + [one verified differentiator]`

A buyer-situation or JTBD angle may be tested when the platform allows it and when the offer remains immediately identifiable. Do not hide the property type, area or other essential facts behind a slogan.

Avoid:
- empty adjectives and superlatives;
- false scarcity, false urgency or unsupported discounts;
- prices, rates, payment promises or delivery dates without current conditions and evidence;
- all-caps, repeated synonyms and keyword stuffing;
- claims about ranking or algorithmic preference without official evidence or a valid controlled experiment.

The first description sentence is a separate creative surface. Lead with one material, verified differentiator; if none exists, use the clearest factual summary. Do not duplicate the title mechanically.

The description is not a second characteristics block. Do not repeat or paraphrase area, floor, price, room count or finish merely because they are available in structured fields. Add a separate practical argument or explain a verified feature's use only when the passport supports it. A useful explanation may interpret a characteristic, but it should not echo its numeric value or field label without adding meaning. If there is no additional supported point, keep the description concise; never add filler to reach a length target.

## 3. Variant generation

Generate multiple options only when the user asks for alternatives or an experiment is being planned. A useful test set can cover distinct hypotheses:
- factual/search-first;
- verified property differentiator;
- buyer-task/JTBD framing;
- practical value or risk reduction.

Do not produce ten variants as a mandatory step in every normal writing request. Do not mix several buyer jobs into one title. Record the exact text, platform, category, field type, character count where relevant, target scenario, supporting fact keys and unresolved assumptions.

## 4. Evidence and experiment discipline

- A published case study from a platform, agency or vendor is directional evidence, not a universal forecast.
- The reported Cian case in the source draft (including CTR/favorite/call changes) is not adopted as a project benchmark or causal guarantee; the draft does not provide enough independently inspectable experiment detail.
- A matched-listing test is not visitor-level randomized A/B. Record the experimental unit and confounders.
- Change one variable when attributing an effect to a title. Keep photos, price, promotion, description and exposure window stable where possible.
- Measure impressions → views (CTR), views → contacts, qualified leads and mature deal outcomes separately. A CTR increase alone does not make a winner.
- Use the existing `docs/TITLE_EXPERIMENTS.md` and `docs/CREATIVE_PERFORMANCE_LEARNING.md`; do not create another experiment store or scoring system.

## 5. Pre-publication checks

1. Is the title field actually editable in this platform/category?
2. Are structured fields correct and complete?
3. Does the title identify the real object?
4. Is there exactly one main differentiator?
5. Does every claim map to an eligible fact and exact scope (LOT / BUILDING / COMPLEX)?
6. Are dynamic price, mortgage, promotion and handover conditions current and fully stated?
7. Does the first description sentence add useful information rather than repeat the title?
8. Are current platform constraints verified from a primary source?

If the platform field/limit is unknown, mark `NEEDS_CURRENT_VERIFICATION`; do not invent a constraint or block a safe factual draft on an unsupported rule.
