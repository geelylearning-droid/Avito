import type { Property } from "../../domain/model.js";
import type { VerifiedPropertyFact } from "./content-engine.js";
import type { CopyVariant, CopywriterModel } from "./ai-copywriter.js";
import { createReviewedVariants } from "./content-pipeline.js";
import { critiqueCopy } from "./copy-critic.js";
import { evaluateNewBuildCopyAcceptance } from "./newbuild-copy-acceptance.js";

const observedAt = "2026-12-19T00:00:00.000Z";
const provenance = {
  source: "operator" as const,
  observedAt,
  verifiedAt: observedAt,
  sourceRecordId: "synthetic-demo-only",
};

const property: Property = {
  id: "synthetic-metropol-demo-lot-248",
  complex: "ЖК «Метрополь»",
  propertyType: "apartment",
  rooms: 1,
  areaM2: 42.6,
  floor: 12,
  floorsTotal: 17,
  priceKopecks: 895000000,
  status: "AVAILABLE",
  features: [],
  advantages: [],
  disadvantages: [],
  infrastructureFacts: [],
  transportFacts: [],
  targetAudiences: [],
  provenance: {},
  createdAt: observedAt,
  updatedAt: observedAt,
};

const facts: VerifiedPropertyFact[] = [
  { key: "rooms", value: 1, provenance },
  { key: "areaM2", value: 42.6, provenance },
  { key: "floor", value: 12, provenance },
  { key: "floorsTotal", value: 17, provenance },
  { key: "kitchenAreaM2", value: 18.2, provenance },
  { key: "bedroomAreaM2", value: 13.1, provenance },
  { key: "complexName", value: "ЖК Метрополь", provenance },
  { key: "delivery", value: "IV квартал 2027 года", provenance },
];

const buyerBrief = {
  audienceContext: "Первая самостоятельная покупка; сейчас покупатель арендует жильё.",
  primaryGoal: "Найти компактную квартиру с отдельной спальней и понятным общим бюджетом.",
  hardRequirements: ["Отдельная спальня"],
  preferences: ["Разделение общей и спальной зон"],
  concerns: ["Что входит в предчистовую отделку?"],
};

const variants: CopyVariant[] = [
  {
    angle: "FACT_FIRST",
    title: "1-комнатная квартира в ЖК Метрополь, 42,6 м²",
    description: "Кухня-гостиная 18,2 м² и отдельная спальня 13,1 м² разделяют общую и спальную зоны. Это отвечает требованию отдельного места для сна, не совмещая его с общей комнатой. Напишите в чат, чтобы уточнить, что входит в предчистовую отделку.",
    usedFactKeys: ["rooms", "areaM2", "complexName", "kitchenAreaM2", "bedroomAreaM2"],
    strategyMap: {
      buyerNeed: buyerBrief.primaryGoal,
      primaryArgument: "Отдельная спальня закрывает обязательное требование покупателя, а кухня-гостиная сохраняет самостоятельную общую зону.",
      supportingFactKeys: ["rooms", "complexName", "kitchenAreaM2", "bedroomAreaM2"],
      objectionAddressed: buyerBrief.concerns[0] ?? null,
      narrativeLogic: "Сначала идентифицировать формат квартиры и комплекс, затем объяснить разделение общей и спальной зон и предложить уточнить состав отделки.",
    },
  },
  {
    angle: "LIFESTYLE",
    title: "Общая зона отдельно, спальня отдельно",
    description: "В кухне-гостиной 18,2 м² можно организовать общую часть повседневной жизни, а спальня 13,1 м² остаётся отдельной зоной для сна. Такое решение разделяет два сценария без необходимости совмещать их в одной комнате. Напишите в чат, чтобы уточнить состав предчистовой отделки.",
    usedFactKeys: ["kitchenAreaM2", "bedroomAreaM2"],
    strategyMap: {
      buyerNeed: buyerBrief.primaryGoal,
      primaryArgument: "Две функционально разные зоны позволяют организовать общую часть квартиры отдельно от спальни.",
      supportingFactKeys: ["kitchenAreaM2", "bedroomAreaM2"],
      objectionAddressed: buyerBrief.concerns[0] ?? null,
      narrativeLogic: "Показать повседневное использование общей зоны, затем отдельное назначение спальни и связать выбор с уточнением отделки.",
    },
  },
  {
    angle: "INVESTMENT",
    title: "Планировка с отдельной спальней",
    description: "При первой самостоятельной покупке важно проверить, подходит ли планировка обязательным требованиям: кухня-гостиная 18,2 м² и отдельная спальня 13,1 м² разделяют общую и спальную зоны. До сравнения вариантов уточните, что входит в предчистовую отделку. Напишите в чат, чтобы задать этот вопрос.",
    usedFactKeys: ["kitchenAreaM2", "bedroomAreaM2"],
    strategyMap: {
      buyerNeed: buyerBrief.primaryGoal,
      primaryArgument: "Даже при инвестиционной маркировке варианта приоритет остаётся за первой покупкой: отдельная спальня отвечает обязательному требованию, а отделку нужно уточнить.",
      supportingFactKeys: ["kitchenAreaM2", "bedroomAreaM2"],
      objectionAddressed: buyerBrief.concerns[0] ?? null,
      narrativeLogic: "Не строить инвестиционную гипотезу без соответствующей цели покупателя; вернуть текст к главной задаче, показать подтверждённое решение и обозначить конкретный вопрос.",
    },
  },
];

class DeterministicSyntheticCopywriter implements CopywriterModel {
  async generate(input: Parameters<CopywriterModel["generate"]>[0]): Promise<CopyVariant[]> {
    const required = ["rooms", "areaM2", "floor", "floorsTotal", "kitchenAreaM2", "bedroomAreaM2", "complexName", "delivery"];
    if (required.some((key) => !(key in input.allowedFacts))) {
      throw new Error("Synthetic demo fixture is incomplete");
    }
    return input.requiredAngles.map((angle) => {
      const variant = variants.find((item) => item.angle === angle);
      if (!variant) throw new Error("Synthetic demo angle is not configured: " + angle);
      return structuredClone(variant);
    });
  }
}

/**
 * Runs the production editorial pipeline against a deterministic, fictional fixture.
 * It never calls a network model, persists content, or approves publication.
 */
export async function reviewSyntheticContentStudioEdit(input: {
  angle: CopyVariant["angle"];
  title: string;
  description: string;
}) {
  if (input.title.length > 180 || input.description.length > 5_000) {
    throw new Error("Редакция слишком длинная для демонстрационного сценария");
  }
  const generated = await createReviewedVariants(new DeterministicSyntheticCopywriter(), {
    property,
    facts,
    newBuild: true,
    buyerBrief,
    displayedCharacteristics: ["1 комната", "42,6 м²", "12 этаж", "8 950 000 ₽", "предчистовая отделка"],
  });
  const selected = generated.find((item) => item.angle === input.angle);
  if (!selected) throw new Error("Неизвестный угол объявления");
  const content = structuredClone(selected.content);
  content.title = input.title;
  content.description = input.description;
  const critique = critiqueCopy(content, facts, undefined, {
    newBuild: true,
    angle: input.angle,
    buyerBrief,
    displayedCharacteristics: ["1 комната", "42,6 м²", "12 этаж", "8 950 000 ₽", "предчистовая отделка"],
  });
  const newBuildAcceptance = evaluateNewBuildCopyAcceptance({ content, facts, buyerBrief });
  content.complianceStatus =
    critique.verdict === "BLOCK" ? "BLOCKED" :
    critique.verdict === "REVIEW" || critique.angleConformance?.status === "REVIEW" ? "REVIEW" : "PASSED";
  if (newBuildAcceptance.status !== "READY") content.complianceStatus = "BLOCKED";
  return {
    angle: input.angle,
    title: content.title,
    description: content.description,
    complianceStatus: content.complianceStatus,
    critique,
    newBuildAcceptance,
    saved: false,
    published: false,
    note: "Отредактированный текст повторно прошёл существующий Copy Critic и acceptance gate. Результат не сохраняется и не публикуется.",
  };
}

export async function runSyntheticContentStudioDemo() {
  const reviewed = await createReviewedVariants(new DeterministicSyntheticCopywriter(), {
    property,
    facts,
    newBuild: true,
    buyerBrief,
    displayedCharacteristics: ["1 комната", "42,6 м²", "12 этаж", "8 950 000 ₽", "предчистовая отделка"],
  });

  return {
    fixture: {
      name: "ЖК «Метрополь» — квартира 248",
      label: "СИНТЕТИЧЕСКИЕ ДАННЫЕ · НЕ ДЛЯ ПУБЛИКАЦИИ",
      buyerBrief,
      property: {
        rooms: property.rooms,
        areaM2: property.areaM2,
        floor: property.floor,
        floorsTotal: property.floorsTotal,
        priceRub: property.priceKopecks! / 100,
      },
    },
    variants: reviewed.map(({ angle, content, critique, newBuildAcceptance }) => ({
      angle,
      title: content.title,
      description: content.description,
      complianceStatus: content.complianceStatus,
      strategyMap: content.generator?.strategyMap,
      critique,
      newBuildAcceptance,
      usedFacts: content.claims.map((claim) => ({
        claim: claim.claim,
        source: claim.provenance.source,
        sourceRecordId: claim.provenance.sourceRecordId,
      })),
    })),
    saved: false,
    published: false,
    model: "deterministic-synthetic-demo",
    note: "Это локальная демонстрация существующего конвейера проверки. Данные вымышлены; черновики не сохраняются и не публикуются. READY_FOR_COPY не означает READY_FOR_PUBLISH.",
  };
}
