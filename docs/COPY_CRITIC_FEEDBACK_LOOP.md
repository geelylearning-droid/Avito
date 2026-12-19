# Copy Critic feedback ledger

## Purpose

Turn operator review of Copy Critic findings into durable, source-linked evidence for improving the existing AI COPYWRITER. The ledger records whether a finding was useful, why the operator accepted or rejected it, and which generated content version it came from.

This is not a second critic, prompt optimizer, experiment engine, or publication gate.

## Operator workflow

1. Generate and save a content version through the existing Content Studio.
2. Review each routed critic finding: source excerpt (when exact), reason, severity, and suggested repair.
3. Choose **accept** or **reject** and enter a rationale of at least eight characters.
4. Enter an operator label. It is explicitly self-reported and is not an authenticated identity assertion.
5. The system appends an immutable feedback record linked to the exact content version.
6. Repeated accepted/rejected patterns can later become a change proposal for one existing skill, prompt, or reference.
7. A human must approve that proposal. An approved source change must include a regression fixture and record the chain: issue pattern → proposed rule change → approval → regression result.

## Record contract

Each record preserves:
- contentVersionId — exact generated version reviewed;
- issueCode, route, severity — original Critic classification;
- excerpt, reason, suggestedAction — the original diagnostic snapshot;
- decision — ACCEPTED or REJECTED;
- rationale — operator explanation;
- reviewerLabel — self-reported label, not identity proof;
- recordedAt — server timestamp.

## Data and safety rules

- Migration 0058_content_critic_feedback.sql adds one append-only table with a restrictive foreign key to content_versions.
- UPDATE and DELETE are rejected by a database trigger. Corrections are additional records, never destructive edits.
- A rejection is useful feedback, not a command to delete a rule. Accepted feedback is not automatically a skill change.
- Never aggregate feedback counts into claims about persuasion, CTR, leads, or conversion.
- Do not use synthetic fixtures as real buyer evidence.
- Do not send feedback to a paid model or external optimizer. No live API call or spend is part of this workflow.
- No feedback decision changes publication readiness or overrides a factual/compliance blocker.

## Next bounded step

After real operator usage is explicitly available, review recurring patterns by issue code and route. Produce a small human-readable change proposal for one source file at a time; do not auto-edit skills or prompts. Every approved proposal must add a regression case and retain a rollback path.

## Repeated-pattern review

The Content Studio read-only summary groups feedback by issue code and route. A pattern is shown only after at least three decisions across at least two distinct content versions. It reports accepted/rejected counts, the latest suggested repair and up to three recent rationales.

Pattern labels are deliberately narrow:
- ACCEPTED_PATTERN_CANDIDATE — accepted decisions outnumber rejected decisions;
- REJECTED_PATTERN_CANDIDATE — rejected decisions outnumber accepted decisions;
- MIXED_REVIEW_REQUIRED — counts are tied.

These labels are triage aids, not truth or quality scores. They do not prove that the critic is correct, that a skill should change, or that a copy pattern converts better. A human must inspect the examples and rationales before proposing any source change. No automatic skill or prompt mutation exists.
