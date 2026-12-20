# New-build listing and gallery composition

**Status:** first end-to-end NEW_BUILD Content Studio slice implemented; CI run `50296533327` passed repository sanity, typecheck and the full test suite; operator acceptance remains open. P1.2 live operator acceptance is deferred and does not block this independent NEW_BUILD workstream.  
**Imported source packages:** `avito-realty-listing (2).skill` and `avito-newbuild-gallery (3).skill`, branch `geelylearning-droid-patch-2`, source commit `7f1aaa6543a86187c5f42c8fed548a8d9c2e61b9`.  
**Scope:** primary-market / new-build apartments and residential complexes only. This specialization must not be applied to resale or rental listings; those remain under the general `avito-real-estate-copywriting` workflow.

## 1. Product decision

The two imported skills are complementary stages of one new-build content workflow, not competing generators:

1. **Listing composition** produces a fact-grounded title, hook, description and CTA.
2. **Gallery composition** produces a media inventory, ordered storyboard, cover alternatives, image/claim checks and (when relevant) a per-lot series matrix.

Both stages consume the same canonical property facts, Buyer Brief, evidence/provenance records and listing version. They must not invent separate versions of property truth.

The existing universal real-estate copywriting skill remains the entry point. For a new-build object it routes to the new-build listing specialization and, when media/gallery work is requested or available, to the gallery specialization. For resale and rental it does not route to either new-build skill.

## 2. Inputs and evidence model

Required routing context:

- market type: NEW_BUILD / RESALE / RENTAL;
- listing scope: individual LOT / COMPLEX_CARD / MULTI_LOT_SERIES;
- ЖК and city; developer only when supplied and verified;
- construction stage: excavation/foundation, under construction, commissioned/handed over;
- lot facts separated from building/complex facts;
- Buyer Brief (optional, operator-editable);
- available media and what each media item depicts.

For each lot, collect only when available: building/block/section, floor and total floors, room count, total/living/kitchen area, ceiling height, orientation, view, finish, layout features, handover date, full price and price per square metre, current promotions and their dates, payment/financing terms and their bank/source/date, transaction scheme, verified location distances, building/courtyard/parking/storage features, and media/presentation assets.

Each media item should carry: source/provenance, rights/permission status, capture or update date, subject/property scope, lot/building association, media kind (REAL_PHOTO / CONSTRUCTION_PROGRESS / SHOWROOM / VISUALIZATION / PLAN / LOCATION / VIDEO / DOCUMENT), and a display label when required. A render, plan or project specification is not a photograph of a completed feature. A complex-level fact must not be presented as a fact about every lot.

Evidence priority:
1. verified property/lot document or authoritative project document;
2. verified current owner/developer/agency inventory record;
3. operator-provided information with its stated verification status;
4. editorial hypothesis or unknown — never a factual claim.

The operator's explicit Buyer Brief priorities outrank default segment heuristics. The imported segment table is a prompt for operator selection, not permission to infer family status, income, creditworthiness, urgency, or other sensitive/personal traits.

## 3. Listing-generation workflow

1. **Route and validate scope.** Confirm NEW_BUILD and whether the content describes one lot, the whole complex or a series. Never mix lot-specific and complex-wide facts.
2. **Read the passport.** Use facts that are present and applicable to the selected lot. Omit missing or unverified claims and keep useful data notes secondary to the draft; do not return a collection list instead of generating. Only malformed object identity or structural corruption that makes the selected lot ambiguous may stop that operation. Missing facts, optional media or offer metadata never block drafting, editing, saving or export.
3. **Select positioning.** Use the operator's audience, primary goal, hard requirements, preferences and concerns first. Use one main audience/positioning; segment defaults are secondary.
4. **Build the first-screen offer.** The opening lines should combine the actual object identity with the strongest relevant, evidenced fact. A concern without evidence becomes a practical question or follow-up, not a persuasive promise.
5. **Draft the title and description.** Use exact property parameters and natural search language. No keyword tails, stuffing, unsupported urgency, generic hype or copied competitor text.
6. **Structure the description.** Cover the lot and layout; building/complex and courtyard; verified location; construction stage and handover timing; purchase/transaction conditions; one useful next step. Omit blocks with no evidence. Order arguments by the operator's priorities and the buyer's material concerns.
7. **Edit for clarity.** Shorten, simplify and remove filler while preserving every material fact, number, condition and date. The imported 15–30% reduction and sentence-length thresholds are editorial heuristics, not hard product limits.
8. **Keep claims grounded and offers truthful.** Compare text claims with the canonical facts and current category rules. An owner-attached presentation for the exact passport scope may be offered without separate passport approval, rights-confirmation or SLA. If no presentation is attached, omit that offer; it never blocks generation, editing, saving or export. Do not invent its contents or a delivery time.
9. **Return the listing package.** Title, description, selected positioning, used fact keys and optional editorial suggestions. The owner decides whether to place the listing; no separate system or manager approval is required.

A presentation is eligible when its exact asset is attached to the selected passport scope and the owner has supplied a concise buyer-benefit description. The system selects it automatically. Mortgage calculations, viewing bookings and other personalized services require their actual data and fulfilment processes before they can be promised.

## 4. Gallery planning workflow

### 4.1 Inventory and classification

Classify available items into: lot plan, room/layout explanation, real interior, showroom, visualization, facade, construction progress (with date), courtyard/lobby/lifts, view, location, parking/storage, video and documents. Mark missing items as **REQUEST_OR_CAPTURE**. Do not fabricate an image, a view, a room size, a construction date or a location scene.

The gallery is an evidence sequence answering: what is offered → how it is laid out → what the building/complex is → where it is → what is known about stage/timing → why the material is trustworthy.

### 4.2 Order by construction stage and listing scope

- **Under construction / excavation:** lot plan with real dimensions; layout explanation; a small fact infographic; clearly labelled visualizations (one per meaningful room, where available); verified view from the actual floor/site; facade/lobby/courtyard/parking only where real or clearly marked as project visualization; dated construction progress; verified location; purchase conditions.
- **Commissioned:** prefer real photos of the actual building, entrance, finish and lot. Do not substitute renderings for actual condition. A construction-progress frame may be replaced by a dated completion/hand-over fact only when verified.
- **Showroom available:** actual showroom imagery is clearly identified and is not silently represented as the specific lot.
- **Complex card:** use typical layouts and the general plan; never present one lot's dimensions, floor or window view as a complex-wide attribute.
- **Individual lot:** the plan, floor, price and view must belong to that lot.
- **Multi-lot series:** create a per-lot matrix; foreground the actual differentiating facts of each lot. Similarity detection is a quality/compliance safeguard, never a method to evade platform duplicate controls.

A compact honest gallery (around 5–6 useful frames) is preferable to padding with repetitive or unsupported material. The imported 12–20 frame range and the stated category maximum are source heuristics and must not be hard-coded as current Avito limits.

### 4.3 Cover alternatives

When source material supports them, propose three distinct alternatives:

- **A — actual lot plan** with furniture and real dimensions;
- **B — actual facade/courtyard** with a clear subject;
- **C — actual room/showroom photo, or a visibly labelled visualization**.

Business/premium defaults in the imported skill are hypotheses only. The system recommends alternatives and explains their evidence; it does not claim that one cover improves Avito ranking. The cover must depict the correct lot/building and must not imply a feature that is not present.

### 4.4 Image integrity and moderation

Never use stock/third-party media without usage rights, disguise a visualization as a real photo, alter proportions/dimensions, fabricate a view, add a fake badge, insert prohibited contact information, or edit/crop imagery to disguise duplicates. Keep original media and derived display variants traceable.

The imported image-format, aspect-ratio, dimensions, file-size, text-overlay and photo-count values are **unverified source notes**, not current platform contracts. Store them in a versioned rules registry with source, last-checked date, category scope, severity and confidence. Do not hard-block or reject media on these values until they are verified against current official Avito guidance or the actual category form. Internal quality warnings may be shown separately.

## 5. Claims, rules and measurement

Use explicit rule/evidence labels:

- **CONFIRMED_PLATFORM_SOURCE** — current official Avito documentation or verified category UI;
- **SECONDARY_REPORT** — secondary source / paraphrase, not sufficient for a hard platform rule;
- **PRACTICE** — editorial/production recommendation;
- **HYPOTHESIS** — plausible effect requiring measurement;
- **UNVERIFIED** — source or current applicability not established.

The imported gallery package itself says its rules pages were not directly verified with Avito and lists unresolved questions. Therefore its numerical limits, image restrictions, overlay rules, visualization-first-cover treatment, duplicate policy and ranking interpretations must not be promoted to confirmed platform rules without a new authoritative check.

No standalone photo score or direct photo-ranking factor is asserted. Cover/gallery effects on clicks, contacts or conversion are hypotheses. Do not infer CTR, rank, contacts or sale speed from image quality alone.

If an experiment is later authorized, use comparable listings and a defined observation window; change one variable at a time; verify which image was actually served; record views and contacts from a traceable source; preserve price, promotion and availability context. The imported 6–8 listing design, 14-day periods and sample-size estimates are planning heuristics, not proof or universal thresholds. Existing experiment gates remain authoritative: no causal conclusion without verified variant delivery, complete denominators, and relevant outcome evidence.

## 6. Integration with the current product

| Existing capability | New-build responsibility |
|---|---|
| Property Knowledge Core | Lot/complex separation, media metadata, source and rights provenance |
| Description Intelligence / Buyer Brief | Operator-priority positioning, evidence mapping, questions for gaps |
| Copywriter | New-build title, hook, structured description, CTA and edit instructions |
| Photo Intelligence | Media classification, quality signals and duplicate candidates |
| Compliance Engine | Versioned text/image rules and claim-to-source checks |
| Content Studio | Operator review of listing plus proposed gallery and cover variants |
| Experiment Engine | Later measurement only when delivery and metrics satisfy existing evidence gates |

The Content Studio now supports an initial NEW_BUILD passport and gallery review: listing scope and construction stage, separate lot/complex facts, media source/rights/date/scope metadata, visualization labels, missing-media requests, stage/scope-aware media order, up to three distinct cover concepts and a per-lot fact/media matrix. The photo analyzer's existing `MediaQualityAssessment` is adapted to the existing `PhotoAssessment` contract; no second scoring system is created. A new claim-to-media preflight resolves generated `key=value` claims to facts in the selected lot/complex scope, maps known fact types to relevant media kinds, and checks media scope, rights, assessment presence and model scene versus operator-declared media kind. This is only a candidate-for-human-review signal: a photograph does not prove a numeric, legal, contractual or project-wide fact. The vision analyzer now returns up to 20 legible text snippets per image. Numeric tokens are compared with verified fact values from the same lot/complex scope; unmatched values and the existing promotional-overlay flag are surfaced for operator review. This is model-assisted extraction, not guaranteed OCR: no text is treated as authoritative until a person checks the original image and primary source. A dedicated OCR engine has not been added. Uploaded files are analysed in the current session and are not persisted as an asset archive.

## 7. Imported scripts and implementation boundary

The `.skill` archives contain standalone Python helper scripts for text/image checks and text uniqueness. They are reference prototypes, not production dependencies. Do not execute or wire them into the Node/TypeScript service as-is. Before reuse: inspect every script and dependency, threat-model file handling/OCR, establish deterministic fixtures, then port the required checks into the existing TypeScript application and its established test conventions. Avoid adding a second runtime solely for these helpers.

## 8. Acceptance gates for the implementation

- NEW_BUILD routing is explicit; resale/rental behaviour is unchanged. The deterministic intake validator is implemented in `src/application/content/newbuild-intake.ts`; the Content Studio adapter is in `src/application/content/newbuild-content-studio.ts`.
- Lot and complex facts cannot leak into each other's copy.
- Buyer Brief operator priorities override segment defaults.
- Generated fact claims are resolved to the selected lot/complex passport scope; known visual claim types are checked against media kind, subject scope, rights and existing vision assessment. Unsupported or unmapped claims are surfaced for operator review; this is not proof that the image establishes the claim.
- Model-extracted visible text and numeric tokens are shown to the operator; unmatched numbers and promotional overlays require review. A successful extraction with no readable text is explicitly `NO_TEXT_DETECTED`; an absent extraction is `NOT_ANALYZED`. The extraction is advisory, not guaranteed OCR or proof of a claim.
- Visualizations/showroom/real photos are labelled and not conflated.
- Missing media yields a request list, never invented assets.
- Up to three cover concepts and an ordered gallery plan are generated only from available, assessed and rights-eligible media; missing assets are requests, never generated images.
- Series differentiation is based on actual lot facts and does not attempt to bypass duplicate rules.
- Unverified Avito constraints are warnings pending authoritative confirmation.
- For MULTI_LOT_SERIES, text generation is performed for one operator-selected lot at a time and only verified lot facts are supplied to the copywriter. A fact-based series preflight checks whether distinguishing facts for the selected lot appear in its claims and flags claims that match another lot's verified values. Cross-description text review is implemented. Content Studio keeps generated drafts in the open page session and compares texts from different lots using normalized three-word phrase overlap; prior-session drafts can be supplied as JSON. The comparison retains up to 50 prior drafts plus the three current generated variants (53 total); high overlap remains a human-review signal, not an automatic block. Uploaded media is hashed server-side with the existing Photo Intelligence SHA-256 helper; exact duplicates are identified across upload batches in the session and excluded from the gallery. Strong overlap is flagged for human editorial review only. This is a lexical heuristic, not semantic similarity detection or proof of duplicate content; shared project facts can cause false positives and paraphrases can evade detection.
- Editorial and media diagnostics are advisory. The owner decides whether to use the result and performs any Avito placement manually; no system approval workflow, Avito/CRM integration or publication action is introduced by this workstream.
- Real-material evaluation and operator acceptance must follow `docs/NEWBUILD_REAL_MATERIAL_EVALUATION.md`. Until rights-cleared, anonymized agency examples are reviewed, OCR quality and similarity thresholds remain NOT_TESTED and must not be presented as validated.
