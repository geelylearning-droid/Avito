# Metric CSV import contract

## What is implemented

The application layer now has a deterministic CSV parser and operator-driven column mapper for experiment metric exports.

- UTF-8 only, with optional BOM; maximum 10 MiB and 50,000 data rows.
- Comma, semicolon and tab delimiters; quoted cells, escaped quotes, CRLF and embedded newlines.
- Duplicate/empty headers, malformed quoting, inconsistent row widths, oversized cells and invalid UTF-8 are rejected.
- Required mapping: listing ID, views, contacts, capture timestamp, observation-window start and end. Qualified leads are optional and remain `null` when not supplied.
- Each parsed record receives a stable import-local locator such as `row:2` (CSV record number including the header).
- Counts must be non-negative safe integers; contacts cannot exceed views; qualified leads cannot exceed contacts.
- Timestamps must be ISO 8601 with an explicit timezone. The capture timestamp cannot precede the observation-window end.
- Duplicate listing IDs block the entire preview. Any invalid row blocks the entire mapping result; valid rows are not partially returned for import.
- Potentially sensitive column names (for example phone, email, client name or message) are flagged for operator review. The parser does not copy their values into diagnostics.

## Trust and import boundary

This module only parses and validates. It does not create experiment snapshots, write metric values to the audit ledger, authenticate the exporting platform, or prove that an uploaded artifact came from Avito. A row locator identifies a CSV record in the uploaded byte artifact; it is not a digital signature or source-system attestation.

The next integration step is a server-side preview endpoint that accepts an existing artifact ID and column mapping, reparses the stored bytes, and returns only headers, a small masked preview, validation issues and row locators. A later explicit confirmation step may create snapshots only after the operator reviews the mapping and the exact experiment/listing/version association. No automatic import or experiment evaluation should occur on upload.

## Privacy

Upload metric-only exports. Do not upload names, phone numbers, email addresses, message text, credentials, or other personal/sensitive data. Sensitive header detection is a warning, not a substitute for removing personal data before upload. Existing artifact storage has no automated retention/purge policy; review retention before deployment.
