# Avito new-build feed prerequisites

**Status:** implemented as a pure application-level diagnostic; not connected to the UI, persistence, XML serializer or live Avito account.  
**Scope:** one selected LOT in a new-build passport.  
**Purpose:** distinguish prerequisites we can verify from category-specific fields that cannot be evaluated until the exact official Avito schema is pinned.

## Why this is separate from existing preflight

- `publication-preflight.ts` checks a generic Listing/Property/ContentVersion/media package before creating a publish action. It does not read the property passport or Avito's new-build directory.
- `newbuild-copy-acceptance.ts` evaluates copy quality and evidence-backed new-build content. It is not an XML-feed schema validator and its editorial acceptance score is not a platform publication permission.
- `property-inventory-contract.ts` validates source snapshot completeness and agency relationship values, but does not check an Avito category mapping or seller account profile.

Do not duplicate or overload those contracts. This diagnostic is specifically the boundary before a future schema-driven Avito feed mapper.

## Checks currently represented

1. **Selected unit identity:** the exact lot exists and has its stable external inventory key; its building belongs to the passport hierarchy.
2. **Avito new-development directory mapping:** a non-empty Avito directory ID is linked to the exact selected building, or to the exact complex only when a reason for that fallback is explicitly recorded. The developer's building label or apartment key is not an Avito directory ID.
3. **Agency relationship evidence:** an explicit non-UNVERIFIED relationship is linked to the selected passport lot ID and carries the source's external property key, source record, source key, observation time and evidence reference. This checks that evidence is supplied; it does not independently prove a legal mandate or ownership. When the CSV/XLSX intake contract is available in the same branch, its stored lot external key can be cross-checked at the integration boundary.
4. **Seller account profile:** the Avito account profile check confirms that contact name and phone are configured, with a timestamp and evidence reference. The diagnostic stores no personal contact values.
5. **Official category schema snapshot:** source, category path/slug, retrieval time, SHA-256 and a traceable snapshot reference are required before schema mapping begins.
6. **Passport structure:** BLOCKED passport structure blocks schema mapping; review-only items remain visible as warnings.

## Explicit non-claims

- `PREREQUISITES_MET` means only that schema mapping can begin. It does **not** mean an XML feed exists, is valid, is accepted by Avito, or is ready to publish.
- Category-specific required fields, types, enums, conditional dependencies, address rules, price semantics, photo URL reachability, image count/size, stable feed ID lifecycle and deletion behavior remain `NOT_EVALUATED` until the exact current category schema and official checker contract are obtained.
- No field list is guessed from integrator blogs or generic real-estate feeds.
- No data is persisted and no Avito API request or mutation is made.
- A developer-supplied inventory file is not proof of agency ownership, exclusive mandate or authorized-partner status.

## Current acceptance

The pure evaluator returns explicit blockers for missing/mismatched lot identity, directory mapping, relationship evidence, seller contact profile and category schema snapshot. It also returns `publicationReady: false` unconditionally. A complete fixture may reach `PREREQUISITES_MET`, with warnings that category fields and the official XML checker have not yet been evaluated.

## Next implementation gate

After authorized Avito account access exists:
1. obtain the exact category tree and fields for the new-build apartment-sale leaf;
2. pin the sanitized official template/API response with timestamp and hash;
3. resolve the selected complex/building's Avito directory ID from an authoritative account-side source;
4. map each official field to a passport fact or explicit account setting, preserving provenance and scope;
5. generate one synthetic item and validate it with the official checker;
6. only then add deterministic XML serialization and multi-item validation.

No production publication call is part of this package.
