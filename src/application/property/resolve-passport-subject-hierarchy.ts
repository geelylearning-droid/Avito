import type { PropertyPassportDraft, BuildingPassportSubject, LotPassportSubject } from "../../domain/property-passport.js";
import type { StructuredPageExtraction } from "../../integrations/property-collector/structured-page-extractor.js";

export interface PassportSubjectHierarchy {
  buildings: BuildingPassportSubject[];
  lots: LotPassportSubject[];
  sourceEntitySubjects: ReadonlyMap<string, { scope: "BUILDING" | "LOT"; subjectId: string }>;
}

/**
 * Creates passport subjects only from explicit, uniquely-resolved JSON-LD parent-child links.
 * Ambiguous identities, duplicate parents, unsupported levels and unnumbered units are ignored.
 */
export function resolvePassportSubjectHierarchy(
  extraction: Pick<StructuredPageExtraction, "subjectEntities" | "subjectRelations">,
  complex: Pick<PropertyPassportDraft["complex"], "id" | "name">,
  createId: () => string,
): PassportSubjectHierarchy {
  const empty: PassportSubjectHierarchy = { buildings: [], lots: [], sourceEntitySubjects: new Map() };
  const normalize = (value: string): string => value.normalize("NFKC")
    .toLocaleLowerCase("ru-RU")
    .replace(/[«»„“”"']/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const complexEntities = extraction.subjectEntities.filter((entity) =>
    entity.scope === "COMPLEX" && normalize(entity.name) === normalize(complex.name));
  if (complexEntities.length !== 1) return empty;
  const complexEntityId = complexEntities[0]!.id;

  const buildingEntities = extraction.subjectEntities.filter((entity) =>
    entity.scope === "BUILDING" &&
    extraction.subjectRelations.some((relation) =>
      relation.parentEntityId === complexEntityId && relation.childEntityId === entity.id));
  const buildings: BuildingPassportSubject[] = [];
  const sourceEntitySubjects = new Map<string, { scope: "BUILDING" | "LOT"; subjectId: string }>();
  const buildingNameCounts = new Map<string, number>();
  for (const entity of buildingEntities) {
    const key = normalize(entity.name);
    buildingNameCounts.set(key, (buildingNameCounts.get(key) ?? 0) + 1);
  }
  for (const entity of buildingEntities) {
    const parents = extraction.subjectRelations.filter((relation) => relation.childEntityId === entity.id);
    const normalizedName = normalize(entity.name);
    if (parents.length !== 1 || parents[0]!.parentEntityId !== complexEntityId ||
        !normalizedName || buildingNameCounts.get(normalizedName) !== 1) continue;
    const id = createId();
    buildings.push({ id, complexId: complex.id, name: entity.name });
    sourceEntitySubjects.set(entity.id, { scope: "BUILDING", subjectId: id });
  }

  const lotCandidates = extraction.subjectEntities.flatMap((entity) => {
    if (entity.scope !== "LOT" || !entity.reference) return [];
    const parents = extraction.subjectRelations.filter((relation) => relation.childEntityId === entity.id);
    if (parents.length !== 1) return [];
    const parent = sourceEntitySubjects.get(parents[0]!.parentEntityId);
    if (!parent || parent.scope !== "BUILDING") return [];
    return [{ entity, buildingId: parent.subjectId, reference: entity.reference.trim() }];
  });
  const lotGroups = new Map<string, typeof lotCandidates>();
  for (const candidate of lotCandidates) {
    const key = candidate.buildingId + "|" + normalize(candidate.reference);
    const group = lotGroups.get(key) ?? [];
    group.push(candidate);
    lotGroups.set(key, group);
  }
  const lots: LotPassportSubject[] = [];
  for (const candidates of lotGroups.values()) {
    if (candidates.length !== 1) continue;
    const candidate = candidates[0]!;
    if (!candidate.reference || candidate.reference.length > 80) continue;
    const id = createId();
    lots.push({ id, buildingId: candidate.buildingId, unitReference: candidate.reference });
    sourceEntitySubjects.set(candidate.entity.id, { scope: "LOT", subjectId: id });
  }
  return { buildings, lots, sourceEntitySubjects };
}
