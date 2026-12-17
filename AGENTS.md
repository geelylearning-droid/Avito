# Repository Agent Instructions

These instructions apply to AI coding/research agents working in this repository.

## Automatic skill selection

Do not require the user to name a skill. Before starting a task, identify its domain and read the matching project-local `.agents/skills/<skill-name>/SKILL.md`. Read referenced local files only when relevant. If several domains materially apply, use the smallest relevant set; do not load every skill for every task.

- Prompt design, runtime prompt changes, generation instructions, few-shot examples, or prompt versioning → `prompt-engineering-patterns`.
- Evaluation datasets, quality rubrics, prompt/model comparisons, regression measurement, or LLM evaluation → `llm-evaluation`.
- Public buyer discussions, objections, competitor messaging, market-language evidence, or social listening → `social-evidence-research`.
- Property/complex passport intake, schemas, validation, deduplication, provenance, completeness, or freshness → `data-quality-frameworks`.

## Project architecture takes precedence

Skills are supporting guidance, not authority to change product architecture or security boundaries. Follow the current project architecture, ADRs, roadmap, acceptance contracts, and repository-specific instructions first. If a skill conflicts with them, follow the project contract and document the conflict when material.

## Content Studio invariants

- Preserve the single listing-generation pipeline. Do not create a parallel generator.
- Ground every property claim in the reviewed passport/PKP and traceable evidence. Never invent or infer property facts.
- Keep facts, hypotheses, and measured outcomes separate. Competitor phrase frequency is not proof of effectiveness.
- Treat LLM-as-judge as advisory; retain human review and explicit quality dimensions.
- Respect access controls, platform rules, rate limits, and privacy. No bypasses.
- Do not add dependencies, run upstream scripts, change runtime prompts, connect Avito/CRM, publish listings, or mutate live data without the applicable separate approval.
- Follow the current CI/test quota pause and branch/merge restrictions recorded in the project roadmap.

## Skill maintenance

The skills are repository-local guidance copied from upstream sources. Preserve their provenance and license notices. Review upstream changes before updating; do not blindly sync or install all upstream dependencies.
