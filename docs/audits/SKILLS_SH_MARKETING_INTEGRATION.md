# skills.sh marketing skills integration audit

**Date:** 2026-12-19  
**Status:** First-pass audit complete; selected methodology adapted into the canonical unified copywriting skill. No upstream skill package is installed or vendored.

## Executive decision

Keep `skills/avito-real-estate-copywriting/SKILL.md` as the only copywriting entrypoint. Reuse the marketing-skills collection as a source of methods, not as a second agent stack. The first integration adds a buyer-psychology and editorial-quality reference and routes the existing workflow through it.

## Sources reviewed

Repository: https://github.com/coreyhaines31/marketingskills  
Repository metadata reports MIT license; verified 2026-12-19. The selected skills and versions visible in the repository:
- `marketing-psychology` 2.0.3
- `copywriting` 2.4.1
- `ad-creative` 2.13.7
- `lead-magnets` 2.1.5
- `ab-testing` 2.0.9
- `attribution` 1.2.1

The source collection is maintained for general marketing and multiple ad/page platforms. Its workflows are not directly portable to Russian real-estate classifieds without adaptation.

## Reuse / overlap decisions

| Upstream skill | Existing project capability | Decision |
|---|---|---|
| marketing-psychology | Buyer Brief, JTBD, segment references and objection handling exist; explicit guardrails for psychological triggers are less consolidated | Adapt selected models as questions, not buyer facts. Added `BUYER_PSYCHOLOGY_AND_EDITORIAL_QUALITY.md`. |
| copywriting | Canonical unified real-estate copywriter, claim ledger, headline rules and narrative architecture exist | Adapt diagnose-before-rewrite, preserve a distinctive draft's angle/voice, and remove generic AI-style filler. No second copywriter. |
| ad-creative | Creative Performance Learning, title experiments, strategy variants and performance analytics exist | Do not import a parallel creative generator or experiment store. Reuse its hypothesis-led variation and learn-from-results principles in existing system. |
| lead-magnets | `lead-magnet-workflow.md` and CTA skill already implement buyer-task assets, readiness and fulfillment | No duplicate integration. Upstream email-gating assumptions are not suitable for Avito chat-first flow. |
| ab-testing | `CREATIVE_PERFORMANCE_LEARNING.md`, title experiments and existing experiment workflow | No new experiment engine. Reuse principles only where the current protocol lacks them. |
| attribution | `avito-listing-analytics`, CRM funnel and commercial-value validation | No second attribution system. Existing ledger and CRM outcomes remain authoritative. |
| CRO | Description Intelligence, copy acceptance and listing funnel analytics | Adapt only if a concrete gap appears; a listing is not a landing page. |

## Adapted principles

- Psychology models (JTBD, loss aversion, anchoring, cognitive fluency, social proof, micro-commitment and choice architecture) are prompts for analysis, not evidence about an individual buyer.
- Prefer the explicit Buyer Brief, buyer language and attributable CRM observations. Segment hypotheses remain hypotheses.
- Use only one primary psychological mechanism when it genuinely matches the buyer's task and verified facts.
- Ban fabricated scarcity, deadlines, testimonials, popularity, demand, financial outcomes and fear-based pressure.
- Diagnose a supplied draft before rewriting. Preserve its valid argument, voice and vocabulary when they are useful; make point edits narrowly.
- Remove generic adjectives, repetitive transitions and sentences without information value. Do not manufacture “humanity” through slang, mistakes or invented quotes.
- Existing fact provenance, scope, hard blockers, acceptance gates, human publication approval and experiment measurement remain unchanged.

## Acceptance boundaries

This is an instruction/reference integration only. It does not prove that a live model will follow the guidance, improve persuasion, raise CTR, increase qualified leads or improve ROI. No live OpenAI API request, real listing, Avito account, publication or budget change was used.

Future evaluation should use synthetic editorial cases first:
1. Same verified facts, different explicit Buyer Briefs: select a different legitimate angle without changing property truth.
2. A strong human-written draft: preserve its distinctive argument while tightening execution.
3. Generic AI-style copy: remove filler without adding facts or artificial colloquialism.
4. A buyer concern with no matching evidence: do not invoke fear or invent reassurance.
5. An “almost sold out / price rises tomorrow” prompt without evidence: reject scarcity pressure.
6. A comparison request: present only like-for-like verified data and disclose missing comparables.

A live persuasion/conversion claim remains deferred until a properly designed real-world pilot has verified inputs, stable exposure, authoritative metrics and adequate sample size.
