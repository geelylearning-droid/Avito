# Buyer Intelligence Evidence Contract

**Version:** 1.0  
**Status:** analytical contract for research and profile synthesis. Persisted runtime fields must be checked against the actual schema before implementation.

## 1. Purpose

This contract separates actual buyer voice from market context, analyst interpretation and ICP/JTBD hypotheses. It prevents public reviews or property features from being converted into fictional personas.

## 2. Evidence classes

| Type | Meaning | Permitted conclusion |
|---|---|---|
| `FIRST_PARTY_OBSERVATION` | Authorized CRM lead, call/chat, interview, viewing feedback, win/loss reason or transaction outcome | Can support project/customer-cohort insights within its sample and collection method |
| `PUBLIC_BUYER_VOICE` | Public review, forum post, resident discussion or buyer question | Can support a sourced qualitative signal; not population prevalence |
| `MARKET_STUDY` | Dated research with disclosed sample/methodology | Can support market-level context within study limits |
| `OWNER_SUPPLIED_RESEARCH` | Owner's documented observation or research | Can inform analysis with explicit owner-supplied provenance |
| `ANALYST_INTERPRETATION` | Reasoned interpretation of one or more evidence items | Must cite its inputs and remain distinguishable from observation |
| `ICP_JTBD_HYPOTHESIS` | Proposed buyer situation/job/criteria to validate | Must be labelled hypothesis until supported by first-party outcomes |

These types are not a single confidence ladder. For example, a market study may be stronger for a broad trend than one CRM conversation, while a CRM record is stronger for the actual customer interaction it records.

## 3. Minimum observation record

Conceptual record (not a promise that these fields are already persisted):

```json
{
  "signalId": "stable-id",
  "signalType": "PUBLIC_BUYER_VOICE",
  "sourceId": "source-id",
  "evidenceId": "evidence-id",
  "verbatim": "short exact quote, if permitted",
  "paraphrase": "optional neutral summary",
  "observedAt": "ISO-8601 or null",
  "publishedAt": "ISO-8601 or null",
  "context": "what the person was discussing",
  "cohort": "known cohort or UNKNOWN",
  "selectionBias": ["self-selected-public-review"],
  "geography": "only when stated or source-supported",
  "projectRelation": "EXACT_PROJECT | AREA_ONLY | MARKET_WIDE | UNKNOWN",
  "privacyStatus": "PERMITTED | REDACTED | EXCLUDED | UNKNOWN",
  "limitations": ["small non-representative sample"]
}
```

Never store unnecessary personal identifiers. Redact names, phone numbers, emails, account handles and other personal data unless there is a specific authorized operational need. Do not copy private CRM/chat content into public output.

## 4. Signal quality checks

For every signal, ask:
- Is the source accessible and permitted?
- Is the quote exact, and is the context preserved?
- Is the date known?
- Does it refer to this ЖК, the wider area, or the market generally?
- Is the author a buyer, resident, broker, employee or unknown?
- What selection bias is present?
- Is this independent evidence or copied/syndicated content?
- Does the signal reveal a stated job, criterion, concern or alternative?
- Is the interpretation supported, or is it speculation?

A missing value is UNKNOWN, not inferred.

## 5. Synthesis rules

### Observed theme
A theme may be described as “appears in these sampled sources” with source count and sample limitations. Do not call it common, dominant or representative without a valid denominator and sampling design.

### JTBD hypothesis
Use a situation-based structure:

“When [observed or explicitly hypothetical situation], I want to [functional progress], so I can [desired outcome].”

Keep functional, emotional and social dimensions separate. Cite evidence for each observed element. Mark invented connective reasoning as analyst interpretation.

### Pain / objection → proof
A buyer concern can only be answered by a separate product fact with its own evidence and scope. If no supporting fact exists, retain it as an unanswered question. Never turn a review into proof that the project solves the reviewer's concern.

### ICP hypothesis
Define around purchase situation, job, criteria, trade-offs and evidence. Do not invent demographic labels. Do not call it the “ideal ICP” without qualified-lead/deal outcomes and a defined cohort.

## 6. Prohibited inferences

Never infer from ЖК, apartment area, price, room count, floor or neighborhood:
- age or family composition;
- income, wealth, affordability or creditworthiness;
- occupation or education;
- urgency or psychological vulnerability;
- investment intent or risk tolerance.

Do not infer a buyer's motive from a click, view, contact or single behaviour unless the person explicitly stated it and the data source supports that statement.

## 7. Reporting format

For each retained hypothesis, report:
- hypothesis statement;
- supporting signal IDs;
- exact-project vs area vs market scope;
- sample size and known cohort;
- observed wording vs analyst interpretation;
- counter-signals;
- selection bias and missing evidence;
- validation needed from first-party leads/interviews/outcomes.

If there is no adequate evidence, say “insufficient buyer evidence” and provide no fabricated persona. Zero hypotheses is a valid result.

## 8. Quality metrics

Where instrumented, measure:
- verbatim fidelity;
- source/locator validity;
- exact-project attribution accuracy;
- duplicate/syndicated signal rate;
- privacy redaction rate;
- hypothesis-to-first-party-validation rate;
- false-positive buyer-theme rate.

Do not invent metric values when no evaluation corpus or instrumentation exists.
