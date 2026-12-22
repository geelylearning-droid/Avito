import type { PropertyPassportVersion } from "../../domain/property-passport.js";
import {
  isLeadMagnetBoundToPassportVersion,
  isOperationallyReadyLeadMagnet,
  type ReadyLeadMagnet,
} from "../content/description-intelligence.js";

/**
 * Converts the owner's explicitly selected offer attachment into the one
 * lead magnet used by the exact-lot copy run. The existing passport media
 * registry remains the source of truth; no parallel offer registry is created.
 */
export function readyLeadMagnetsFromPassportVersion(
  version: PropertyPassportVersion,
  selectedLotId: string,
  asOf = new Date().toISOString(),
): ReadyLeadMagnet[] {
  void asOf;
  if (version.status === "SUPERSEDED") return [];
  const selectedLot = version.snapshot.lots.find((lot) => lot.id === selectedLotId);
  if (!selectedLot) return [];
  const artifacts = new Map(version.snapshot.artifacts.map((artifact) => [artifact.id, artifact]));
  const result: ReadyLeadMagnet[] = [];
  const explicitlyPrimaryMediaIds = new Set<string>();

  const kindByMediaKind: Readonly<Record<PropertyPassportVersion["snapshot"]["media"][number]["kind"], ReadyLeadMagnet["kind"]>> = {
    UNIT_PLAN: "FLOOR_PLAN",
    MASTER_PLAN: "FLOOR_PLAN",
    REAL_PHOTO: "OTHER",
    VISUALIZATION: "OTHER",
    CONSTRUCTION_PROGRESS: "OTHER",
    VIDEO: "VIDEO",
    PRESENTATION: "PRESENTATION",
    DOCUMENT: "OTHER",
    OTHER: "OTHER",
  };

  for (const media of version.snapshot.media) {
    const appliesToSelectedLot = media.subjectScope === "COMPLEX"
      ? media.subjectId === version.snapshot.complex.id
      : media.subjectScope === "BUILDING"
        ? media.subjectId === selectedLot.buildingId
        : media.subjectId === selectedLotId;
    if (!appliesToSelectedLot || !media.leadMagnet) continue;
    // Record the owner's explicit selection before readiness checks. If that
    // exact selected asset is unavailable, never fall back to another offer.
    if (media.leadMagnet.primary === true) explicitlyPrimaryMediaIds.add(media.id);
    const summary = media.leadMagnet.deliverableSummary?.trim();
    if (!summary || !media.artifactId) continue;
    const artifact = artifacts.get(media.artifactId);
    if (!artifact) continue;
    const assetLocator = artifact.storageRef ?? artifact.url ?? "artifact:" + artifact.id;
    const asset: ReadyLeadMagnet = {
      kind: media.kind === "DOCUMENT" && /расч[её]т[^.!?\n]{0,40}платеж/i.test((media.displayLabel ?? "") + " " + summary)
        ? "PAYMENT_CALCULATION"
        : media.kind === "OTHER" && /гид[^.!?\n]{0,30}район|инфраструктурн[^.!?\n]{0,20}гайд/i.test((media.displayLabel ?? "") + " " + summary)
          ? "NEIGHBORHOOD_GUIDE"
          : kindByMediaKind[media.kind],
      title: media.displayLabel?.trim() || "Подробная презентация ЖК",
      ready: true,
      approved: true,
      deliverable: true,
      deliverableSummary: summary,
      ...(media.leadMagnet?.sla?.duration ? { deliverySla: "В течение " + media.leadMagnet.sla.duration } : {}),
      operationalEvidence: {
        passportMediaId: media.id,
        passportArtifactId: artifact.id,
        passportVersionId: version.id,
        passportVersion: version.version,
        assetLocator,
        sha256: artifact.sha256,
      },
    };
    if (isOperationallyReadyLeadMagnet(asset, asOf) &&
        isLeadMagnetBoundToPassportVersion(asset, version)) {
      result.push(asset);
    }
  }
  // No implicit selection: only an explicit owner primary flag may enter
  // generation. If that selected asset is unavailable, fail closed rather than
  // falling back to another attached material.
  const scopePriority = (mediaId: string): number => {
    const media = version.snapshot.media.find((item) => item.id === mediaId);
    return media?.subjectScope === "LOT" ? 3 : media?.subjectScope === "BUILDING" ? 2 : 1;
  };
  const primaryMediaIds = [...explicitlyPrimaryMediaIds];
  if (primaryMediaIds.length === 0) return [];
  // Explicit scope inheritance: a lot-level owner selection overrides a
  // building-level selection, which overrides a complex-level default.
  // Ambiguity at the same winning scope is rejected; array order never decides.
  const highestPriority = Math.max(...primaryMediaIds.map(scopePriority));
  const highestPriorityIds = primaryMediaIds.filter((mediaId) => scopePriority(mediaId) === highestPriority);
  if (highestPriorityIds.length !== 1) return [];
  const selectedMediaId = highestPriorityIds[0]!;
  const selected = result.find((asset) =>
    asset.operationalEvidence?.passportMediaId === selectedMediaId);
  return selected ? [selected] : [];
}
