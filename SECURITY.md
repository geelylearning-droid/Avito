# Security Policy

Do not publish credentials or security-sensitive production data in issues, commits, pull requests, logs, or documentation.

## Secrets

Real Avito credentials, database passwords, dashboard tokens and other secrets must be stored outside Git. Use `.env.example` only as a template.

## Execution safety

Any functionality capable of changing listings, promotion settings, budgets, or performing paid actions must default to disabled and require explicit review before production use.

If a secret is committed accidentally, treat it as compromised and rotate it immediately; deleting the commit alone is not sufficient.
