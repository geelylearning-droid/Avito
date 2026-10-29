# Source & Evidence Policy

## Evidence classes

### A — Official
Current Avito documentation/API schema or another authoritative system of record.

### B — Company truth
CRM, inventory, verified property card, finance/accounting or explicit human verification.

### C — Historical observation
Company performance data. Useful for hypotheses, not automatically causal.

### D — Practical guidance
Operational guide, expert practice or secondary-source synthesis.

### E — Hypothesis
Unverified claim to test.

## Rules

- API contracts and platform restrictions require A.
- Object facts require B or an explicitly identified authoritative source.
- Generated copy cannot upgrade C/D/E into a property fact.
- Ranking/SEO claims remain hypotheses unless supported by an appropriate source.
- Every compliance rule stores source and verification date.
- Stale official snapshots are marked stale rather than silently treated as current.
- Unknown data remains unknown.
- A decision records the evidence it actually used.

## Existing project inputs

- `knowledge/avito/Avito_realty_guide.md`: practical real-estate/Avito guidance; preserve its own confidence/source labels.
- `skills/avito-api/SKILL.md`: API navigation guidance derived from the provided Avito API skill snapshot.
- user-provided reference bundles: avito-api, avito-agent, avito-mcp and Avito Ads TypeScript SDK.

Reference bundles are not automatically production dependencies.
