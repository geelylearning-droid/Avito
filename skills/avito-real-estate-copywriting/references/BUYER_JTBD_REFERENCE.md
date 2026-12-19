# Buyer JTBD reference for residential real-estate copywriting

**Role:** subordinate research reference for the unified `avito-real-estate-copywriting` workflow. It does not replace the Buyer Brief, property passport, claim ledger or publication gates.

## 1. Buyer context: ICP as a qualification lens, not a persona classifier

Use the existing Buyer Brief contract; do not create a second ICP record, score, segment database or parallel evidence-status system. The current `BuyerBriefInput` already has fields for situation, trigger, primary goal, financial context, decision progress, hard requirements, preferences, decision criteria, concerns, alternatives, reported statements, observed actions, inferences, hypotheses, evidence source and capture date.

Use five lenses when relevant:

1. **Ability and purchase path:** own funds, mortgage/program route, sale of an existing home, trade-in or a combination. Ask only for information needed to establish feasible options; do not infer income, creditworthiness or affordability.
2. **Trigger and timing:** what changed, why the search started, and when a decision is realistically needed.
3. **Job to be done:** the progress the buyer wants in the current situation.
4. **Barriers and risk:** payment uncertainty, renovation, delivery timing, developer/build quality, transport, resale or transaction concerns.
5. **Decision behaviour:** what has already been researched, which alternatives are compared, who participates in the decision, and what next step is acceptable.

Treat these as prompts, not mandatory interrogation fields. Record unknowns as unknown; avoid collecting sensitive or unnecessary personal details. Ask about decision participants directly rather than assuming roles from gender, age or family status.

### Evidence separation in the existing Buyer Brief

Keep four knowledge classes separate using the existing fields; do not add another enum or map them to property-passport fact statuses:

- **Reported:** the buyer's own words and stated goals → `reportedStatements`, plus relevant `situation`, `trigger`, `primaryGoal`, `concerns`.
- **Observed:** actions actually taken (viewed a property, requested documents, compared alternatives, made an offer) → `observedActions` and `decisionProgress`.
- **Inferred:** a manager's interpretation of reported/observed evidence → `inferences`; state its basis.
- **Hypothesis:** an unverified explanation or segment idea → `hypotheses`; never present it as a buyer fact.

Record `evidenceSource` and `evidenceCapturedAt` where available. A segment research document is evidence of a hypothesis, not proof about an individual buyer. Buyer evidence never becomes a property fact and cannot override passport provenance, scope, freshness or publication gates.

## 2. Initial scenario library for high-consideration purchases

Use these as neutral starting hypotheses, not demographic personas or fixed Voronezh market shares:

- **Capital placement:** the buyer is evaluating how to use available capital; clarify intended use, holding horizon, acceptable risk and what evidence they require.
- **Housing upgrade:** the current home no longer fits; clarify the specific shortcoming, sale/chain dependencies, required changes and timing.
- **Quality-of-life / time-saving purchase:** the buyer is comparing location, layout, building systems, parking and daily convenience; clarify which trade-offs matter.
- **Relocation / return to the city:** the buyer needs to understand unfamiliar districts and daily routes; clarify destination points, local knowledge gaps and practical constraints.

The supplied Voronezh research also suggests hypotheses around finished vs shell/white-box fit, right/left-bank preference, traffic, primary-vs-secondary comparison, parking, courtyard environment and developer trust. These are useful Buyer Brief questions and research topics. They are not facts about every Voronezh buyer or every ЖК. Do not copy the research's age, occupation, income, segment-share, cycle-time or market-statistic claims into a listing or use them to classify a lead unless independently validated and relevant.

## 3. Customer discovery: Mom Test and JTBD switch interviews

When validating a buyer hypothesis, ask about concrete past behaviour rather than hypothetical preferences or compliments:

- Start from the last real purchase/search episode and reconstruct its timeline.
- Ask what triggered the search, what alternatives were considered, what the buyer actually did, what nearly stopped the decision and what evidence changed their mind.
- Explore Push (pressure from the current situation), Pull (attraction of the alternative), Anxiety (perceived risk) and Habit (reasons to delay or stay put).
- Ask for examples, documents or actions where appropriate; do not lead the respondent toward the answer you want.
- Separate direct quotes, observed behaviour, manager interpretation and hypothesis in notes.
- Obtain consent before recording; minimise personal data and restrict access to raw interview material.

A practical exploratory starting point may be 8–10 recent relevant interviews and a review of 20–30 recent CRM records, but these are not statistical thresholds, representative samples or guaranteed saturation. Select respondents for relevance and recency, document selection bias and missing data, look for contradictory cases, and validate themes against real actions (viewing, document request, reservation, offer or purchase) rather than stated enthusiasm alone.

## 4. Local market intelligence: evidence before use

For any regional market claim (price per square metre, deal volume, mortgage rule, share of finish types, district traffic, buyer-segment share or forecast), preserve the source, publication date, geography, definition, observation period and verification status. Prefer primary official sources for legal/program terms and reproducible market datasets for market statistics. Distinguish asking prices from transaction prices and citywide averages from a specific district, ЖК or lot.

Until independently verified, label the claim as a research hypothesis and use it only to guide questions or further research. Never turn a market hypothesis into a public listing claim, forecast, guaranteed liquidity/return, "below-market" assertion or reason to reject a lead.

## 1. Define the job, not a demographic persona

JTBD describes progress a person seeks in a concrete situation. Use:

`When [situation], I want [progress/action], so I can [desired outcome].`

A useful job statement includes:
- the triggering situation;
- the practical progress sought;
- the outcome the buyer values;
- the main uncertainty or obstacle.

Do not infer a person's motives from age, family status, one click or a property attribute. Do not use sensitive traits or stereotypes for targeting. The operator's Buyer Brief and the buyer's own words outrank segment templates.

## 2. Four forces to examine

- **Push:** what makes the current situation difficult (for example, lack of space, rent, commute or renovation burden).
- **Pull:** what attracts the buyer to the proposed solution (layout, location, courtyard, parking, delivery status).
- **Anxiety:** what makes the decision feel risky (payment, price, developer, delivery date, legal/transaction uncertainty).
- **Habit:** what keeps the buyer in the current situation or delays action (waiting, comparing, needing to sell an existing home).

For each force, distinguish the buyer's reported concern from the copywriter's hypothesis. Use only property facts and current terms to answer it.

## 3. Initial scenario library — hypotheses, not audience facts

The submitted Voronezh new-build research suggests these useful starting scenarios:
- first home / moving out of rent;
- family needs more space;
- upgrade from resale / trade-in chain;
- comfort, privacy or building-format preference;
- investment or rental-purchase evaluation;
- relocation to the city / housing for a student.

These are prompts for research, not proven market segments, exhaustive personas or evidence that a specific ЖК serves them. The source's examples involving school proximity, payment-versus-rent, mortgage rates, trade-in, investment return, online transaction or building characteristics must be used only when the exact lot/project facts and current written terms support them.

Do not copy the source's mortgage rates, loan limits, terms, payment examples, market statistics or demand claims into ads. The source draft does not attach direct primary-source URLs for all such figures. Re-check current bank/program and official market sources at the time of use.

## 4. Translate a job into a listing angle

Use this chain:

1. **Situation:** what is happening for the buyer?
2. **Job:** what progress do they want?
3. **Barrier:** what is the main concern?
4. **Proof:** which VERIFIED / OPERATOR_CONFIRMED fact with correct scope addresses it?
5. **Message:** one headline/first-screen angle that identifies the real object.
6. **Next step:** one available, policy-compliant action or useful deliverable.

If the job is plausible but unconfirmed, label it as a hypothesis. If there is no supporting fact, do not invent a benefit; ask the manager or choose another angle.

One listing version should have one primary job. The same LOT may support several distinct creative hypotheses, but each variant must be clearly versioned and tested; do not combine all segments into one overloaded message.

## 5. Validate with actual buyer evidence

Use:
- interviews with recent buyers: trigger, alternatives, fears, decision criteria and what nearly stopped the purchase;
- CRM lead and deal records: stated task, source, property type, financing, objections, outcome and reason lost;
- chat/call questions and viewing feedback, with appropriate privacy controls;
- controlled or carefully matched creative tests.

The source research proposes 8–10 interviews and review of 20–30 recent CRM records. Treat these as exploratory starting samples, not statistically representative thresholds or a guarantee of saturation. Record sample selection, missing data and contradictory responses.

Keep raw buyer statements separate from AI-generated interpretation. A repeated phrase can inspire copy, but it does not prove conversion lift. Do not turn a hypothesis into a reusable rule until evidence is replicated and scoped.

## 6. Reporting

For each creative decision, record:
- primary job and evidence source;
- whether it is reported, inferred or hypothesized;
- main anxiety and fact used to address it;
- exact content version and platform field;
- metric window, denominator and data coverage;
- evidence level: observation, matched association or controlled experiment.

Reuse the existing Buyer Brief, title experiment workflow, conversion intelligence and Creative Performance Learning architecture. Do not create a parallel JTBD database, copy score or experimentation engine.
