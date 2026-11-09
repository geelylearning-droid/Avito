# Property Passport Intelligence

## Purpose

The next Content Studio workflow is **property passport → verified fact card → complete listing draft**. This module is the first conservative extraction layer. It does not replace the existing copywriter or content quality diagnostics.

## Current implementation slice

`src/application/content/property-passport.ts` accepts text that has already been extracted from a property document and recognizes only explicit labelled rows such as:

- `Комнат: 2`
- `Общая площадь: 61,4 м²`
- `Этаж: 7`
- `Этажей в доме: 17`
- `Цена: 12 500 000 руб.`
- `Город: Казань`

Every extracted fact retains the source filename, line number and original source line. Repeated values are retained as multiple sources. If repeated values disagree, the fact becomes `CONFLICTING`; the parser never chooses one silently.

The parser reports suggested missing fields (rooms, area and price), but missing values are not fabricated. Text that does not match a known explicit label is not interpreted as a property fact.

## Trust boundary

All output facts are `EXTRACTED_UNCONFIRMED`, not verified. The employee must confirm extracted facts before they are converted into the existing `VerifiedPropertyFact` input for listing generation. Conflicting facts must be resolved first. No AI-extracted value may be assigned operator provenance automatically.

## Not included yet

- PDF/DOCX file upload and document text extraction.
- Scanned documents and OCR.
- Page-level citations for PDF/DOCX or table extraction.
- Persistent passport records and immutable document version history.
- Employee confirmation UI and one-click handoff into `POST /api/draft`.
- Full listing package output and explicit READY / NEEDS_CLARIFICATION / BLOCKED gate.

These are the next integration slices. This module intentionally does not claim that a user can upload a PDF/DOCX yet.

## Safety and product rules

- “Паспорт объекта” means a property-information document, never a person's identity/passport document.
- Do not upload personal identity documents, tenant/owner IDs, phone numbers, bank details or access credentials.
- Unsupported or ambiguous facts must remain missing/unconfirmed.
- The existing listing generator remains the single generation engine; no parallel copywriter is introduced.
- No Avito publishing, CRM connection or platform account mutation is part of this work.
