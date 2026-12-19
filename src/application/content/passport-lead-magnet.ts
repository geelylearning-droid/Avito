import type { PropertyPassportVersion } from "../../domain/property-passport.js";
import {
  isLeadMagnetBoundToPassportVersion,
  isOperationallyReadyLeadMagnet,
  type ReadyLeadMagnet,
} from "./description-intelligence.js";

export interface PassportLeadMagnetAttestationInput {
  mediaId: string;
  ownerId: string;
  deliverableSummary: string;
  slaDuration: string;
  slaProcessRef: string;
  validUntil: string;
  approved: boolean;
  confirmedBy: string;
  confirmedAt: string;
}

/**
 * Builds a production lead-magnet only from a real media/artifact pair in the
 * exact immutable APPROVED passport snapshot. Operational promises are explicit
 * operator attestations; client-supplied readiness flags are never accepted.
 */
export function buildPassportLeadMagnetAttestation(
  version: PropertyPassportVersion,
  input: PassportLeadMagnetAttestationInput,
): ReadyLeadMagnet {
  if (version.status !== "APPROVED" || !version.approvedBy || !version.approvedAt) {
    throw new Error("Для лида-магнита нужна утверждённая менеджером версия паспорта.");
  }
  const media = version.snapshot.media.find((item) => item.id === input.mediaId);
  if (!media) throw new Error("Выбранный материал отсутствует в утверждённой версии паспорта.");
  if (!media.artifactId) throw new Error("У материала нет связанного исходного артефакта.");
  if (media.rightsStatus !== "CONFIRMED" || !media.rightsConfirmedBy?.trim() ||
      !media.rightsConfirmedAt || !Number.isFinite(Date.parse(media.rightsConfirmedAt)) ||
      Date.parse(media.rightsConfirmedAt) > Date.parse(input.confirmedAt)) {
    throw new Error("В паспорте отсутствует подтверждённое менеджером решение о правах на материал.");
  }
  const artifact = version.snapshot.artifacts.find((item) => item.id === media.artifactId);
  if (!artifact || artifact.sourceId !== media.sourceId) {
    throw new Error("Исходный артефакт материала не найден в этой версии паспорта.");
  }
  if (!version.snapshot.sources.some((source) => source.id === artifact.sourceId)) {
    throw new Error("Источник материала отсутствует в утверждённой версии паспорта.");
  }
  const kind: ReadyLeadMagnet["kind"] = media.kind === "PRESENTATION"
    ? "PRESENTATION"
    : media.kind === "VIDEO"
      ? "VIDEO"
      : media.kind === "UNIT_PLAN"
        ? "FLOOR_PLAN"
        : "OTHER";
  if (!["PRESENTATION", "VIDEO", "FLOOR_PLAN"].includes(kind)) {
    throw new Error("Этот тип материала пока нельзя использовать как лид-магнит.");
  }
  const ownerId = input.ownerId.trim();
  const summary = input.deliverableSummary.trim();
  const duration = input.slaDuration.trim();
  const processRef = input.slaProcessRef.trim();
  if (!ownerId || ownerId.length > 160 || !summary || summary.length > 500 ||
      !duration || duration.length > 80 || !processRef || processRef.length > 240) {
    throw new Error("Укажите ответственного, готовый результат и подтверждённый процесс доставки.");
  }
  if (input.approved !== true) throw new Error("Менеджер должен явно подтвердить готовность материала к отправке.");
  if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(input.validUntil) ||
      !Number.isFinite(Date.parse(input.validUntil + "T23:59:59.999Z"))) {
    throw new Error("Укажите корректную дату окончания срока действия материала.");
  }
  if (!input.confirmedBy.trim() || !Number.isFinite(Date.parse(input.confirmedAt)) ||
      Date.parse(input.confirmedAt) > Date.now()) {
    throw new Error("Не удалось подтвердить автора и время операционного решения.");
  }
  const asset: ReadyLeadMagnet = {
    kind,
    title: media.displayLabel?.trim() || (kind === "PRESENTATION" ? "Презентация объекта" : kind === "VIDEO" ? "Видео объекта" : "Планировка квартиры"),
    ready: true,
    approved: true,
    deliverable: true,
    deliverySla: "в течение " + duration,
    deliverableSummary: summary,
    operationalEvidence: {
      passportMediaId: media.id,
      passportArtifactId: artifact.id,
      passportVersionId: version.id,
      passportVersion: version.version,
      assetLocator: "artifact:" + artifact.id,
      sha256: artifact.sha256,
      ownerId,
      rightsStatus: media.rightsStatus,
      approvalStatus: "APPROVED",
      approvedBy: input.confirmedBy,
      approvedAt: input.confirmedAt,
      validUntil: input.validUntil + "T23:59:59.999Z",
      deliveryChannels: ["AVITO_CHAT"],
      sla: {
        duration,
        confirmedBy: input.confirmedBy,
        confirmedAt: input.confirmedAt,
        processRef,
      },
    },
  };
  if (!isOperationallyReadyLeadMagnet(asset, input.confirmedAt) ||
      !isLeadMagnetBoundToPassportVersion(asset, version)) {
    throw new Error("Материал не прошёл проверку происхождения, срока действия и доставки.");
  }
  return asset;
}
