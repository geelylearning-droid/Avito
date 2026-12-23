export interface NewBuildSeriesDraftText {
  lotId: string;
  title: string;
  description: string;
  angle?: string;
}

export type NewBuildSeriesTextStatus =
  | "POSSIBLE_TEXT_DUPLICATE"
  | "NO_HIGH_TEXT_OVERLAP_DETECTED"
  | "INSUFFICIENT_TEXT"
  | "NOT_ENOUGH_LOTS";

export interface NewBuildSeriesTextPairReview {
  firstLotId: string;
  secondLotId: string;
  firstTitle: string;
  secondTitle: string;
  sharedPhraseCount: number;
  overlapRatio: number;
  sharedPhrases: string[];
  status: "POSSIBLE_TEXT_DUPLICATE" | "NO_HIGH_TEXT_OVERLAP_DETECTED" | "INSUFFICIENT_TEXT";
  explanation: string;
}

export interface NewBuildSeriesTextReview {
  status: NewBuildSeriesTextStatus;
  comparedDraftCount: number;
  comparedLotCount: number;
  possibleDuplicatePairs: NewBuildSeriesTextPairReview[];
  pairs: NewBuildSeriesTextPairReview[];
  explanation: string;
  limitation: string;
  humanReviewRequired: true;
}

const STOP_WORDS = new Set([
  "и", "в", "во", "на", "с", "со", "по", "для", "от", "до", "из", "у", "к", "ко",
  "а", "но", "или", "что", "это", "как", "при", "над", "под", "за", "не", "без",
  "есть", "будет", "может", "можно", "который", "которая", "которые", "также",
  "жк", "жилой", "комплекс", "квартира", "квартиры", "квартире", "дом", "дома",
  "объект", "предлагаем", "предлагается", "продается", "продаётся", "покупка",
  "недвижимость", "новостройка", "новостройки",
]);

const LIMITATION = "Это эвристика буквального совпадения словесных фрагментов, а не семантическая проверка и не доказательство уникальности. Общие факты ЖК и типовые формулировки могут дать ложное совпадение; синонимы и перестановка фраз могут скрыть сходство. Решение принимает сотрудник.";

function tokens(value: string): string[] {
  return value.toLocaleLowerCase("ru")
    .replace(/ё/g, "е")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[0-9]+(?:[.,][0-9]+)?/g, " ")
    .replace(/[^\p{L}\s-]/gu, " ")
    .split(/\s+/)
    .map((word) => word.trim())
    .filter((word) => word.length >= 3 && !STOP_WORDS.has(word));
}

function shingles(value: string): Set<string> {
  const words = tokens(value);
  const result = new Set<string>();
  for (let index = 0; index <= words.length - 3; index += 1) {
    result.add(words.slice(index, index + 3).join(" "));
  }
  return result;
}

function comparePair(first: NewBuildSeriesDraftText, second: NewBuildSeriesDraftText): NewBuildSeriesTextPairReview {
  const firstShingles = shingles(first.description);
  const secondShingles = shingles(second.description);
  const shared = [...firstShingles].filter((phrase) => secondShingles.has(phrase));
  const smallerCount = Math.min(firstShingles.size, secondShingles.size);
  const overlapRatio = smallerCount === 0 ? 0 : shared.length / smallerCount;
  const enoughText = firstShingles.size >= 4 && secondShingles.size >= 4;
  const possibleDuplicate = enoughText && shared.length >= 4 && overlapRatio >= 0.8;
  const titleMatch = first.title.trim().toLocaleLowerCase("ru").replace(/ё/g, "е") ===
    second.title.trim().toLocaleLowerCase("ru").replace(/ё/g, "е");
  const status = !enoughText
    ? "INSUFFICIENT_TEXT"
    : possibleDuplicate || (titleMatch && overlapRatio >= 0.65)
      ? "POSSIBLE_TEXT_DUPLICATE"
      : "NO_HIGH_TEXT_OVERLAP_DETECTED";
  const explanation = status === "POSSIBLE_TEXT_DUPLICATE"
    ? "Обнаружено сильное буквальное совпадение фрагментов описаний разных лотов. Сверьте, не повторяется ли один текст с заменой отдельных характеристик."
    : status === "INSUFFICIENT_TEXT"
      ? "Недостаточно текста для надёжного сравнения по фрагментам."
      : "Сильное буквальное совпадение описаний не обнаружено; семантическая уникальность этим не подтверждается.";
  return {
    firstLotId: first.lotId,
    secondLotId: second.lotId,
    firstTitle: first.title,
    secondTitle: second.title,
    sharedPhraseCount: shared.length,
    overlapRatio: Number(overlapRatio.toFixed(3)),
    sharedPhrases: shared.slice(0, 8),
    status,
    explanation: titleMatch && status !== "POSSIBLE_TEXT_DUPLICATE"
      ? explanation + " Заголовки при этом совпадают."
      : explanation,
  };
}

export function reviewNewBuildSeriesTextSimilarity(
  drafts: readonly NewBuildSeriesDraftText[],
): NewBuildSeriesTextReview {
  const validDrafts = drafts.filter((draft) =>
    draft.lotId.trim() && draft.title.trim() && draft.description.trim(),
  ).slice(-53);
  const lotIds = [...new Set(validDrafts.map((draft) => draft.lotId))];
  const limitation = LIMITATION;
  if (lotIds.length < 2) {
    return {
      status: "NOT_ENOUGH_LOTS",
      comparedDraftCount: validDrafts.length,
      comparedLotCount: lotIds.length,
      possibleDuplicatePairs: [],
      pairs: [],
      explanation: "Для сравнения нужны тексты минимум двух разных лотов. Добавьте ранее подготовленные объявления серии.",
      limitation,
      humanReviewRequired: true,
    };
  }
  const pairs: NewBuildSeriesTextPairReview[] = [];
  for (let firstIndex = 0; firstIndex < validDrafts.length; firstIndex += 1) {
    for (let secondIndex = firstIndex + 1; secondIndex < validDrafts.length; secondIndex += 1) {
      const first = validDrafts[firstIndex]!;
      const second = validDrafts[secondIndex]!;
      if (first.lotId === second.lotId) continue;
      pairs.push(comparePair(first, second));
    }
  }
  const possibleDuplicatePairs = pairs.filter((pair) => pair.status === "POSSIBLE_TEXT_DUPLICATE");
  const hasComparablePairs = pairs.some((pair) => pair.status !== "INSUFFICIENT_TEXT");
  const status: NewBuildSeriesTextStatus = possibleDuplicatePairs.length > 0
    ? "POSSIBLE_TEXT_DUPLICATE"
    : hasComparablePairs
      ? "NO_HIGH_TEXT_OVERLAP_DETECTED"
      : "INSUFFICIENT_TEXT";
  return {
    status,
    comparedDraftCount: validDrafts.length,
    comparedLotCount: lotIds.length,
    possibleDuplicatePairs,
    pairs,
    explanation: possibleDuplicatePairs.length > 0
      ? "Для некоторых разных лотов найдены сильно совпадающие фрагменты описаний. Это сигнал на редакторскую проверку, не автоматический блок."
      : status === "NO_HIGH_TEXT_OVERLAP_DETECTED"
        ? "Среди переданных черновиков разных лотов сильное буквальное совпадение не обнаружено."
        : "В переданных черновиках недостаточно текста для сравнения.",
    limitation,
    humanReviewRequired: true,
  };
}


/**
 * Reviews the primary draft for each focused lot against the primary drafts
 * from the full batch. Unlike the interactive session helper above, this
 * path is not capped at 53 drafts. It keeps only flagged pairs in the result,
 * so a 500-lot batch does not return or retain every possible pair.
 */
export function reviewNewBuildBatchTextSimilarity(
  drafts: readonly NewBuildSeriesDraftText[],
  focusLotIds: readonly string[],
): NewBuildSeriesTextReview {
  const primaryByLot = new Map<string, NewBuildSeriesDraftText>();
  for (const draft of drafts) {
    if (!draft.lotId.trim() || !draft.title.trim() || !draft.description.trim()) continue;
    if (!primaryByLot.has(draft.lotId)) primaryByLot.set(draft.lotId, draft);
  }
  const validDrafts = [...primaryByLot.values()];
  const focused = new Set(focusLotIds.filter((lotId) => primaryByLot.has(lotId)));
  const lotIds = validDrafts.map((draft) => draft.lotId);
  const empty = (status: NewBuildSeriesTextStatus, explanation: string): NewBuildSeriesTextReview => ({
    status,
    comparedDraftCount: validDrafts.length,
    comparedLotCount: lotIds.length,
    possibleDuplicatePairs: [],
    pairs: [],
    explanation,
    limitation: LIMITATION,
    humanReviewRequired: true,
  });
  if (lotIds.length < 2 || focused.size === 0) {
    return empty("NOT_ENOUGH_LOTS", "Для сравнения нужны тексты минимум двух разных лотов и хотя бы один лот текущей страницы.");
  }

  const possibleDuplicatePairs: NewBuildSeriesTextPairReview[] = [];
  let comparablePairCount = 0;
  let insufficientPairCount = 0;
  for (const first of validDrafts) {
    if (!focused.has(first.lotId)) continue;
    for (const second of validDrafts) {
      if (first.lotId === second.lotId) continue;
      // Compare each unordered pair once, while ensuring every focused lot
      // is compared with all other lots in the batch.
      if (focused.has(second.lotId) && first.lotId > second.lotId) continue;
      const pair = comparePair(first, second);
      if (pair.status === "INSUFFICIENT_TEXT") insufficientPairCount += 1;
      else comparablePairCount += 1;
      if (pair.status === "POSSIBLE_TEXT_DUPLICATE") possibleDuplicatePairs.push(pair);
    }
  }
  const status: NewBuildSeriesTextStatus = possibleDuplicatePairs.length
    ? "POSSIBLE_TEXT_DUPLICATE"
    : comparablePairCount
      ? "NO_HIGH_TEXT_OVERLAP_DETECTED"
      : "INSUFFICIENT_TEXT";
  return {
    status,
    comparedDraftCount: validDrafts.length,
    comparedLotCount: lotIds.length,
    possibleDuplicatePairs,
    // Keep the response bounded: this batch read model exposes flagged pairs only.
    pairs: possibleDuplicatePairs,
    explanation: possibleDuplicatePairs.length
      ? "Для лотов текущей страницы найдены сильные буквальные совпадения с другими объявлениями партии. Это сигнал на редакторскую проверку, не автоматический блок."
      : status === "NO_HIGH_TEXT_OVERLAP_DETECTED"
        ? "Для лотов текущей страницы сильное буквальное совпадение с другими объявлениями партии не обнаружено."
        : insufficientPairCount
          ? "Для части пар недостаточно текста для сравнения."
          : "Нет пар, которые можно сравнить.",
    limitation: LIMITATION,
    humanReviewRequired: true,
  };
}
