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
  // An explicit owner selection wins. Legacy snapshots without a primary flag
  // retain the established scope fallback so existing passports remain readable.
  const scopePriority = (asset: ReadyLeadMagnet): number => {
    const mediaId = asset.operationalEvidence?.passportMediaId;
    const media = version.snapshot.media.find((item) => item.id === mediaId);
    return media?.subjectScope === "LOT" ? 3 : media?.subjectScope === "BUILDING" ? 2 : 1;
  };
  const explicitSelectedMediaId = [...explicitlyPrimaryMediaIds].sort((leftId, rightId) => {
    const priority = (mediaId: string): number => {
      const media = version.snapshot.media.find((item) => item.id === mediaId);
      return media?.subjectScope === "LOT" ? 3 : media?.subjectScope === "BUILDING" ? 2 : 1;
    };
    return priority(rightId) - priority(leftId) || leftId.localeCompare(rightId);
  })[0];
  if (explicitSelectedMediaId) {
    const selected = result.find((asset) =>
      asset.operationalEvidence?.passportMediaId === explicitSelectedMediaId,
    );
    return selected ? [selected] : [];
  }
  const candidates = result.filter((asset) => {
    const media = version.snapshot.media.find((item) =>
      item.id === asset.operationalEvidence?.passportMediaId,
    );
    return media?.leadMagnet?.primary !== false;
  });
  const selected = candidates.sort((left, right) =>
    scopePriority(right) - scopePriority(left) ||
    left.title.localeCompare(right.title, "ru") ||
    (left.operationalEvidence?.passportMediaId ?? "").localeCompare(right.operationalEvidence?.passportMediaId ?? ""));
  return selected.slice(0, 1);
}
