# Copywriter feedback-to-source workflow

**Status:** implemented as a human-approved editorial improvement process.  
**Scope:** AI COPYWRITER, Copy Critic, Description Intelligence and their skills/references.  
**Does not authorize:** live API calls, automatic prompt mutation, publication, or treating synthetic scores as market evidence.

## Purpose

A critique should not end at a score or a list of defects. Every actionable finding must point to the existing stage that can fix it. Repeated, human-confirmed defects may then produce a controlled change to the relevant prompt, skill, reference or deterministic validator.

The workflow has two distinct loops:

1. **Copy repair loop:** issue → owning stage → human-approved correction to this draft.
2. **System learning loop:** repeated issue evidence → change proposal → approved source change → regression fixture → measured software behavior.

The second loop is never automatic.

## 1. Issue routing contract

The Copy Critic returns each issue with:
- `code` — stable machine-readable finding identifier;
- `severity` — INFO / REVIEW / BLOCK, preserving the existing gate;
- `message` — explanation of the finding;
- `repairStage` — one owning stage;
- `recommendedAction` — specific next step.

Current stages:

| Stage | Route findings here | Owner / action |
|---|---|---|
| `FACTS_AND_PROVENANCE` | Unsupported, conflicting, unverified or unmatched claims | Passport / evidence / claim ledger; verify, remove or ask for evidence |
| `BUYER_STRATEGY` | Missing or ungrounded hook; Buyer Brief mismatch | Buyer Brief and Strategy Map; choose a supported need and argument |
| `OFFER_AND_CTA` | Missing, generic or multiple CTA; unavailable lead magnet | Approved asset registry and CTA; one real deliverable/action |
| `STRUCTURE` | Repeated characteristics, excessive sentence/paragraph length | Description structure; remove repetition and reorder arguments |
| `LANGUAGE` | Filler, empty adjectives, stuffing, hype and mechanical repetition | Human-style editing; preserve useful author voice |
| `COMPLIANCE` | Contact, URL, title-format and platform constraints | Listing validation; correct prohibited or misplaced content |
| `HUMAN_REVIEW` | Unknown/unmapped issue | Do not guess a repair stage; editor classifies the issue first |

Routing is advisory. It must not weaken BLOCK, turn a BLOCK into REVIEW, or bypass a publication gate. Unknown codes intentionally fall back to `HUMAN_REVIEW`.

## 2. Feedback record

When a human reviewer wants to improve the system rather than only repair one draft, record:

| Field | Required content |
|---|---|
| Finding | Stable issue code and exact excerpt |
| Context | Synthetic fixture or real reviewed listing; never mix the two |
| Input snapshot | Relevant Buyer Brief, Strategy Map and allowed fact keys |
| Evidence | Why this is a defect; source/fact reference where relevant |
| Route | Current `repairStage` and whether it was correct |
| Correction | Exact human-approved replacement or expected behavior |
| Root cause | Fact intake / buyer strategy / prompt instruction / structure / language / validator / UI |
| Proposed source | Exact skill, reference, prompt adapter, validator or UI file |
| Recurrence | Number of independent reviewed cases and denominator |
| Decision | ACCEPT / REJECT / DEFER, reviewer and rationale |
| Regression | Test/fixture ID that will prevent recurrence |
| Outcome | CI result and, only when real measured evidence exists, experiment result |

Do not store sensitive customer data or unredacted personal identifiers in fixtures. Real customer language may be used only with appropriate permission, minimization and source governance.

## 3. Promotion rules

### One-off draft correction
Fix the current draft only. Do not edit a skill or prompt because of one subjective preference.

### Repeated editorial pattern
For a non-critical pattern, normally require at least **three independent human-reviewed examples** before proposing a shared instruction change. The examples must not be copies of the same listing or repeated variants from one generation call.

A single confirmed critical factual/compliance failure can justify an immediate guardrail proposal; record why it is critical and add a regression before merging.

### Synthetic-only phase
Synthetic fixtures can establish deterministic software behavior and expose prompt-contract gaps. They cannot establish buyer language, segment prevalence, persuasiveness, CTR, leads or conversion. Never count fabricated fixture copy as customer evidence.

### Change approval
- Propose a narrowly scoped change to one owning source.
- Explain the observed failure, intended behavior and risk of false positives.
- Add a deterministic regression or a human-reviewed golden case.
- Preserve existing source authority, provenance, scope, buyer-priority and publication gates.
- Human approves the change before merge.
- Keep a before/after record; do not silently rewrite multiple skills.

## 4. Evaluation discipline

- Keep hard blockers independent from editorial quality scores.
- Do not optimize the system against a single aggregate score.
- Do not let a prompt optimizer change SOURCE_POLICY, provenance, scope, privacy, safety or publication approval.
- Synthetic regression proves only fixture behavior.
- Real A/B conclusions require verified exposure, cohort, outcome and maturity evidence under the existing experiment contracts.
- If the evaluator is uncertain or the issue has no clear owner, return it for human review rather than inventing a repair.

## 5. Current implementation boundary

The existing Copy Critic now routes findings into the stages above and Content Studio displays the stage and recommended next action beside each issue. This is the first operational feedback loop; it does not yet create a durable event store or automatically promote repeated findings into skills.

A durable feedback registry is intentionally deferred until the existing experiment/learning registry can own the records without creating another database or parallel storage layer.
