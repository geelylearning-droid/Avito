# Reviewed Agent Skills for Avito Content Studio

These are project-local Agent Skills installed under the universal `.agents/skills/` convention. They provide reusable working methods; they are **not application dependencies**, runtime services, or a replacement for existing Content Studio modules.

## Installed skills

| Skill | Intended project use | Guardrail |
|---|---|---|
| `prompt-engineering-patterns` | Authoring and versioning prompts for the existing single listing generator | Do not create a second generator. Do not request or reveal hidden chain-of-thought; use concise rationales, structured outputs, and verifiable checks. |
| `llm-evaluation` | Build a representative real-estate listing evaluation set; compare prompt/model versions and detect regressions | BLEU/ROUGE and generic semantic similarity are not primary sales-copy quality metrics. Use factual grounding, field completeness, category fit, compliance, readability, buyer relevance, and human review. An LLM judge is advisory, not ground truth. |
| `social-evidence-research` | Evidence-based research of buyer questions, objections, and competitor messaging | Respect access controls and rate limits. Search snippets are discovery-only. Do not generalize beyond the inspected sample or treat competitor frequency as effectiveness. |
| `data-quality-frameworks` | Apply completeness, validity, uniqueness, consistency, accuracy, and freshness concepts to passport intake | Adapt concepts to current TypeScript/PostgreSQL contracts. Do not introduce Great Expectations, dbt, Python, or other dependencies without a separate architecture decision. |

## Source and provenance

All four skills were copied from `wshobson/agents` at source commit:

`ec7a90c03fcb6a453bf79e14de611b23d04c1c53`

- Repository: https://github.com/wshobson/agents
- License: MIT; included at `THIRD_PARTY_LICENSES/wshobson-agents-MIT-LICENSE.txt`.
- Upstream files are retained in their skill subdirectories, including referenced Markdown/JSON assets.
- The upstream `prompt-optimization.py` helper was deliberately **not installed**: it depends on NumPy and an assumed client interface, uses simplistic word-overlap scoring, and is not suitable as a production evaluator for real-estate listings.

## Integration rules for this repository

1. Read the relevant `SKILL.md` before doing work in its domain; consult its local references only when needed.
2. These skills are guidance, not authority to change product architecture, platform policy, or security boundaries.
3. Preserve the existing single-generator architecture: `MASTER_PROMPT.md` supplies strategic context; `DESCRIPTION_INTELLIGENCE.md` remains the canonical editorial standard; the versioned runtime prompt remains owned by the application.
4. Property facts must remain grounded in the reviewed passport/PKP and their provenance. A skill cannot authorize inferred property features, stale prices, legal claims, ranking claims, or unsupported marketing promises.
5. Keep evidence, hypotheses, and measured outcomes separate. No claim about Avito ranking or conversion effectiveness without reliable evidence.
6. Do not install dependencies, run scripts from upstream, change runtime prompts, or wire a skill into production automatically. Each such change requires a separate scoped review and acceptance.
7. These skills do not authorize Avito/CRM connections, live listing mutations, bypassing access controls, or any publication action.

## Status

Skills are staged as repository guidance only. Runtime adoption and any application changes require separate review. CI/tests were intentionally not run during the approved quota pause.
