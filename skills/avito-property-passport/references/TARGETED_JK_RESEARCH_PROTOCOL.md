# Targeted ЖК Research Protocol v2

**Status:** canonical research method for Property Passport Skill. This is an orchestration and evidence contract; it does not assert that every runtime adapter is already implemented.

## 1. Objective

From one ЖК name or public project URL, produce:
1. an identity-resolved, source-grounded factual passport;
2. a separate buyer-intelligence evidence set;
3. a concise Complex Marketing Profile;
4. a selected-target handoff and a short exception list.

Optimize for **decision-relevant coverage and claim precision**, not page count or report length. The owner should not manually assemble sources or classify fragments.

## 2. Two independent evidence tracks

### Track A — Product Facts
Answers: what exactly is the project, what is built/planned, what does each building/lot contain, what is currently offered, and which nearby destinations/routes are real?

Quality dimensions: publisher competence for the field, exact identity, scope, locator, date/freshness, extraction reliability, conflict status.

### Track B — Buyer Intelligence
Answers: what do actual buyers/residents say, what jobs and trade-offs appear in evidence, what objections recur, and which hypotheses are worth testing?

Quality dimensions: first-party vs public source, verbatim fidelity, context, date, cohort, sample/selection bias, independence and outcome linkage.

Never merge the two tracks into one confidence score. A project fact does not prove a buyer motive; a review does not prove a product fact.

## 3. Identity resolution before broad research

Build an identity candidate table:
- input name/URL;
- canonical project name and aliases;
- city/address;
- developer/legal entity;
- official domain;
- project/registry identifiers where applicable;
- phase/building relationships;
- evidence for and against identity;
- resolution state: RESOLVED / AMBIGUOUS / UNRESOLVED.

Resolve identity using exact name + city, then developer/address/phase qualifiers. If ambiguity remains, quarantine project-specific facts. Never merge same-name ЖК, separate legal projects, phases or buildings solely because a marketing brand is shared.

## 4. Field-driven query plan

Build a gap matrix from the actual passport schema and publication target. Rank each gap by:
- identity/scope risk;
- criticality for the target;
- volatility/freshness;
- buyer relevance;
- distinctiveness;
- expected information gain per retrieval cost.

Each query must have a target gap and expected decision impact. Search progression:
1. exact project name / provided URL;
2. exact name + city + developer;
3. official developer domain + targeted field;
4. ЕИСЖС / наш.дом.рф / official registry + exact project/building qualifier;
5. official local institution/map source for a specific external fact;
6. secondary source only to discover a missing primary source or cross-check a material fact;
7. buyer-language query only after identity is resolved.

Avoid repeating equivalent queries. Do not search broad phrases such as “best ЖК in city” unless a defined competitor question requires it.

## 5. Source routing

Use `RUSSIAN_NEWBUILD_SOURCE_REGISTRY.md` for field-specific primary and fallback sources. The registry is a routing guide, not an assertion that every source is accessible or authoritative for every field. Search snippets are never final evidence. Open the underlying source and capture the exact evidence locator.

## 6. Evidence capture

For each source:
- canonical URL and redirects;
- publisher/owner;
- source type and field-specific authority;
- provisional evidence class A–E under `docs/PROPERTY_DATA_CONTRACT.md`;
- page/document title;
- publication/document date (if present);
- retrieval timestamp;
- access status;
- source fingerprint if available.

For each observation:
- fact key (only if mapped to current schema);
- raw and normalized value;
- unit;
- exact scope and subject;
- source and evidence IDs;
- exact locator (DOM/JSON/table/page/record path);
- observed/effective dates;
- extraction method and confidence (extraction only);
- status CANDIDATE until authorized review.

If exact locator is unavailable, the fragment is discovery-only and cannot support a public factual claim.

## 7. Product Facts research order

1. Project identity and developer.
2. Project declaration, permissions/disclosures and construction status.
3. Phase/building structure and delivery dates.
4. Architecture, entrances, courtyard, common areas and project infrastructure.
5. Residential product characteristics and building-specific features.
6. Current lot inventory, price, availability, payment and mortgage terms only from competent current sources.
7. Location destinations and real pedestrian routes.
8. Media inventory, classification and usage rights.

Separate:
- planned vs built vs operating;
- complex vs building vs lot;
- official fact vs marketing language;
- historical price vs current offer;
- visualization vs real photograph/showroom/plan.

For price and availability, use the authorized inventory/source and implemented volatile-fact recheck. An old cached page is not current availability.

## 8. Location enrichment

Discover only relevant destinations. Prioritize practical value over count. For each:
- name/category;
- exact location;
- source;
- distance type (route vs straight-line);
- route provider/mode and retrieval date;
- walking time only if an actual pedestrian route result exists.

If route capability is missing, keep the destination as a location candidate and mark walking time NOT_AVAILABLE. Never convert radius distance to minutes.

## 9. Buyer Intelligence research method

Follow `BUYER_INTELLIGENCE_EVIDENCE_CONTRACT.md`.

First-party data outranks public discussion for project-specific buyer understanding. Public reviews are a biased sample; preserve negative/positive context and do not treat volume of mentions as prevalence without a valid denominator. Capture verbatim language and context separately from analyst interpretation. Market studies describe broader demand patterns, not the ICP of this specific ЖК.

Use JTBD as a way to interpret observed purchase situations, not as a persona generator. Use Push / Pull / Anxiety / Habit only as prompts for evidence collection. No demographic or financial inference from property attributes.

## 10. Competitor selection

Compare at most three competitors in the first pass, and only if they are genuinely comparable on relevant geography, product format/class and price context. State why each comparator qualifies. Compare sourced dimensions only. No unsupported “best”, “unique”, “more popular” or “better conversion” claims.

## 11. Synthesis: fact to value

Keep these layers separate:
1. source characteristic (fact);
2. practical consequence (reasoned interpretation);
3. buyer task/concern (observed or hypothesized);
4. positioning argument/hook (editorial proposal).

Every hook must link to source fact/evidence IDs. If the evidence does not support a practical consequence or buyer task, omit the hook rather than fill a quota. Distinguish:
- OBSERVED_BUYER_VOICE;
- OWNER_SUPPLIED_RESEARCH;
- MARKET_EVIDENCE;
- ANALYST_INTERPRETATION;
- ICP_JTBD_HYPOTHESIS.

## 12. Deduplication, canonical evidence and conflict handling

Deduplicate at source and claim levels:
- canonicalize URLs and strip tracking parameters;
- detect same document by publisher/title/date/identifier/hash;
- detect repeated copied text and syndication;
- retain alternate source references while choosing one canonical evidence pointer for identical claims;
- do not count syndicated copies as independent corroboration.

Conflicting observations remain separate and produce a conflict. “Newest wins” is not a policy. Apply field-specific source authority and freshness; if conflict cannot be resolved, quarantine the claim from copy.

## 13. Budget, cache and incremental refresh

Track when supported:
- query count;
- pages opened/fetched;
- extracted bytes/characters;
- documents parsed;
- evidence created/reused;
- cache hit/miss;
- elapsed time;
- paid spend (must be zero absent explicit approval).

Cache by canonical source URL + content fingerprint + parser version. Store retrievedAt, publishedAt, source identity and field freshness. Reuse stable unchanged evidence. Recheck only stale or volatile facts, changed pages, identity/scope dependencies and unresolved conflicts. A cache hit never overrides freshness requirements.

Use a bounded first pass (normally 8–10 high-value pages and no more than 3 comparable competitors), but fewer pages are preferable when evidence is sufficient. Expand only against a named gap/conflict and record the expected marginal value. Do not make paid calls.

## 14. Stop condition

Stop when:
- identity is resolved or explicitly quarantined;
- critical target fields are evidenced or listed as missing;
- scope is clear for every included claim;
- critical/volatile conflicts are surfaced;
- every proposed public claim has a valid locator and permitted review status;
- buyer hypotheses are evidence-backed or explicitly marked insufficient;
- additional retrieval is unlikely to change the passport, selected argument or buyer question.

The final exception list should be short and actionable. Do not ask the owner to map every page or fact.

## 15. Output package

### Factual Passport
Identity; developer; phase/building structure; product facts; construction; current commercial facts with freshness; relevant location; source/evidence register; conflicts; unknowns; media rights.

### Buyer Evidence Pack
Observed verbatims and contextual signals; source/cohort/date/bias; market evidence; interpretations; hypotheses; gaps. Do not label it a proven ICP unless linked first-party outcomes justify that.

### Complex Marketing Profile
Product summary; evidence-backed differentiators; practical consequences; buyer tasks/concerns; limited JTBD hypotheses; hooks and positioning hypotheses; lead-magnet fit and fulfilment dependencies; citations to passport fact/evidence IDs.

### Listing Handoff
Selected target and exact LOT facts if applicable; approved claims; Buyer Brief provenance; primary angle; unresolved data gaps; exact passport version.

## 16. Safety and runtime honesty

No bypass of login, CAPTCHA, paywall, robots, rate limits or anti-bot controls. Apply SSRF protection, safe redirect validation, MIME/size limits, host allowlists/rate limits and HTML sanitization in application code. Do not claim these protections exist unless verified in code.

If a search/fetch/parser/cache/route adapter is absent, report that stage as NOT_AVAILABLE or NOT_IMPLEMENTED. A research protocol is not proof of working software.
