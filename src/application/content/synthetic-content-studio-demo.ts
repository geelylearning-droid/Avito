import type { Property } from "../../domain/model.js";
import type { VerifiedPropertyFact } from "./content-engine.js";
import type { CopyVariant, CopywriterModel } from "./ai-copywriter.js";
import { createReviewedVariants } from "./content-pipeline.js";
import { critiqueCopy, requiredNewBuildCopyAngles } from "./copy-critic.js";
import { evaluateNewBuildCopyAcceptance } from "./newbuild-copy-acceptance.js";
import { buildSyntheticFirstReply } from "./synthetic-first-reply.js";

const observedAt = "2026-12-19T00:00:00.000Z";
const provenance = {
  source: "operator" as const,
  observedAt,
  verifiedAt: observedAt,
  sourceRecordId: "synthetic-demo-only",
};

type ScenarioId = "first-home" | "family" | "investor-incomplete" | "finished-ready";
type Scenario = {
  id: ScenarioId;
  name: string;
  buyerBrief: {
    audienceContext: string;
    primaryGoal: string;
    hardRequirements: string[];
    preferences: string[];
    concerns: string[];
  };
  property: Property;
  facts: VerifiedPropertyFact[];
  displayedCharacteristics: string[];
  presentationTitle: string;
  variants: CopyVariant[];
};

function makeScenario(input: {
  id: ScenarioId;
  name: string;
  complex: string;
  rooms: number;
  area: number;
  floor: number;
  floorsTotal: number;
  priceRubles: number;
  buyerBrief: Scenario["buyerBrief"];
  factValues: Array<[string, string | number]>;
  displayedCharacteristics: string[];
  presentationTitle: string;
  variants: CopyVariant[];
}): Scenario {
  return {
    id: input.id,
    name: input.name,
    buyerBrief: input.buyerBrief,
    property: {
      id: "synthetic-" + input.id,
      complex: input.complex,
      propertyType: "apartment",
      rooms: input.rooms,
      areaM2: input.area,
      floor: input.floor,
      floorsTotal: input.floorsTotal,
      priceKopecks: input.priceRubles * 100,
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
    },
    facts: input.factValues.map(([key, value]) => ({ key, value, provenance })),
    displayedCharacteristics: input.displayedCharacteristics,
    presentationTitle: input.presentationTitle,
    variants: input.variants.map((variant) => {
      const openingArgument = (variant.description.split(/(?<=[.!?])\s+/u)[0] ?? variant.description).trim();
      const narrativeLogic = variant.strategyMap?.narrativeLogic ?? (
        variant.angle === "FACT_FIRST"
          ? "Сначала представить конкретную конфигурацию объекта, затем объяснить её значение для задачи покупателя и завершить одним подтверждённым следующим шагом."
          : variant.angle === "LIFESTYLE"
            ? "Начать с практического сценария использования конкретной зоны, показать распределение повседневных функций и связать его с задачей покупателя."
            : "Отделить известные параметры от недостающих условий решения; не подменять задачу покупателя инвестиционным обещанием и обозначить предмет следующей проверки."
      );
      return {
        ...variant,
        strategyMap: {
          buyerNeed: input.buyerBrief.primaryGoal,
          primaryArgument: variant.strategyMap?.primaryArgument ?? openingArgument,
          supportingFactKeys: variant.strategyMap?.supportingFactKeys ?? variant.usedFactKeys,
          // A concern is marked as addressed only when the fixture explicitly says so.
          // Merely having a concern in the Buyer Brief is not evidence that the copy resolves it.
          objectionAddressed: variant.strategyMap?.objectionAddressed ?? null,
          narrativeLogic,
        },
      };
    }),
  };
}

const scenarios: Scenario[] = [
  makeScenario({
    id: "first-home",
    name: "Первая покупка",
    complex: "ЖК «Северный парк»",
    rooms: 1,
    area: 33.2,
    floor: 2,
    floorsTotal: 24,
    priceRubles: 5140000,
    buyerBrief: {
      audienceContext: "Первая самостоятельная покупка; сейчас покупатель арендует жильё.",
      primaryGoal: "Найти компактную квартиру с отдельной спальней и понятным общим бюджетом.",
      hardRequirements: ["Отдельная спальня", "Цена не выше 5,3 млн ₽"],
      preferences: ["Лоджия", "Невысокий этаж"],
      concerns: ["Что входит в черновую отделку?", "Какой будет ежемесячный ипотечный платёж?"],
    },
    presentationTitle: "Подробная презентация ЖК",
    factValues: [
      ["rooms", 1], ["areaM2", 33.2], ["floor", 2], ["floorsTotal", 24],
      ["kitchenAreaM2", 16.8], ["bedroomAreaM2", 10.4], ["loggia", "есть"],
      ["finish", "черновая"], ["priceRubles", 5140000], ["delivery", "I квартал 2028 года"],
      ["complexName", "ЖК Северный парк"],
    ],
    displayedCharacteristics: ["1 комната", "33,2 м²", "2 этаж", "5 140 000 ₽", "черновая отделка"],
    variants: [
      {
        angle: "FACT_FIRST",
        title: "Отдельная спальня 10,4 м² и кухня-гостиная",
        description: "Отдельная спальня отделяет место для сна от кухни-гостиной, где можно готовить и проводить время вместе. Площади обеих зон указаны в характеристиках квартиры. Напишите в чат «ПЛАН», чтобы получить подробную презентацию ЖК.",
        usedFactKeys: ["complexName", "rooms", "kitchenAreaM2", "bedroomAreaM2"],
        strategyMap: { buyerNeed: null, primaryArgument: "Отдельная спальня отвечает обязательному требованию первой покупки.", supportingFactKeys: ["kitchenAreaM2", "bedroomAreaM2"], objectionAddressed: null, narrativeLogic: "Сначала показать разделение зон, затем предложить обсудить планировку." },
      },
      {
        angle: "LIFESTYLE",
        title: "Кухня-гостиная 16,8 м² и отдельная спальня",
        description: "Спальня и кухня-гостиная — разные пространства для сна и повседневных дел. Такой формат позволяет отдельно организовать место для отдыха и общую зону для приготовления еды. Напишите в чат «ПЛАН», чтобы получить подробную презентацию ЖК.",
        usedFactKeys: ["kitchenAreaM2", "bedroomAreaM2"],
      },
      {
        angle: "INVESTMENT",
        title: "Отдельная спальня для первой самостоятельной покупки",
        description: "Отдельная спальня позволяет отделить место для сна от общей зоны. Для первой самостоятельной покупки это конкретная особенность планировки; условия оплаты стоит оценивать отдельно. Напишите в чат «ПЛАН», чтобы получить подробную презентацию ЖК.",
        usedFactKeys: ["bedroomAreaM2", "kitchenAreaM2"],
      },
    ],
  }),
  makeScenario({
    id: "family",
    name: "Семья с ребёнком",
    complex: "ЖК «Речной квартал»",
    rooms: 2,
    area: 61.4,
    floor: 5,
    floorsTotal: 17,
    priceRubles: 12400000,
    buyerBrief: {
      audienceContext: "Семья с одним ребёнком переезжает из однокомнатной квартиры.",
      primaryGoal: "Получить отдельные спальни и общее семейное пространство.",
      hardRequirements: ["Две отдельные спальни", "Кухня-гостиная"],
      preferences: ["Кладовая", "Двор без машин"],
      concerns: ["Как проходит маршрут до школы?", "Что входит в white-box отделку?"],
    },
    presentationTitle: "Подробная презентация ЖК",
    factValues: [
      ["complexName", "ЖК Речной квартал"], ["rooms", 2], ["areaM2", 61.4],
      ["floor", 5], ["floorsTotal", 17], ["kitchenLivingAreaM2", 19.6],
      ["bedroomOneAreaM2", 14.2], ["bedroomTwoAreaM2", 11.8],
      ["storage", "есть"], ["courtyard", "двор без машин"], ["finish", "white-box"],
      ["priceRubles", 12400000], ["delivery", "IV квартал 2027 года"],
    ],
    displayedCharacteristics: ["2 комнаты", "61,4 м²", "5 этаж", "12 400 000 ₽", "white-box"],
    variants: [
      {
        angle: "FACT_FIRST",
        title: "Две отдельные спальни и кухня-гостиная 19,6 м²",
        description: "Две отдельные спальни позволяют родителям и ребёнку организовать разные места для сна. Кухня-гостиная остаётся общей зоной для приготовления еды и совместного времени. Напишите в чат «ПЛАН», чтобы получить подробную презентацию ЖК.",
        usedFactKeys: ["complexName", "rooms", "kitchenLivingAreaM2", "bedroomOneAreaM2", "bedroomTwoAreaM2"],
      },
      {
        angle: "LIFESTYLE",
        title: "Кухня-гостиная 19,6 м² и две отдельные спальни",
        description: "Кухня-гостиная объединяет место для приготовления еды и совместного времени, а две отдельные спальни позволяют разделить места для сна. Размеры помещений можно сопоставить с планировкой. Напишите в чат «ПЛАН», чтобы получить подробную презентацию ЖК.",
        usedFactKeys: ["kitchenLivingAreaM2", "bedroomOneAreaM2", "bedroomTwoAreaM2"],
      },
      {
        angle: "INVESTMENT",
        title: "Две спальни для раздельного сна и общая зона",
        description: "Две отдельные спальни позволяют разделить места для сна. Кухня-гостиная остаётся общей зоной. Маршрут до школы и состав White-box отделки в исходных данных не раскрыты. Напишите в чат «ПЛАН», чтобы получить подробную презентацию ЖК.",
        usedFactKeys: ["bedroomOneAreaM2", "bedroomTwoAreaM2", "kitchenLivingAreaM2"],
      },
    ],
  }),
  makeScenario({
    id: "finished-ready",
    name: "Готовая отделка и отдельные зоны",
    complex: "ЖК «Лесная линия»",
    rooms: 2,
    area: 74.2,
    floor: 7,
    floorsTotal: 18,
    priceRubles: 13800000,
    buyerBrief: {
      audienceContext: "Пара с ребёнком ищет квартиру для переезда без самостоятельного ремонта.",
      primaryGoal: "Переехать в квартиру с подтверждённой чистовой отделкой и сохранить отдельные личные комнаты и общую зону.",
      hardRequirements: ["Чистовая отделка", "Две отдельные спальни"],
      preferences: ["Встроенная кухня", "Озеленённый двор"],
      concerns: ["Какие элементы отделки и комплектации входят в передачу квартиры?"],
    },
    presentationTitle: "Подробная презентация ЖК",
    factValues: [
      ["complexName", "ЖК Лесная линия"], ["rooms", 2], ["areaM2", 74.2],
      ["floor", 7], ["floorsTotal", 18], ["priceRubles", 13800000],
      ["kitchenLivingAreaM2", 25.6], ["bedroomOneAreaM2", 15.4], ["bedroomTwoAreaM2", 13.2],
      ["finish", "чистовая"], ["floorFinish", "инженерная доска"],
      ["wallFinish", "окрашенные стены"], ["bathroomFinish", "керамогранит"],
      ["kitchen", "встроенная кухня"], ["appliances", "бытовая техника не включена"],
      ["entrance", "входная группа с консьержем"], ["courtyard", "озеленённый внутренний двор"],
      ["parkWalkTime", "8 минут пешком"], ["schoolWalkTime", "11 минут пешком"],
    ],
    displayedCharacteristics: ["2 комнаты", "74,2 м²", "7 этаж", "13 800 000 ₽", "чистовая отделка"],
    variants: [
      {
        angle: "FACT_FIRST",
        title: "Чистовая отделка и кухня-гостиная 25,6 м²",
        description: "Кухня-гостиная остаётся общей зоной для приготовления еды и совместного времени, а две отдельные спальни позволяют разделить личное пространство. В отделке подтверждены инженерная доска на полу, окрашенные стены и керамогранит в санузле. Встроенная кухня входит в комплектацию; бытовая техника не включена. В доме — входная группа с консьержем, во дворе — озеленение. До парка — 8 минут пешком, до школы — 11 минут пешком. Напишите в чат «ПЛАН», чтобы получить подробную презентацию ЖК.",
        usedFactKeys: ["kitchenLivingAreaM2", "bedroomOneAreaM2", "bedroomTwoAreaM2", "finish", "floorFinish", "wallFinish", "bathroomFinish", "kitchen", "appliances", "entrance", "courtyard", "parkWalkTime", "schoolWalkTime"],
      },
      {
        angle: "LIFESTYLE",
        title: "Кухня-гостиная 25,6 м² и две отдельные спальни",
        description: "Общая зона объединяет приготовление еды и совместное время, а две спальни остаются отдельными комнатами. Чистовая отделка включает инженерную доску, окрашенные стены и керамогранит в санузле. Встроенная кухня предусмотрена, бытовая техника не включена. Напишите в чат «ПЛАН», чтобы получить подробную презентацию ЖК.",
        usedFactKeys: ["kitchenLivingAreaM2", "bedroomOneAreaM2", "bedroomTwoAreaM2", "finish", "floorFinish", "wallFinish", "bathroomFinish", "kitchen", "appliances"],
      },
    ],
  }),
  makeScenario({
    id: "investor-incomplete",
    name: "Инвестор: данных пока недостаточно",
    complex: "ЖК «Маяк»",
    rooms: 0,
    area: 26.8,
    floor: 14,
    floorsTotal: 25,
    priceRubles: 6450000,
    buyerBrief: {
      audienceContext: "Покупатель сравнивает небольшие объекты для возможной сдачи в аренду.",
      primaryGoal: "Оценить цену входа и достаточность данных для финансового анализа.",
      hardRequirements: ["Бюджет до 6,5 млн ₽"],
      preferences: ["Близость к университету"],
      concerns: ["Арендная ставка", "Вакантность", "Налоги и расходы на управление", "Окупаемость"],
    },
    presentationTitle: "Подробная презентация ЖК",
    factValues: [
      ["complexName", "ЖК Маяк"], ["areaM2", 26.8], ["floor", 14],
      ["floorsTotal", 25], ["priceRubles", 6450000], ["universityDistanceM", 900],
    ],
    displayedCharacteristics: ["Студия", "26,8 м²", "14 этаж", "6 450 000 ₽"],
    variants: [
      {
        angle: "FACT_FIRST",
        title: "Студия: до университета 900 м",
        description: "До университета — 900 м. Расстояние само по себе не подтверждает время пешком или удобство маршрута. Арендный спрос и финансовый результат по имеющимся данным не определяются. Напишите в чат «СРАВНЕНИЕ», чтобы получить подробную презентацию ЖК.",
        usedFactKeys: ["complexName", "areaM2", "floor", "universityDistanceM"],
      },
      {
        angle: "LIFESTYLE",
        title: "До университета 900 м: студия",
        description: "Университет находится в 900 м от проекта. Расстояние дано без маршрута, поэтому время пешком и удобство доступа не подтверждены. Напишите в чат «СРАВНЕНИЕ», чтобы получить подробную презентацию ЖК.",
        usedFactKeys: ["universityDistanceM"],
      },
      {
        angle: "INVESTMENT",
        title: "900 м до университета: студия",
        description: "Для оценки окупаемости пока не хватает арендной ставки, данных о вакантности и расходов на владение. Известные параметры объекта не позволяют самостоятельно сделать вывод о доходности. Напишите в чат «СРАВНЕНИЕ», чтобы получить подробную презентацию ЖК.",
        strategyMap: { buyerNeed: "Сравнить объект с точки зрения инвестиционного решения", primaryArgument: "Отделить известные параметры объекта от отсутствующих данных для расчёта окупаемости", supportingFactKeys: ["priceRubles", "universityDistanceM"], objectionAddressed: null, narrativeLogic: "Сначала обозначить недостающие данные для финансовой оценки, затем отделить их от подтверждённых параметров и не делать вывод о доходности." },
        usedFactKeys: ["priceRubles", "universityDistanceM"],
      },
    ],
  }),
];

function scenarioById(id: string): Scenario {
  const scenario = scenarios.find((item) => item.id === id);
  if (!scenario) throw new Error("Неизвестный синтетический сценарий");
  return scenario;
}

class DeterministicSyntheticCopywriter implements CopywriterModel {
  constructor(private readonly scenario: Scenario) {}
  async generate(input: Parameters<CopywriterModel["generate"]>[0]): Promise<CopyVariant[]> {
    const required = this.scenario.facts.map((fact) => fact.key);
    if (required.some((key) => !(key in input.allowedFacts))) {
      throw new Error("Synthetic demo fixture is incomplete");
    }
    return input.requiredAngles.map((angle) => {
      const variant = this.scenario.variants.find((item) => item.angle === angle);
      if (!variant) throw new Error("Synthetic demo angle is not configured: " + angle);
      return structuredClone(variant);
    });
  }
}

async function reviewScenario(scenario: Scenario) {
  const requiredAngles = requiredNewBuildCopyAngles(scenario.facts, scenario.buyerBrief);
  const allAngles = ["FACT_FIRST", "LIFESTYLE", "INVESTMENT"] as const;
  const withheldAngles = allAngles
    .filter((angle) => !requiredAngles.includes(angle))
    .map((angle) => ({
      angle,
      reason: angle === "LIFESTYLE"
        ? "Нет подтверждённой функциональной особенности, на которой можно построить практический сценарий."
        : "Buyer Brief не задаёт инвестиционную или финансовую цель; не следует создавать инвестиционную подачу только из-за цены.",
    }));
  const reviewed = await createReviewedVariants(new DeterministicSyntheticCopywriter(scenario), {
    property: scenario.property,
    facts: scenario.facts,
    newBuild: true,
    buyerBrief: scenario.buyerBrief,
    displayedCharacteristics: scenario.displayedCharacteristics,
    requiredAngles,
  });
  return {
    id: scenario.id,
    withheldAngles,
    name: scenario.name,
    fixture: {
      name: scenario.name + " — " + scenario.property.complex,
      label: "СИНТЕТИЧЕСКИЕ ДАННЫЕ · НЕ ДЛЯ ПУБЛИКАЦИИ",
      buyerBrief: scenario.buyerBrief,
      leadMagnet: {
        title: scenario.presentationTitle,
        readiness: "OWNER_MANAGED_PRESENTATION_CTA_ONLY",
      },
      firstReply: buildSyntheticFirstReply({
        scenarioId: scenario.id,
        leadMagnetTitle: scenario.presentationTitle,
        facts: scenario.facts,
      }),
      property: {
        rooms: scenario.property.rooms,
        areaM2: scenario.property.areaM2,
        floor: scenario.property.floor,
        floorsTotal: scenario.property.floorsTotal,
        priceRub: scenario.property.priceKopecks! / 100,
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
  };
}

/**
 * Runs three deterministic, fictional buyer scenarios through the existing pipeline.
 * It never calls a network model, persists content, or approves publication.
 */
export async function runSyntheticContentStudioDemo() {
  const reviewedScenarios = await Promise.all(scenarios.map(reviewScenario));
  const primary = reviewedScenarios[0]!;
  return {
    ...primary,
    scenarios: reviewedScenarios,
    model: "deterministic-synthetic-demo",
    note: "Три локальных сценария используют существующие генератор, Copy Critic и acceptance gate. Данные вымышлены; черновики не сохраняются и не публикуются. READY_FOR_COPY не означает READY_FOR_PUBLISH.",
  };
}

export async function reviewSyntheticContentStudioEdit(input: {
  scenarioId?: string;
  angle: CopyVariant["angle"];
  title: string;
  description: string;
}) {
  if (input.title.length > 180 || input.description.length > 5_000) {
    throw new Error("Редакция слишком длинная для демонстрационного сценария");
  }
  const scenario = scenarioById(input.scenarioId ?? "first-home");
  const generated = await createReviewedVariants(new DeterministicSyntheticCopywriter(scenario), {
    property: scenario.property,
    facts: scenario.facts,
    newBuild: true,
    buyerBrief: scenario.buyerBrief,
    displayedCharacteristics: scenario.displayedCharacteristics,
    requiredAngles: requiredNewBuildCopyAngles(scenario.facts, scenario.buyerBrief),
  });
  const selected = generated.find((item) => item.angle === input.angle);
  if (!selected) throw new Error("Неизвестный угол объявления");
  const content = structuredClone(selected.content);
  content.title = input.title;
  content.description = input.description;
  const critique = critiqueCopy(content, scenario.facts, undefined, {
    newBuild: true,
    angle: input.angle,
    buyerBrief: scenario.buyerBrief,
    displayedCharacteristics: scenario.displayedCharacteristics,
  });
  const newBuildAcceptance = evaluateNewBuildCopyAcceptance({
    content,
    facts: scenario.facts,
    buyerBrief: scenario.buyerBrief,
  });
  content.complianceStatus =
    critique.verdict === "BLOCK" ? "BLOCKED" :
    critique.verdict === "REVIEW" || critique.angleConformance?.status === "REVIEW" ? "REVIEW" : "PASSED";
  // Acceptance findings are shown as editorial guidance, not a publication gate.
  return {
    scenarioId: scenario.id,
    angle: input.angle,
    title: content.title,
    description: content.description,
    complianceStatus: content.complianceStatus,
    critique,
    newBuildAcceptance,
    saved: false,
    published: false,
    note: "Отредактированный текст повторно оценён редактором. Результат не сохраняется и не публикуется.",
  };
}
