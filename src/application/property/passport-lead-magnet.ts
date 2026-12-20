import type { PropertyPassportVersion } from "../../domain/property-passport.js";
import {
  isLeadMagnetBoundToPassportVersion,
  isOperationallyReadyLeadMagnet,
  type ReadyLeadMagnet,
} from "../content/description-intelligence.js";

/**
 * Converts a presentation explicitly attached by the owner to the exact
 * immutable passport snapshot. The attachment and buyer-benefit summary are
 * sufficient; no separate manager approval or delivery SLA is required.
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

  for (const media of version.snapshot.media) {
    const appliesToSelectedLot = media.subjectScope === "COMPLEX"
      ? media.subjectId === version.snapshot.complex.id
      : media.subjectScope === "BUILDING"
        ? media.subjectId === selectedLot.buildingId
        : media.subjectId === selectedLotId;
    const summary = media.leadMagnet?.deliverableSummary?.trim();
    if (media.kind !== "PRESENTATION" || !appliesToSelectedLot || !summary || !media.artifactId) continue;
    const artifact = artifacts.get(media.artifactId);
    if (!artifact) continue;
    const assetLocator = artifact.storageRef ?? artifact.url ?? "artifact:" + artifact.id;
    const asset: ReadyLeadMagnet = {
      kind: "PRESENTATION",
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
  // Prefer the most specific applicable presentation: LOT, then BUILDING, then COMPLEX.
  const scopePriority = (asset: ReadyLeadMagnet): number => {
    const mediaId = asset.operationalEvidence?.passportMediaId;
    const media = version.snapshot.media.find((item) => item.id === mediaId);
    return media?.subjectScope === "LOT" ? 3 : media?.subjectScope === "BUILDING" ? 2 : 1;
  };
  return result.sort((left, right) =>
    scopePriority(right) - scopePriority(left) ||
    left.title.localeCompare(right.title, "ru") ||
    (left.operationalEvidence?.passportMediaId ?? "").localeCompare(right.operationalEvidence?.passportMediaId ?? ""));
}
