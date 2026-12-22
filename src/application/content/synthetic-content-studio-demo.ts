import type { Property } from "../../domain/model.js";
import type { VerifiedPropertyFact } from "./content-engine.js";
import type { BrokerProfile, CopyVariant, CopywriterModel } from "./ai-copywriter.js";
import { createReviewedVariants } from "./content-pipeline.js";
import { critiqueCopy, requiredNewBuildCopyAngles } from "./copy-critic.js";
import { evaluateNewBuildCopyAcceptance } from "./newbuild-copy-acceptance.js";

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
  brokerProfile: BrokerProfile;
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
  variants: CopyVariant[];
  withheldAngles: Array<{ angle: CopyVariant["angle"]; reason: string }>;
};

function makeScenario(input: {
  id: ScenarioId;
  name: string;
  brokerProfile: BrokerProfile;
  complex: string;
  rooms: number;
  area: number;
  floor: number;
  floorsTotal: number;
  priceRubles: number;
  buyerBrief: Scenario["buyerBrief"];
  factValues: Array<[string, string | number]>;
  displayedCharacteristics: string[];
  variants: CopyVariant[];
  withheldAngles: Array<{ angle: CopyVariant["angle"]; reason: string }>;
}): Scenario {
  return {
    id: input.id,
    name: input.name,
    brokerProfile: input.brokerProfile,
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
    withheldAngles: input.withheldAngles,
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
    brokerProfile: { name: "Анна Соколова", role: "брокер по новостройкам", responsibility: "лично разберу планировку и сопоставлю отдельную спальню и общую зону с вашим запросом" },
    complex: "ЖК «Северный парк»",
    rooms: 1,
    area: 33.2,
    floor: 2,
    floorsTotal: 24,
    priceRubles: 5140000,
    buyerBrief: {
      audienceContext: "Первая самостоятельная покупка; сейчас покупатель арендует жильё.",
      primaryGoal: "Найти компактную квартиру с отдельной спальней и отдельной общей зоной для готовки и отдыха в понятном бюджете.",
      hardRequirements: ["Отдельная спальня", "Отдельная общая зона для готовки и отдыха", "Цена не выше 5,3 млн ₽"],
      preferences: ["Лоджия", "Невысокий этаж"],
      concerns: ["Что входит в черновую отделку?", "Какой будет ежемесячный ипотечный платёж?"],
    },
    factValues: [
      ["rooms", 1], ["areaM2", 33.2], ["floor", 2], ["floorsTotal", 24],
      ["kitchenAreaM2", 16.8], ["bedroomAreaM2", 10.4], ["loggia", "есть"],
      ["finish", "черновая"], ["priceRubles", 5140000], ["delivery", "I квартал 2028 года"],
      ["complexName", "ЖК Северный парк"],
    ],
    displayedCharacteristics: ["1 комната", "33,2 м²", "2 этаж", "5 140 000 ₽", "черновая отделка"],
    withheldAngles: [
      { angle: "INVESTMENT", reason: "Buyer Brief описывает первую покупку для собственного проживания, а не инвестиционную или арендную задачу." },
    ],
    variants: [
      {
        angle: "FACT_FIRST",
        title: "Отдельная спальня 10,4 м² · ЖК «Северный парк»",
        description: "В ЖК «Северный парк» отдельная спальня 10,4 м². Для пары, которой важно разделить личную и общую зоны, она помогает отделить место для сна; кухня-гостиная 16,8 м² остаётся общей зоной. Сдача запланирована на I квартал 2028 года. Напишите в чат «ПРЕЗЕНТАЦИЯ», чтобы запросить подробную презентацию ЖК.",
        usedFactKeys: ["complexName", "kitchenAreaM2", "bedroomAreaM2", "delivery"],
        strategyMap: { buyerNeed: null, primaryArgument: "Для пары, которой важно разделить личную и общую зоны, отдельная спальня 10,4 м² помогает отделить место для сна.", supportingFactKeys: ["bedroomAreaM2"], objectionAddressed: null, narrativeLogic: "Сначала показать отдельную спальню как ключевое требование, затем пояснить отделение места для сна от кухни." },
      },
      {
        angle: "LIFESTYLE",
        title: "Кухня-гостиная 16,8 м² — ЖК «Северный парк»",
        description: "В ЖК «Северный парк» отдельная спальня 10,4 м² подойдёт паре, которой важно сохранить личную зону. Кухня-гостиная остаётся общей зоной для готовки и отдыха. Сдача запланирована на I квартал 2028 года. Напишите в чат «ПРЕЗЕНТАЦИЯ», чтобы запросить подробную презентацию ЖК.",
        usedFactKeys: ["complexName", "kitchenAreaM2", "bedroomAreaM2", "delivery"],
        strategyMap: { buyerNeed: null, primaryArgument: "Кухня-гостиная 16,8 м² сохраняет отдельную спальню для сна.", supportingFactKeys: ["kitchenAreaM2", "bedroomAreaM2"], objectionAddressed: null, narrativeLogic: "Начать с общей зоны, затем показать, что место для сна вынесено в отдельную комнату." },
      },
    ],
  }),
  makeScenario({
    id: "family",
    name: "Семья с ребёнком",
    brokerProfile: { name: "Анна Соколова", role: "брокер по новостройкам", responsibility: "лично сопоставлю планировку с потребностью семьи в отдельных спальнях и общем пространстве" },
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
    factValues: [
      ["complexName", "ЖК Речной квартал"], ["rooms", 2], ["areaM2", 61.4],
      ["floor", 5], ["floorsTotal", 17], ["kitchenLivingAreaM2", 19.6],
      ["bedroomOneAreaM2", 14.2], ["bedroomTwoAreaM2", 11.8],
      ["storage", "есть"], ["courtyard", "двор без машин"], ["finish", "white-box"],
      ["priceRubles", 12400000], ["delivery", "IV квартал 2027 года"],
    ],
    displayedCharacteristics: ["2 комнаты", "61,4 м²", "5 этаж", "12 400 000 ₽", "white-box"],
    withheldAngles: [
      { angle: "INVESTMENT", reason: "Buyer Brief описывает переезд семьи для собственного проживания; инвестиционная подача подменяла бы задачу покупателя." },
    ],
    variants: [
      {
        angle: "FACT_FIRST",
        title: "Спальня 14,2 м² · ЖК «Речной квартал»",
        description: "В ЖК «Речной квартал» для семьи, которой важно разделить личные зоны, вторая спальня 11,8 м² даёт отдельное место для сна. Кухня-гостиная 19,6 м² остаётся общей зоной. Сдача запланирована на IV квартал 2027 года. Напишите в чат «ПРЕЗЕНТАЦИЯ», чтобы запросить подробную презентацию ЖК.",
        usedFactKeys: ["complexName", "kitchenLivingAreaM2", "bedroomOneAreaM2", "bedroomTwoAreaM2", "delivery"],
        strategyMap: { buyerNeed: null, primaryArgument: "Две отдельные спальни 14,2 м² и 11,8 м² дают семье личные комнаты, а кухня-гостиная 19,6 м² остаётся общей зоной.", supportingFactKeys: ["bedroomOneAreaM2", "bedroomTwoAreaM2"], objectionAddressed: null, narrativeLogic: "Сначала показать разделение личных комнат, затем обозначить отдельное общее пространство семьи." },
      },
      {
        angle: "LIFESTYLE",
        title: "Кухня-гостиная 19,6 м² · две спальни",
        description: "В ЖК «Речной квартал» для семьи, которой важно сохранить отдельные личные зоны, спальни 14,2 м² и 11,8 м² позволяют разделить места для сна. Кухня-гостиная остаётся общей зоной для совместных занятий. Сдача запланирована на IV квартал 2027 года. Напишите в чат «ПРЕЗЕНТАЦИЯ», чтобы запросить подробную презентацию ЖК.",
        usedFactKeys: ["complexName", "kitchenLivingAreaM2", "bedroomOneAreaM2", "bedroomTwoAreaM2", "delivery"],
        strategyMap: { buyerNeed: null, primaryArgument: "Кухня-гостиная 19,6 м² предназначена для общего времени, а спальни 14,2 м² и 11,8 м² остаются отдельными комнатами.", supportingFactKeys: ["kitchenLivingAreaM2", "bedroomOneAreaM2", "bedroomTwoAreaM2"], objectionAddressed: null, narrativeLogic: "Начать с общего пространства и объяснить его практическую роль рядом с отдельными спальнями." },
      },
    ],
  }),
  makeScenario({
    id: "investor-incomplete",
    name: "Инвестор: данных пока недостаточно",
    brokerProfile: { name: "Анна Соколова", role: "брокер по новостройкам", responsibility: "отделю подтверждённые параметры объекта от данных, которых не хватает для расчёта аренды и окупаемости" },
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
    factValues: [
      ["complexName", "ЖК Маяк"], ["areaM2", 26.8], ["floor", 14],
      ["floorsTotal", 25], ["priceRubles", 6450000], ["universityDistanceM", 900],
    ],
    displayedCharacteristics: ["Студия", "26,8 м²", "14 этаж", "6 450 000 ₽"],
    withheldAngles: [
      { angle: "LIFESTYLE", reason: "Единственный релевантный факт о локации — расстояние 900 м до университета; без маршрута или другой повседневной особенности lifestyle-вывод был бы натяжкой." },
    ],
    variants: [
      {
        angle: "FACT_FIRST",
        title: "900 м до университета · ЖК «Маяк»",
        description: "В ЖК «Маяк» для покупателя, которому важно сопоставить локацию с бюджетом, 900 м до университета — ориентир. Это не доказательство арендного спроса. Напишите в чат «ПРЕЗЕНТАЦИЯ», чтобы запросить подробную презентацию ЖК.",
        usedFactKeys: ["complexName", "universityDistanceM"],
        strategyMap: { buyerNeed: null, primaryArgument: "Для покупателя, которому важно сопоставить локацию с бюджетом, 900 м до университета — ориентир, но не доказательство арендного спроса.", supportingFactKeys: ["universityDistanceM"], objectionAddressed: null, narrativeLogic: "Сначала сопоставить известные параметры лота и расположения, затем отделить их от неподтверждённого спроса." },
      },
      {
        angle: "INVESTMENT",
        title: "900 м до университета · ЖК «Маяк»",
        description: "В ЖК «Маяк» 900 м до университета — ориентир для покупателя, которому важно сравнить локации под аренду. Это не доказательство спроса. Без данных об арендной ставке, вакантности, налогах и расходах на управление окупаемость оценить нельзя. Напишите в чат «ПРЕЗЕНТАЦИЯ», чтобы запросить подробную презентацию ЖК.",
        usedFactKeys: ["complexName", "universityDistanceM"],
        strategyMap: { buyerNeed: null, primaryArgument: "Для покупателя, который сравнивает локации, 900 м до университета — ориентир для оценки расположения.", supportingFactKeys: ["universityDistanceM"], objectionAddressed: null, narrativeLogic: "Назвать подтверждённый ориентир локации и сразу обозначить, каких финансовых данных не хватает для оценки окупаемости." },
      },
    ],
  }),
];
function requiredAnglesForScenario(scenario: Scenario): CopyVariant["angle"][] {
  return requiredNewBuildCopyAngles(scenario.facts, scenario.buyerBrief)
    .filter((angle) => !scenario.withheldAngles.some((item) => item.angle === angle));
}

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
      if (!input.brokerProfile) throw new Error("Synthetic demo broker profile is missing");
      const brokerStatement = `За разбор этого варианта отвечаю я — ${input.brokerProfile.name}, ${input.brokerProfile.role}. ${input.brokerProfile.responsibility}.`;
      const cta = /(Напишите в чат «ПРЕЗЕНТАЦИЯ», чтобы запросить подробную презентацию ЖК\.)$/u;
      if (!cta.test(variant.description)) throw new Error("Synthetic demo presentation CTA is missing");
      return { ...structuredClone(variant), description: variant.description.replace(cta, `${brokerStatement} $1`) };
    });
  }
}

async function reviewScenario(scenario: Scenario) {
  const reviewed = await createReviewedVariants(new DeterministicSyntheticCopywriter(scenario), {
    property: scenario.property,
    audience: scenario.buyerBrief.audienceContext,
    requiredAngles: requiredAnglesForScenario(scenario),
    facts: scenario.facts,
    newBuild: true,
    buyerBrief: scenario.buyerBrief,
    brokerProfile: scenario.brokerProfile,
    displayedCharacteristics: scenario.displayedCharacteristics,
  });
  return {
    id: scenario.id,
    name: scenario.name,
    withheldAngles: scenario.withheldAngles,
    fixture: {
      name: scenario.name + " — " + scenario.property.complex,
      label: "СИНТЕТИЧЕСКИЕ ДАННЫЕ · НЕ ДЛЯ ПУБЛИКАЦИИ",
      buyerBrief: scenario.buyerBrief,
      brokerProfile: scenario.brokerProfile,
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
    requiredAngles: requiredAnglesForScenario(scenario),
    facts: scenario.facts,
    newBuild: true,
    buyerBrief: scenario.buyerBrief,
    brokerProfile: scenario.brokerProfile,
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
