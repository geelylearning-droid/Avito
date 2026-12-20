import type { PropertyPassportVersion } from "../../domain/property-passport.js";
import {
  isLeadMagnetBoundToPassportVersion,
  isOperationallyReadyLeadMagnet,
  type ReadyLeadMagnet,
} from "../content/description-intelligence.js";

/**
 * Converts operator-attested media already stored in the exact immutable
 * passport snapshot into the existing ReadyLeadMagnet contract. DRAFT and
 * SUPERSEDED snapshots can never supply an operational lead magnet.
 */
export function readyLeadMagnetsFromPassportVersion(
  version: PropertyPassportVersion,
  selectedLotId: string,
  asOf = new Date().toISOString(),
): ReadyLeadMagnet[] {
  if (version.status !== "APPROVED" || !version.approvedBy?.trim() ||
      !version.approvedAt || !Number.isFinite(Date.parse(version.approvedAt)) ||
      Date.parse(version.approvedAt) > Date.parse(asOf)) return [];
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
    if (media.kind !== "PRESENTATION" || !appliesToSelectedLot || media.rightsStatus !== "CONFIRMED" ||
        !media.rightsConfirmedBy?.trim() || !media.rightsConfirmedAt ||
        !Number.isFinite(Date.parse(media.rightsConfirmedAt)) ||
        Date.parse(media.rightsConfirmedAt) > Date.parse(asOf)) continue;
    const attestation = media.leadMagnet;
    if (!attestation || !media.artifactId) continue;
    const artifact = artifacts.get(media.artifactId);
    if (!artifact) continue;
    const assetLocator = artifact.storageRef ?? artifact.url ?? "artifact:" + artifact.id;
    const kind: ReadyLeadMagnet["kind"] =
      media.kind === "PRESENTATION" ? "PRESENTATION" :
      media.kind === "VIDEO" ? "VIDEO" :
      media.kind === "UNIT_PLAN" ? "FLOOR_PLAN" : "OTHER";
    const asset: ReadyLeadMagnet = {
      kind,
      title: media.displayLabel?.trim() || "Материал для покупателя",
      ready: true,
      approved: attestation.approvalStatus === "APPROVED",
      deliverable: true,
      deliverySla: "В течение " + attestation.sla.duration,
      deliverableSummary: attestation.deliverableSummary,
      operationalEvidence: {
        passportMediaId: media.id,
        passportArtifactId: artifact.id,
        passportVersionId: version.id,
        passportVersion: version.version,
        assetLocator,
        sha256: artifact.sha256,
        ownerId: attestation.ownerId,
        rightsStatus: media.rightsStatus,
        approvalStatus: attestation.approvalStatus,
        approvedBy: attestation.approvedBy,
        approvedAt: attestation.approvedAt,
        validUntil: attestation.validUntil,
        deliveryChannels: attestation.deliveryChannels,
        sla: {
          duration: attestation.sla.duration,
          confirmedBy: attestation.sla.confirmedBy,
          confirmedAt: attestation.sla.confirmedAt,
          processRef: attestation.sla.processRef,
        },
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
