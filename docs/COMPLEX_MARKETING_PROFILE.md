# ЖК Passport Builder — product intelligence contract

**Status:** owner-confirmed product requirement; deterministic profile builder and Listing Studio hand-off are implemented, while autonomous source discovery/research and full marketing synthesis remain incomplete.  
**Scope:** the ЖК-level knowledge and positioning process. This is separate from Listing Studio.

## 1. Product responsibility

The default operator input is one ЖК name or public project URL. Passport Builder is responsible for targeted research using permitted public sources, supported source adapters and any optional owner-supplied files. The owner must not have to pre-assemble a complete dossier or manually enter every characteristic.

The system must search with a purpose: collect only information that helps identify the project, understand its residential product, explain buyer-relevant value, form defensible positioning hypotheses and prepare a strong listing. It must not perform an indiscriminate crawl or compile a directory of every nearby place.

The system's responsibility is to:
- resolve the exact project, developer, location, phases and buildings;
- collect source-grounded facts from relevant official and other competent sources;
- structure a coherent factual ЖК passport with scope and provenance;
- translate characteristics into practical buyer benefits;
- research relevant location context and walking accessibility;
- develop a small, evidence-linked set of ICP/JTBD, pain/objection and buyer-use-case hypotheses;
- produce differentiated hooks, positioning and USP hypotheses;
- map lead-magnet fit and fulfilment dependencies;
- make the resulting knowledge reusable by Listing Studio.

Owner-supplied materials and corrections are valuable evidence and enrichment, not prerequisites. Preserve their provenance and distinguish them from independently retrieved public information. Do not silently elevate a source claim to a verified fact.

The factual passport and marketing profile remain separate layers. Research hypotheses must never become factual property claims. The final Avito advertisement remains the responsibility of Listing Studio, and external publication remains a separate authorized capability.

**Mandatory research method:** [Targeted ЖК Research Protocol](../skills/avito-property-passport/references/TARGETED_JK_RESEARCH_PROTOCOL.md). The protocol defines the search order, bounded source budget, relevance filter, buyer synthesis and stop conditions.

## 2. Input boundary

Inputs may include owner-supplied DOCX/RTF, presentations, brochures, spreadsheets, images, plans, structured notes and explicit corrections. The input may describe the whole complex, a building, a lot, its location or the owner's intended positioning.

Treat these as source material to understand and structure, not as marketing copy to reproduce verbatim. Preserve the distinction between:
- a characteristic explicitly stated in the supplied material;
- an analytical interpretation of that characteristic;
- a buyer benefit inferred from the characteristic;
- a positioning or USP hypothesis assembled from several characteristics.

Do not silently invent missing project facts. If a necessary input is absent, mark the relevant passport section as unknown/incomplete or request the missing information. Do not turn the absence into an invented feature.

## 3. Passport layers

The passport should be organized into coherent layers rather than a flat dump of extracted fields.

### A. Project identity and product concept
Project name, developer, address/location, class/positioning as supplied, concept, target product format, phases and overall project composition.

### B. Architecture and physical environment
Architecture, facade, entrances, common areas, landscaping, courtyard, public/private spaces, recreation, accessibility, lighting, security-related design features (only as described), and other project-wide characteristics.

### C. Residential product
Buildings, floors, construction stages, layouts, apartment formats, areas, finishing, engineering, storage, parking, elevators and other relevant characteristics. Keep building- and lot-specific information scoped correctly.

### D. Infrastructure within the project
Commercial premises, services, amenities, sports/recreation facilities, internal pedestrian areas and other facilities that belong to the project. Distinguish operating, included, planned and merely proposed facilities when the supplied information makes that distinction.

### E. External environment and walking accessibility
Organize nearby destinations into useful categories:
- parks, gardens, embankments and squares;
- schools and additional education;
- kindergartens;
- clinics, hospitals and pharmacies;
- grocery shops, markets and shopping centres;
- public transport stops and stations;
- sports, culture and everyday services.

For each relevant destination, retain its name, category, location, distance and walking time when available, plus the route basis and whether the value was supplied or calculated. Walking time must describe a pedestrian route, not a straight-line radius converted into minutes. Do not invent a time when no route result or owner-supplied value exists. Prioritize destinations that matter to everyday decisions instead of creating an indiscriminate directory.

If supplied materials already include the relevant destination and walk-time information, structure it without re-checking it. If a destination must be discovered or a pedestrian route calculated, treat that as a separate location-enrichment operation; do not turn it into a general audit of the owner's project facts.

## 4. Characteristic → advantage → buyer value → positioning

These are separate semantic levels and must never be collapsed into one field.

1. **Characteristic:** what the project physically or commercially has. Example: a landscaped courtyard without through-traffic.
2. **Practical advantage:** what this characteristic changes in the use of the property or environment. Example: the courtyard functions as an internal pedestrian/recreation space rather than a vehicle shortcut.
3. **Buyer relevance:** which buyer task or concern this may address, and why. Example: a buyer who values a calm place for everyday walks may find this relevant. This is an analytical hypothesis, not a statement about every buyer.
4. **Positioning argument:** how this advantage contributes to the project's overall product identity when combined with other relevant facts.
5. **USP hypothesis:** a concise, differentiated reason this project may be attractive to a defined audience, grounded in a distinctive combination of project characteristics and context.

Every derived advantage and USP hypothesis must retain links to the source characteristics that support it. An interpretation must not add a new factual promise. Avoid generic transformations such as “near school = ideal for families” or “green courtyard = ecological lifestyle”. Explain the actual utility, keep the claim proportional, and state when a proposed advantage is only a hypothesis.

## 5. Positioning, ICP and buyer psychology

Build a small set of project-specific audience hypotheses from the product, relevant public buyer language, owner-supplied research and any traceable CRM/interview evidence. Do not create a generic persona catalogue.

For each candidate ICP/use case, record:
- purchase situation and trigger, only when supported;
- situation-based JTBD (functional progress, with emotional/social dimensions separated);
- decision criteria, alternatives and trade-offs;
- pains, concerns and objections found in evidence or explicitly labelled as hypotheses;
- project characteristics that may answer each concern;
- source/evidence references, limitations and confidence;
- why the positioning is distinct from generic market language.

Do not infer age, income, family composition, occupation, creditworthiness, affordability, urgency or investment intent from apartment parameters. Without traceable qualified-lead/deal outcomes, do not claim an “ideal ICP”. Push / Pull / Anxiety / Habit are research lenses, not facts about an individual buyer.

### 5.1 Marketing hooks

Produce 3–5 candidate hooks only when supported. Each must preserve the chain:
source characteristic → practical advantage → relevant buyer task → concise hook.
Attach supporting fact/evidence IDs and limitations. Prefer specific proof over generic adjectives. Hooks and USP statements are editorial hypotheses, not proven CTR or conversion results.

### 5.2 Lead magnets and CTA

The primary new-build offer is the detailed ЖК presentation, with the canonical final CTA defined by the copywriting skill. The passport may describe buyer relevance and the value of the presentation, but must not invent its contents, availability metadata or delivery time.

Mortgage comparison/calculation/approval is a secondary offer only when current terms, eligibility and a real fulfilment process are supplied. Viewing is offered only when a real booking process/availability exists. Other lead magnets require an actual asset and fulfilment owner/process. Record the buyer question, value exchanged for contact and fulfilment dependencies; do not promise unavailable services.

Rank positioning directions by product fit, distinctiveness and strength of supporting information. Do not claim market demand, conversion, superiority or uniqueness without supplied evidence. “USP” means a grounded, differentiated value proposition hypothesis, not a proven market monopoly.

## 6. Output contract for Listing Studio

Passport Builder produces a reusable **Complex Marketing Profile** alongside the structured factual passport. It is not an Avito listing and does not generate final ad copy.

The profile should contain:
- concise project/product summary and positioning;
- structured project characteristics and characteristic-to-advantage mappings;
- a prioritized, relevant external environment and sourced walking-accessibility information;
- 2–4 ICP/use-case hypotheses with situation-based JTBD;
- buyer pains/objections with matching proof or an explicit evidence gap;
- 3–5 source-linked marketing hooks and ranked differentiators;
- several concise USP/value-proposition hypotheses;
- lead-magnet fit, required inputs and fulfilment dependencies;
- source fact references for every factual assertion;
- explicit assumptions, unknowns, conflicts and limitations.

Listing Studio consumes the completed profile, the selected lot's facts, the buyer context and the separate editorial reference library. It selects only arguments relevant to the exact lot and buyer task. It must not re-parse raw developer files, redo the passport analysis, or treat editorial references as property facts.

The two processes can be developed and tested independently using synthetic passport/profile fixtures. Their stable interface is the versioned passport plus Complex Marketing Profile.

### Current deterministic synthesis boundary

The existing profile builder now exposes structured `buyerHypotheses`, `painObjectionHypotheses`, `marketingHooks` and `leadMagnetFit` fields without adding a second store or model call. When no buyer observations are supplied, the buyer jobs are explicitly `PRODUCT_DERIVED_HYPOTHESIS`, confidence `LOW`, and `UNVALIDATED`; they are derived only from source-linked product advantages. They are not reported buyer needs, observed objections, validated ICPs or evidence of demand.

Decision questions are hypotheses for follow-up, each paired with the exact product facts that prompted it and a concrete evidence gap. Hooks retain the supporting passport fact IDs and are editorial candidates, not performance winners. Buyer-voice evidence status remains `NOT_PROVIDED` until a permitted, traceable buyer-intelligence source is integrated. The profile must say so rather than fabricate reviews, quotations, sample sizes or buyer motives.

The primary lead-magnet fit is always the detailed ЖК presentation. Its preparation and delivery remain the owner's responsibility; the profile must not invent its contents, readiness, attachment or delivery time. Mortgage and viewing offers remain absent unless a real fulfilment process is supplied.


## 7. Quality criteria

A useful output must:
- explain the project as a product, not merely list fields;
- show the chain from characteristic to practical benefit to buyer relevance;
- distinguish complex, building, lot and wider-location claims;
- give meaningful pedestrian access information without confusing walking routes with straight-line distance;
- prioritize a few strong, specific differentiators over a long list of weak claims;
- offer positioning directions that are distinct and grounded in the supplied material;
- preserve source traceability without forcing re-verification of owner-supplied facts;
- remain useful to Listing Studio without passing raw source documents into its prompt.

## 8. Explicit non-goals for this process

- Treating qualitative buyer themes as representative survey results or measured demand.
- Writing the final Avito advertisement.
- Copying brochure language into listings.
- Inventing project facts, amenities, distances, buyer demand or conversion results.
- Building a generic persona library detached from the actual project.
- Treating every nearby destination as equally important.
- Merging the project-level passport and the apartment-level listing into one generation responsibility.
