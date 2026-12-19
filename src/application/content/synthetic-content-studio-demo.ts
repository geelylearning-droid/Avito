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

const variants: CopyVariant[] = [
  {
    angle: "FACT_FIRST",
    title: "1-комнатная квартира, 42,6 м²",
    description: "В ЖК Метрополь заявлена однокомнатная квартира с общей площадью 42,6 м². Срок передачи в проекте указан как IV квартал 2027 года. Напишите в чат, если хотите уточнить состав документов по сроку сдачи.",
    usedFactKeys: ["rooms", "areaM2", "complexName", "delivery"],
    strategyMap: {
      buyerNeed: null,
      primaryArgument: "Сразу дать покупателю основные параметры конкретного предложения и заявленный срок проекта.",
      supportingFactKeys: ["rooms", "areaM2", "complexName", "delivery"],
      objectionAddressed: null,
      narrativeLogic: "Сначала идентификация формата квартиры, затем проект и заявленный срок, после — предметный вопрос для уточнения.",
    },
  },
  {
    angle: "LIFESTYLE",
    title: "Кухня-гостиная и отдельная спальня",
    description: "Планировка разделяет общую и приватную зоны: кухня-гостиная занимает 18,2 м², отдельная спальня — 13,1 м². Такое разделение позволяет не совмещать место для сна с общей комнатой. Напишите в чат, если хотите разобрать расположение этих зон по плану.",
    usedFactKeys: ["kitchenAreaM2", "bedroomAreaM2"],
    strategyMap: {
      buyerNeed: null,
      primaryArgument: "Разделение общей зоны и спальни подтверждено отдельными площадями помещений.",
      supportingFactKeys: ["kitchenAreaM2", "bedroomAreaM2"],
      objectionAddressed: null,
      narrativeLogic: "Начать с планировочного решения, показать две функции помещений и предложить предметно разобрать план.",
    },
  },
  {
    angle: "INVESTMENT",
    title: "Квартира в ЖК с плановым сроком сдачи",
    description: "Для первичной оценки предложения доступны параметры самой квартиры и заявленный срок проекта: IV квартал 2027 года. Данных об аренде, расходах и будущей доходности в демонстрационном паспорте нет — их нельзя считать или предполагать. Напишите в чат, если хотите составить список параметров для проверки перед решением.",
    usedFactKeys: ["areaM2", "complexName", "delivery"],
    strategyMap: {
      buyerNeed: null,
      primaryArgument: "Для due diligence можно опереться только на известную площадь, проект и заявленный срок; доходность остаётся неизвестной.",
      supportingFactKeys: ["areaM2", "complexName", "delivery"],
      objectionAddressed: null,
      narrativeLogic: "Отделить известные параметры от отсутствующих финансовых данных и обозначить следующий шаг проверки.",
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
    displayedCharacteristics: ["1 комната", "42,6 м²", "12 этаж", "8 950 000 ₽", "предчистовая отделка"],
  });
  const newBuildAcceptance = evaluateNewBuildCopyAcceptance({ content, facts });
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
    displayedCharacteristics: ["1 комната", "42,6 м²", "12 этаж", "8 950 000 ₽", "предчистовая отделка"],
  });

  return {
    fixture: {
      name: "ЖК «Метрополь» — квартира 248",
      label: "СИНТЕТИЧЕСКИЕ ДАННЫЕ · НЕ ДЛЯ ПУБЛИКАЦИИ",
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
