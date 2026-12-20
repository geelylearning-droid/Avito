# ЖК Passport Builder — product intelligence contract

**Status:** owner-confirmed product requirement; implementation not yet claimed.  
**Scope:** the ЖК-level knowledge and positioning process. This is separate from Listing Studio.

## 1. Product responsibility

The owner is responsible for the completeness and factual correctness of the information supplied to the system. Passport Builder must treat owner-supplied project information as the working source of truth. It must not spend the workflow re-auditing, challenging or independently re-proving those facts unless the owner explicitly requests verification.

The system's responsibility is to transform the supplied information into a structured, commercially useful understanding of the residential complex:

- organize the source material into a coherent ЖК passport;
- understand what the project is as a real-estate product;
- translate characteristics into practical buyer benefits;
- describe the project's positioning and differentiators;
- understand the surrounding area and walking accessibility;
- formulate evidence-linked USP hypotheses and buyer-relevant arguments;
- make this knowledge reusable by Listing Studio.

Source references and fact scope should remain available for traceability and to prevent project/building/lot facts from being mixed. Traceability is not a mandate to re-verify owner-supplied facts.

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

## 5. Positioning and audience analysis

The system should build a small set of plausible audience/use-case hypotheses from the product itself and the supplied market context, not produce stereotypes or a large generic persona catalogue.

For each candidate audience/use case, identify:
- the relevant life or purchase situation;
- the buyer's likely practical task;
- the strongest matching project characteristics;
- the resulting practical benefits;
- the evidence-linked argument;
- important limitations or missing information;
- why this positioning is distinct from generic claims.

Rank positioning directions by product fit, distinctiveness and strength of supporting information. Do not claim market demand, conversion, superiority or uniqueness without supplied evidence. “USP” here means a grounded, differentiated value proposition/hypothesis, not an objectively proven market monopoly.

## 6. Output contract for Listing Studio

Passport Builder produces a reusable **Complex Marketing Profile** alongside the structured factual passport. It is not an Avito listing and does not generate final ad copy.

The profile should contain:
- concise project/product summary;
- product concept and positioning;
- structured project characteristics;
- characteristic-to-advantage mappings;
- external environment and walking-accessibility catalogue;
- ranked differentiators;
- candidate buyer audiences/use cases and their matching arguments;
- several concise USP/value-proposition hypotheses;
- source fact references for every factual assertion;
- explicit assumptions, unknowns and limitations.

Listing Studio consumes the completed profile, the selected lot's facts, the buyer context and the separate editorial reference library. It selects only arguments relevant to the exact lot and buyer task. It must not re-parse raw developer files, redo the passport analysis, or treat editorial references as property facts.

The two processes can be developed and tested independently using synthetic passport/profile fixtures. Their stable interface is the versioned passport plus Complex Marketing Profile.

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

- Auditing or fact-checking owner-supplied project information by default.
- Writing the final Avito advertisement.
- Copying brochure language into listings.
- Inventing project facts, amenities, distances, buyer demand or conversion results.
- Building a generic persona library detached from the actual project.
- Treating every nearby destination as equally important.
- Merging the project-level passport and the apartment-level listing into one generation responsibility.
