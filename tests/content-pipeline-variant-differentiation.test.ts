import assert from "node:assert/strict";
import test from "node:test";
import { findNearDuplicateVariantDescriptions } from "../src/application/content/content-pipeline.js";

const sharedCta = "Напишите в чат «ПЛАН», чтобы получить схему планировки.";

test("variant similarity ignores a shared final Avito-chat CTA", () => {
  const findings = findNearDuplicateVariantDescriptions([
    {
      angle: "FACT_FIRST",
      description: "Кухня-гостиная 18 метров объединяет приготовление еды и отдых. Отдельная спальня отделена от общей зоны и позволяет сравнивать конфигурацию комнат. " + sharedCta,
    },
    {
      angle: "LIFESTYLE",
      description: "В кухне-гостиной удобно готовить и проводить время вместе. Спальня остается самостоятельным пространством для сна и личных занятий. " + sharedCta,
    },
  ]);
  assert.deepEqual(findings, []);
});

test("near-identical descriptions are flagged even when their CTA is shared", () => {
  const base = "Планировка объединяет кухню-гостиную и отдельную спальню. Общая зона подходит для приготовления еды и отдыха, а отдельная комната остается пространством для сна. Такое распределение помогает понять, как использовать каждую часть квартиры в повседневной жизни.";
  const lightlyEdited = "Планировка объединяет кухню-гостиную и отдельную спальню. Общая зона подходит для приготовления еды и отдыха, а отдельная комната остается пространством для сна. Такое распределение позволяет понять, как использовать каждую часть квартиры в повседневной жизни.";
  const findings = findNearDuplicateVariantDescriptions([
    { angle: "FACT_FIRST", description: base + " " + sharedCta },
    { angle: "LIFESTYLE", description: lightlyEdited + " " + sharedCta },
  ]);
  assert.equal(findings.length, 1);
  assert.equal(findings[0]?.firstAngle, "FACT_FIRST");
  assert.equal(findings[0]?.secondAngle, "LIFESTYLE");
  assert.ok(findings[0]!.similarity >= 0.72);
});

test("materially different buyer arguments are not flagged", () => {
  const findings = findNearDuplicateVariantDescriptions([
    {
      angle: "FACT_FIRST",
      description: "В доме предусмотрена кухня-гостиная площадью восемнадцать метров и изолированная спальня. Такое разделение комнат позволяет сразу сопоставить конфигурацию квартиры с требованиями к планировке.",
    },
    {
      angle: "INVESTMENT",
      description: "Цена входа составляет шесть миллионов рублей. Для финансового анализа дополнительно потребуются арендная ставка, период простоя, налоги, содержание и расходы на управление.",
    },
  ]);
  assert.deepEqual(findings, []);
});
