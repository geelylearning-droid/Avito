import assert from "node:assert/strict";
import test from "node:test";
import { reviewNewBuildBatchTextSimilarity, reviewNewBuildSeriesTextSimilarity } from "../src/application/content/newbuild-series-text-similarity.js";

const draftOne = {
  lotId: "lot-1",
  title: "Двухкомнатная квартира с видом на парк",
  description: "Просторная квартира расположена в современном жилом комплексе рядом с парком. Планировка позволяет удобно организовать пространство для семьи. Рядом находятся магазины, школы и остановки общественного транспорта.",
};
const draftTwo = {
  lotId: "lot-2",
  title: "Трёхкомнатная квартира с видом на парк",
  description: "Просторная квартира расположена в современном жилом комплексе рядом с парком. Планировка позволяет удобно организовать пространство для семьи. Рядом находятся магазины, школы и остановки общественного транспорта.",
};

test("flags near-identical descriptions across different lots", () => {
  const result = reviewNewBuildSeriesTextSimilarity([draftOne, draftTwo]);
  assert.equal(result.status, "POSSIBLE_TEXT_DUPLICATE");
  assert.equal(result.possibleDuplicatePairs.length, 1);
  assert.ok(result.possibleDuplicatePairs[0]!.overlapRatio >= 0.8);
});

test("does not compare different variants of the same lot as series duplicates", () => {
  const result = reviewNewBuildSeriesTextSimilarity([
    draftOne,
    { ...draftOne, title: "Другой заголовок", description: "Иной текст для того же самого выбранного лота с другой подачей." },
  ]);
  assert.equal(result.status, "NOT_ENOUGH_LOTS");
  assert.equal(result.pairs.length, 0);
});

test("reports no high literal overlap for clearly different descriptions", () => {
  const result = reviewNewBuildSeriesTextSimilarity([
    draftOne,
    {
      lotId: "lot-2",
      title: "Студия у набережной",
      description: "Компактное пространство с отдельной рабочей зоной. Удобный вариант для самостоятельного проживания рядом с деловым кварталом и набережной.",
    },
  ]);
  assert.equal(result.status, "NO_HIGH_TEXT_OVERLAP_DETECTED");
});

test("insufficiently short copy is not marked as unique or duplicate", () => {
  const result = reviewNewBuildSeriesTextSimilarity([
    { lotId: "lot-1", title: "Квартира", description: "Уютная квартира." },
    { lotId: "lot-2", title: "Дом", description: "Новый дом." },
  ]);
  assert.equal(result.status, "INSUFFICIENT_TEXT");
  assert.equal(result.pairs[0]?.status, "INSUFFICIENT_TEXT");
});

test("reports a duplicate pair but explicitly requires human review", () => {
  const result = reviewNewBuildSeriesTextSimilarity([draftOne, draftTwo]);
  assert.equal(result.humanReviewRequired, true);
  assert.match(result.limitation, /не семантическая проверка/);
});


test("compares all 50 prior drafts plus the three newly generated variants", () => {
  const priorDrafts = Array.from({ length: 49 }, (_, index) => ({
    lotId: index % 2 === 0 ? "lot-2" : "lot-3",
    title: "Предыдущий вариант " + index,
    description: "Независимый текст предыдущего варианта с отдельным описанием и аргументами для покупателя номер " + index + ".",
  }));
  priorDrafts.push({
    lotId: "lot-2",
    title: "Квартира с видом на парк",
    description: draftOne.description,
  });
  const generatedVariants = [0, 1, 2].map((index) => ({
    lotId: "lot-1",
    title: "Новый вариант " + index,
    description: draftTwo.description,
  }));
  const result = reviewNewBuildSeriesTextSimilarity([...priorDrafts, ...generatedVariants]);
  assert.equal(result.comparedDraftCount, 53);
  assert.equal(result.comparedLotCount, 3);
  assert.ok(result.possibleDuplicatePairs.some((pair) =>
    (pair.firstLotId === "lot-2" && pair.secondLotId === "lot-1") ||
    (pair.firstLotId === "lot-1" && pair.secondLotId === "lot-2"),
  ));
});


test("batch review compares a focused lot against primary drafts from all 500 lots", () => {
  const drafts = Array.from({ length: 500 }, (_, index) => {
    const uniqueToken = [index % 26, Math.floor(index / 26) % 26, Math.floor(index / 676) % 26]
      .map((value) => String.fromCharCode(97 + value)).join("");
    return {
      lotId: "lot-" + String(index + 1).padStart(3, "0"),
      title: "Квартира " + (index + 1),
      description: "Уникальный текст " + uniqueToken + " покупателя для квартиры номер " + (index + 1) + " с отдельными условиями и параметрами планировки.",
    };
  });
  drafts[499] = {
    ...drafts[499]!,
    title: "Повторённый заголовок",
    description: draftOne.description,
  };
  drafts[0] = {
    ...drafts[0]!,
    title: "Повторённый заголовок",
    description: draftOne.description,
  };

  const result = reviewNewBuildBatchTextSimilarity(drafts, ["lot-001"]);
  assert.equal(result.comparedDraftCount, 500);
  assert.equal(result.comparedLotCount, 500);
  assert.equal(result.status, "POSSIBLE_TEXT_DUPLICATE");
  assert.equal(result.possibleDuplicatePairs.length, 1);
  assert.equal(result.possibleDuplicatePairs[0]?.firstLotId, "lot-001");
  assert.equal(result.possibleDuplicatePairs[0]?.secondLotId, "lot-500");
  assert.equal(result.humanReviewRequired, true);
});

test("batch review returns only flagged pairs and does not compare the same lot to itself", () => {
  const result = reviewNewBuildBatchTextSimilarity([
    draftOne,
    { ...draftOne, title: "Другой вариант", description: "Совершенно другой текст для этой же квартиры." },
    draftTwo,
  ], ["lot-1"]);
  assert.equal(result.comparedDraftCount, 2);
  assert.equal(result.comparedLotCount, 2);
  assert.equal(result.possibleDuplicatePairs.length, 1);
  assert.equal(result.pairs.length, 1);
});
