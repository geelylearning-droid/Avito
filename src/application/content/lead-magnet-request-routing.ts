import type { PropertyPassportVersion } from "../../domain/property-passport.js";
import {
  isLeadMagnetBoundToPassportVersion,
  isOperationallyReadyLeadMagnet,
  type ReadyLeadMagnet,
} from "./description-intelligence.js";

export type LeadMagnetRequestCode = "РАСЧЕТ" | "ПЛАН" | "СРАВНЕНИЕ";
export type LeadMagnetRequestKind = "PAYMENT_CALCULATION" | "FLOOR_PLAN" | "COMPARISON";

export interface LeadMagnetRequestCandidate {
  asset: ReadyLeadMagnet;
  passportVersion?: PropertyPassportVersion;
}

export type LeadMagnetRequestResolution =
  | { status: "NO_CODE_WORD"; codeWords: [] }
  | { status: "AMBIGUOUS_INTENT"; codeWords: LeadMagnetRequestCode[] }
  | { status: "NO_MATCHING_ASSET"; codeWords: [LeadMagnetRequestCode]; expectedKind: LeadMagnetRequestKind }
  | { status: "ASSET_BLOCKED"; codeWords: [LeadMagnetRequestCode]; reason: "NOT_OPERATIONALLY_READY" | "NOT_BOUND_TO_APPROVED_PASSPORT" }
  | { status: "AMBIGUOUS_ASSET"; codeWords: [LeadMagnetRequestCode]; matchingAssetCount: number }
  | { status: "READY_FOR_OPERATOR_REVIEW"; codeWords: [LeadMagnetRequestCode]; asset: ReadyLeadMagnet; passportVersionId: string; passportVersion: number };

const CODE_TO_KIND: Record<LeadMagnetRequestCode, LeadMagnetRequestKind> = {
  РАСЧЕТ: "PAYMENT_CALCULATION",
  ПЛАН: "FLOOR_PLAN",
  СРАВНЕНИЕ: "COMPARISON",
};

function normalizeMessage(message: string): string {
  return message.normalize("NFKC").toLocaleUpperCase("ru-RU").replace(/Ё/g, "Е");
}

function containsCodeWord(message: string, code: LeadMagnetRequestCode): boolean {
  const escaped = code.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^|[^\\p{L}\\p{N}])${escaped}(?:$|[^\\p{L}\\p{N}])`, "u").test(message);
}

/**
 * Resolves a buyer's explicit code word to one passport-bound asset.
 * This only prepares an operator review; it never creates an approval or sends a message.
 */
export function resolveLeadMagnetRequest(input: {
  message: string;
  candidates: readonly LeadMagnetRequestCandidate[];
  asOf?: string;
}): LeadMagnetRequestResolution {
  const message = normalizeMessage(input.message);
  const codeWords = (Object.keys(CODE_TO_KIND) as LeadMagnetRequestCode[])
    .filter((code) => containsCodeWord(message, code));

  if (codeWords.length === 0) return { status: "NO_CODE_WORD", codeWords: [] };
  if (codeWords.length > 1) return { status: "AMBIGUOUS_INTENT", codeWords };

  const codeWord = codeWords[0]!;
  const expectedKind = CODE_TO_KIND[codeWord];
  const matches = input.candidates.filter(({ asset }) => asset.kind === expectedKind);
  if (matches.length === 0) return { status: "NO_MATCHING_ASSET", codeWords: [codeWord], expectedKind };
  if (matches.length > 1) return { status: "AMBIGUOUS_ASSET", codeWords: [codeWord], matchingAssetCount: matches.length };

  const candidate = matches[0]!;
  if (!isOperationallyReadyLeadMagnet(candidate.asset, input.asOf)) {
    return { status: "ASSET_BLOCKED", codeWords: [codeWord], reason: "NOT_OPERATIONALLY_READY" };
  }
  if (!isLeadMagnetBoundToPassportVersion(candidate.asset, candidate.passportVersion)) {
    return { status: "ASSET_BLOCKED", codeWords: [codeWord], reason: "NOT_BOUND_TO_APPROVED_PASSPORT" };
  }

  return {
    status: "READY_FOR_OPERATOR_REVIEW",
    codeWords: [codeWord],
    asset: candidate.asset,
    passportVersionId: candidate.passportVersion!.id,
    passportVersion: candidate.passportVersion!.version,
  };
}
