import type { Property } from "../../domain/model.js";
import type { VerifiedPropertyFact } from "./content-engine.js";
import type { ReadyLeadMagnet } from "./description-intelligence.js";
import type { CopyVariant, CopywriterModel } from "./ai-copywriter.js";
import { createReviewedVariants } from "./content-pipeline.js";
import { critiqueCopy } from "./copy-critic.js";
import { evaluateNewBuildCopyAcceptance } from "./newbuild-copy-acceptance.js";
import { buildSyntheticFirstReply } from "./synthetic-first-reply.js";

const observedAt = "2026-12-19T00:00:00.000Z";
const provenance = {
  source: "operator" as const,
  observedAt,
  verifiedAt: observedAt,
  sourceRecordId: "synthetic-demo-only",
};

type ScenarioId = "first-home" | "family" | "investor-incomplete";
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
  leadMagnetAssets: ReadyLeadMagnet[];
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
  leadMagnetAsset: ReadyLeadMagnet;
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
    leadMagnetAssets: [input.leadMagnetAsset],
    variants: input.variants.map((variant) => {
      const openingArgument = (variant.description.split(/(?<=[.!?])\\s+/u)[0] ?? variant.description).trim();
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
    leadMagnetAsset: { kind: "PRESENTATION", title: "Планировка и сведения об отделке", ready: true, approved: true, deliverable: true, deliverySla: "в течение 15 минут", deliverableSummary: "планировку с размерами и типом отделки" },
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
        title: "ЖК Северный парк: 1-комнатная квартира",
        description: "Кухня-гостиная 16,8 м² и отдельная спальня 10,4 м² дают два самостоятельных пространства вместо одной общей комнаты. Напишите в чат «ПЛАН», чтобы получить презентацию: планировку с размерами и типом отделки, в течение 15 минут.",
        usedFactKeys: ["complexName", "rooms", "kitchenAreaM2", "bedroomAreaM2"],
        strategyMap: { buyerNeed: null, primaryArgument: "Отдельная спальня отвечает обязательному требованию первой покупки.", supportingFactKeys: ["kitchenAreaM2", "bedroomAreaM2"], objectionAddressed: null, narrativeLogic: "Сначала показать разделение зон, затем предложить обсудить планировку." },
      },
      {
        angle: "LIFESTYLE",
        title: "Отдельная спальня и своя общая зона",
        description: "Кухня-гостиная 16,8 м² подходит для приготовления еды и отдыха, а отдельная спальня 10,4 м² остаётся самостоятельным местом для сна. Такое разделение особенно важно, когда покупатель переезжает из аренды и выбирает первое собственное жильё. Напишите в чат «ПЛАН», чтобы получить презентацию: планировку с размерами и типом отделки, в течение 15 минут.",
        usedFactKeys: ["kitchenAreaM2", "bedroomAreaM2"],
      },
      {
        angle: "INVESTMENT",
        title: "Параметры покупки в ЖК Северный парк",
        description: "Для оценки покупки можно начать с планировки: отдельная спальня 10,4 м² и кухня-гостиная 16,8 м². До финансового решения отдельно сопоставьте первоначальный взнос, ипотечный платёж и остальные расходы. Напишите в чат «ПЛАН», чтобы получить презентацию: планировку с размерами и типом отделки, в течение 15 минут.",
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
    leadMagnetAsset: { kind: "PRESENTATION", title: "Схема семейной планировки", ready: true, approved: true, deliverable: true, deliverySla: "в течение 15 минут", deliverableSummary: "схему планировки с размерами и распределением комнат" },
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
        title: "ЖК Речной квартал: две отдельные спальни",
        description: "Планировка предусматривает две спальни и общую кухню-гостиную. Это позволяет не превращать общую комнату в единственное пространство для всех домашних сценариев. Напишите в чат «ПЛАН», чтобы получить презентацию: схему планировки с размерами и распределением комнат, в течение 15 минут.",
        usedFactKeys: ["complexName", "rooms", "kitchenLivingAreaM2", "bedroomOneAreaM2", "bedroomTwoAreaM2"],
      },
      {
        angle: "LIFESTYLE",
        title: "Общая зона и две отдельные комнаты",
        description: "Кухня-гостиная 19,6 м² может стать общей зоной для еды и отдыха. Спальни 14,2 м² и 11,8 м² остаются отдельными комнатами — у каждого сценария есть своё пространство. Напишите в чат «ПЛАН», чтобы получить презентацию: схему планировки с размерами и распределением комнат, в течение 15 минут.",
        usedFactKeys: ["kitchenLivingAreaM2", "bedroomOneAreaM2", "bedroomTwoAreaM2"],
      },
      {
        angle: "INVESTMENT",
        title: "Сопоставьте параметры семейной покупки",
        description: "Перед финансовым решением важно отдельно оценить цену, расходы на сделку и условия финансирования. По самой планировке подтверждены две отдельные спальни и общая кухня-гостиная; данных об инвестиционной доходности нет. Напишите в чат «ПЛАН», чтобы получить презентацию: схему планировки с размерами и распределением комнат, в течение 15 минут.",
        usedFactKeys: ["bedroomOneAreaM2", "bedroomTwoAreaM2", "kitchenLivingAreaM2"],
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
    leadMagnetAsset: { kind: "PRESENTATION", title: "Таблица параметров для инвестиционного анализа", ready: true, approved: true, deliverable: true, deliverySla: "в течение 15 минут", deliverableSummary: "таблицу исходных параметров и недостающих показателей для анализа" },
    factValues: [
      ["complexName", "ЖК Маяк"], ["areaM2", 26.8], ["floor", 14],
      ["floorsTotal", 25], ["priceRubles", 6450000], ["universityDistanceM", 900],
    ],
    displayedCharacteristics: ["Студия", "26,8 м²", "14 этаж", "6 450 000 ₽"],
    variants: [
      {
        angle: "FACT_FIRST",
        title: "ЖК Маяк: студия с параметрами для сравнения",
        description: "Университет указан на расстоянии 900 м от комплекса. Это один из исходных параметров для дальнейшего сравнения локации; время в пути и арендный спрос не подтверждены. Напишите в чат «СРАВНЕНИЕ», чтобы получить презентацию: таблицу исходных параметров и недостающих показателей для анализа, в течение 15 минут.",
        usedFactKeys: ["complexName", "areaM2", "floor", "universityDistanceM"],
      },
      {
        angle: "LIFESTYLE",
        title: "Компактный формат рядом с университетом",
        description: "Расстояние до университета в исходных данных — 900 м. Этого недостаточно, чтобы утверждать конкретное время пешего пути или удобство маршрута, но параметр можно включить в сравнение локаций. Напишите в чат «СРАВНЕНИЕ», чтобы получить презентацию: таблицу исходных параметров и недостающих показателей для анализа, в течение 15 минут.",
        usedFactKeys: ["universityDistanceM"],
      },
      {
        angle: "INVESTMENT",
        title: "Цена входа известна, доходность — нет",
        description: "Для предварительного анализа известны цена объекта и расстояние до университета — 900 м. Данных об арендной ставке, вакантности, налогах, управлении и расходах пока нет, поэтому вывод об окупаемости делать рано. Напишите в чат «СРАВНЕНИЕ», чтобы получить презентацию: таблицу исходных параметров и недостающих показателей для анализа, в течение 15 минут.",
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
  const reviewed = await createReviewedVariants(new DeterministicSyntheticCopywriter(scenario), {
    property: scenario.property,
    facts: scenario.facts,
    newBuild: true,
    buyerBrief: scenario.buyerBrief,
    leadMagnetAssets: scenario.leadMagnetAssets,
    displayedCharacteristics: scenario.displayedCharacteristics,
  });
  return {
    id: scenario.id,
    name: scenario.name,
    fixture: {
      name: scenario.name + " — " + scenario.property.complex,
      label: "СИНТЕТИЧЕСКИЕ ДАННЫЕ · НЕ ДЛЯ ПУБЛИКАЦИИ",
      buyerBrief: scenario.buyerBrief,
      leadMagnet: {
        title: scenario.leadMagnetAssets[0]?.title,
        deliverableSummary: scenario.leadMagnetAssets[0]?.deliverableSummary,
        deliverySla: scenario.leadMagnetAssets[0]?.deliverySla,
        readiness: "SYNTHETIC_READY_FOR_TEST_ONLY",
      },
      firstReply: buildSyntheticFirstReply({
        scenarioId: scenario.id,
        leadMagnetTitle: scenario.leadMagnetAssets[0]!.title,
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
    leadMagnetAssets: scenario.leadMagnetAssets,
    displayedCharacteristics: scenario.displayedCharacteristics,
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
    leadMagnetAssets: scenario.leadMagnetAssets,
    displayedCharacteristics: scenario.displayedCharacteristics,
  });
  const newBuildAcceptance = evaluateNewBuildCopyAcceptance({
    content,
    facts: scenario.facts,
    buyerBrief: scenario.buyerBrief,
    leadMagnetAssets: scenario.leadMagnetAssets,
  });
  content.complianceStatus =
    critique.verdict === "BLOCK" ? "BLOCKED" :
    critique.verdict === "REVIEW" || critique.angleConformance?.status === "REVIEW" ? "REVIEW" : "PASSED";
  if (newBuildAcceptance.status !== "READY") content.complianceStatus = "BLOCKED";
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
    note: "Отредактированный текст повторно прошёл существующий Copy Critic и acceptance gate. Результат не сохраняется и не публикуется.",
  };
}
