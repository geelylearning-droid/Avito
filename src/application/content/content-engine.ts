import { randomUUID } from "node:crypto";
import type { ContentVersion, Property, Provenance, UUID } from "../../domain/model.js";

export interface VerifiedPropertyFact {
  key: string;
  value: string | number;
  provenance: Provenance;
  /** Explicit recheck timestamp for volatile offer facts; not inferred from verifiedAt. */
  checkedAt?: string;
  checkedBy?: string;
  checkEvidenceReference?: string;
}

export interface ContentDraftInput {
  property: Property;
  listingId?: UUID;
  facts: readonly VerifiedPropertyFact[];
  audience?: string;
  maxTitleLength?: number;
}

export interface ContentDraft {
  content: ContentVersion;
  usedFactKeys: string[];
}

function factMap(facts: readonly VerifiedPropertyFact[]): Map<string, VerifiedPropertyFact> {
  return new Map(facts.map((fact) => [fact.key, fact]));
}

function usableFact(fact: VerifiedPropertyFact | undefined): fact is VerifiedPropertyFact {
  return !!fact && fact.provenance.source !== "ai" && (fact.provenance.source !== "derived" || !!fact.provenance.verifiedAt);
}

function text(value: string | number): string {
  return String(value).trim();
}

export function buildDeterministicDraft(input: ContentDraftInput): ContentDraft {
  const facts = factMap(input.facts);
  const maxTitle = input.maxTitleLength;
  const rooms = facts.get("rooms");
  const area = facts.get("areaM2");
  const complex = facts.get("complex");
  const floor = facts.get("floor");
  const floorsTotal = facts.get("floorsTotal");
  const address = facts.get("address");

  const titleParts: string[] = [];
  if (usableFact(rooms)) titleParts.push(`${text(rooms.value)}-комн. квартира`);
  else titleParts.push("Квартира");
  if (usableFact(area)) titleParts.push(`${text(area.value)} м²`);
  if (usableFact(floor) && usableFact(floorsTotal)) titleParts.push(`${text(floor.value)}/${text(floorsTotal.value)} эт.`);
  if (usableFact(complex)) titleParts.push(text(complex.value));

  const areaPart = usableFact(area) ? `${text(area.value)} м²` : undefined;
  const floorPart = usableFact(floor) && usableFact(floorsTotal) ? `${text(floor.value)}/${text(floorsTotal.value)} эт.` : undefined;
  const complexPart = usableFact(complex) ? text(complex.value) : undefined;
  const candidates = [
    titleParts.join(", "),
    [titleParts[0], areaPart, floorPart].filter((part): part is string => !!part).join(", "),
    [titleParts[0], areaPart].filter((part): part is string => !!part).join(", "),
    [titleParts[0], complexPart].filter((part): part is string => !!part).join(", "),
    titleParts[0]!,
  ].filter((candidate, index, all) => candidate.length > 0 && all.indexOf(candidate) === index);

  const fittingTitles = maxTitle === undefined
    ? candidates
    : candidates.filter((candidate) => candidate.length <= maxTitle);
  if (fittingTitles.length === 0 && maxTitle !== undefined) {
    throw new Error(`maxTitleLength ${maxTitle} is too short for a valid listing title`);
  }
  const title = fittingTitles.reduce((best, candidate) => candidate.length > best.length ? candidate : best);

  const lines: string[] = [];
  const differentiatorKeys = ["view", "layout", "renovation", "transport", "complex", ...Array.from({ length: 20 }, (_, i) => "feature" + (i + 1)), ...Array.from({ length: 20 }, (_, i) => "transport" + (i + 1))];
  const differentiator = differentiatorKeys.map((key) => facts.get(key)).find(usableFact);
  if (differentiator) {
    const labels: Record<string, string> = {
      view: "Вид", layout: "Планировка", renovation: "Отделка", transport: "Транспорт",
      complex: "Жилой комплекс",
    };
    const label = labels[differentiator.key] ?? (differentiator.key.startsWith("transport") ? "Транспорт" : "Особенность");
    lines.push(`${label}: ${text(differentiator.value)}.`);
  }
  if (usableFact(area)) lines.push(`Площадь: ${text(area.value)} м².`);
  if (usableFact(floor) && usableFact(floorsTotal)) {
    lines.push(`Этаж: ${text(floor.value)} из ${text(floorsTotal.value)}.`);
  }
  if (usableFact(complex) && differentiator?.key !== "complex") lines.push(`Жилой комплекс: ${text(complex.value)}.`);
  if (usableFact(address)) lines.push(`Адрес: ${text(address.value)}.`);

  const used = [...new Set([rooms, area, complex, floor, floorsTotal, address, differentiator]
    .filter(usableFact)
    .map((fact) => fact.key))];

  return {
    content: {
      id: randomUUID(),
      propertyId: input.property.id,
      ...(input.listingId ? { listingId: input.listingId } : {}),
      title,
      description: lines.join("\n"),
      ...(input.audience ? { audience: input.audience } : {}),
      sellingPoints: [],
      claims: input.facts
        .filter((fact) => used.includes(fact.key))
        .map((fact) => ({ claim: `${fact.key}=${text(fact.value)}`, provenance: fact.provenance })),
      complianceStatus: "PENDING",
      createdAt: new Date().toISOString(),
    },
    usedFactKeys: used,
  };
}
