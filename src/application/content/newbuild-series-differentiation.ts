import type { NewBuildIntakeProfile, NewBuildFact } from "./newbuild-intake.js";

export type NewBuildSeriesReviewStatus =
  | "NOT_APPLICABLE"
  | "POSSIBLE_OTHER_LOT_FACT_LEAK"
  | "DISTINGUISHING_FACT_EXPRESSED"
  | "DISTINGUISHING_FACT_NOT_EXPRESSED"
  | "INSUFFICIENT_COMPARISON_DATA"
  | "NO_DISTINGUISHING_FACTS";

export interface NewBuildSeriesFactLeak {
  lotId: string;
  factKey: string;
  factValue: string;
}

export interface NewBuildSeriesReview {
  status: NewBuildSeriesReviewStatus;
  selectedLotId: string;
  comparableFactKeys: string[];
  distinguishingFactKeys: string[];
  expressedDistinguishingFactKeys: string[];
  otherLotFactLeaks: NewBuildSeriesFactLeak[];
  explanation: string;
  limitation: string;
  humanReviewRequired: true;
}

function claimMatchesFact(claims: readonly string[], fact: NewBuildFact): boolean {
  const expected = String(fact.value).trim();
  return claims.some((claim) => {
    const separator = claim.indexOf("=");
    if (separator <= 0) return false;
    const claimKey = claim.slice(0, separator).trim();
    const claimValue = claim.slice(separator + 1).trim();
    return (claimKey === fact.key && claimValue === expected) ||
      claimValue === fact.key + ": " + expected ||
      claimValue.endsWith(": " + fact.key + ": " + expected);
  });
}

export function reviewNewBuildSeriesDifferentiation(
  profile: NewBuildIntakeProfile,
  selectedLotId: string,
  claims: readonly string[],
): NewBuildSeriesReview {
  const limitation = "Проверка сравнивает только подтверждённые структурированные факты и claims текущего черновика. Она не сравнивает тексты других объявлений и не доказывает уникальность формулировок.";
  if (profile.listingScope !== "MULTI_LOT_SERIES") {
    return {
      status: "NOT_APPLICABLE", selectedLotId, comparableFactKeys: [], distinguishingFactKeys: [],
      expressedDistinguishingFactKeys: [], otherLotFactLeaks: [],
      explanation: "Режим серии лотов не выбран.", limitation, humanReviewRequired: true,
    };
  }
  const selected = profile.lots.find((lot) => lot.id === selectedLotId);
  if (!selected) {
    return {
      status: "INSUFFICIENT_COMPARISON_DATA", selectedLotId, comparableFactKeys: [], distinguishingFactKeys: [],
      expressedDistinguishingFactKeys: [], otherLotFactLeaks: [],
      explanation: "Выбранный лот не найден в паспорте серии.", limitation, humanReviewRequired: true,
    };
  }
  const others = profile.lots.filter((lot) => lot.id !== selectedLotId);
  const selectedFacts = selected.facts.filter((fact) => fact.verified && fact.scope === "LOT");
  const comparable = selectedFacts.filter((fact) => others.length > 0 && others.every((lot) =>
    lot.facts.some((candidate) => candidate.key === fact.key && candidate.scope === "LOT" && candidate.verified),
  ));
  const distinguishing = comparable.filter((fact) => others.some((lot) =>
    lot.facts.some((candidate) => candidate.key === fact.key && candidate.scope === "LOT" &&
      candidate.verified && String(candidate.value).trim() !== String(fact.value).trim()),
  ));
  const expressed = distinguishing.filter((fact) => claimMatchesFact(claims, fact));
  const leaks: NewBuildSeriesFactLeak[] = [];
  for (const lot of others) {
    for (const fact of lot.facts) {
      if (!fact.verified || fact.scope !== "LOT") continue;
      const selectedFact = selectedFacts.find((candidate) => candidate.key === fact.key);
      if (!selectedFact || String(selectedFact.value).trim() === String(fact.value).trim()) continue;
      if (claimMatchesFact(claims, fact)) leaks.push({ lotId: lot.id, factKey: fact.key, factValue: String(fact.value) });
    }
  }
  const status: NewBuildSeriesReviewStatus = leaks.length > 0
    ? "POSSIBLE_OTHER_LOT_FACT_LEAK"
    : selectedFacts.length === 0 || comparable.length === 0
      ? "INSUFFICIENT_COMPARISON_DATA"
      : distinguishing.length === 0
        ? "NO_DISTINGUISHING_FACTS"
        : expressed.length === 0
          ? "DISTINGUISHING_FACT_NOT_EXPRESSED"
          : "DISTINGUISHING_FACT_EXPRESSED";
  const explanation = status === "POSSIBLE_OTHER_LOT_FACT_LEAK"
    ? "В claims текущего объявления обнаружено значение, которое принадлежит другому лоту серии."
    : status === "DISTINGUISHING_FACT_EXPRESSED"
      ? "Текст использует как минимум один подтверждённый факт, отличающий выбранный лот от остальных сопоставимых лотов."
      : status === "DISTINGUISHING_FACT_NOT_EXPRESSED"
        ? "У выбранного лота есть отличающиеся подтверждённые характеристики, но они не обнаружены среди заявленных claims."
        : status === "NO_DISTINGUISHING_FACTS"
          ? "Среди сопоставимых подтверждённых фактов нет различий между лотами. Не выдумывайте уникальность."
          : "Недостаточно сопоставимых подтверждённых фактов, чтобы оценить отличие выбранного лота.";
  return {
    status, selectedLotId,
    comparableFactKeys: comparable.map((fact) => fact.key),
    distinguishingFactKeys: distinguishing.map((fact) => fact.key),
    expressedDistinguishingFactKeys: expressed.map((fact) => fact.key),
    otherLotFactLeaks: leaks,
    explanation, limitation, humanReviewRequired: true,
  };
}
