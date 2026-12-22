import { OpenAICopywriterModel } from "../src/integrations/openai/openai-copywriter-model.js";

const apiKey = process.env.OPENAI_API_KEY;
if (!apiKey) {
  throw new Error("OPENAI_API_KEY is required. This script makes one live OpenAI Responses API request.");
}

const model = new OpenAICopywriterModel(
  apiKey,
  process.env.OPENAI_MODEL ?? "gpt-4.1-mini",
  60_000,
);

// Entire fixture is synthetic. It is not a real buyer interview or agency employee profile.
const allowedFacts = {
  bedroom1AreaM2: 14.2,
  bedroom2AreaM2: 11.8,
  kitchenLivingAreaM2: 19.6,
  storageRoom: "Есть кладовая",
  courtyardCars: "Двор без автомобилей",
  finishType: "White-box",
  handover: "IV квартал 2027 года",
} as const;

const buyerBrief = {
  audienceContext: "Синтетический сценарий: семья с одним ребёнком.",
  situation: "Семья переезжает из однокомнатной квартиры.",
  trigger: "Нужно организовать отдельные спальные места и общую зону.",
  primaryGoal: "Понять, позволяют ли две отдельные спальни организовать раздельные спальные места для родителей и ребёнка.",
  hardRequirements: ["Две отдельные спальни"],
  preferences: ["Наличие места для хранения"],
  concerns: ["Состав работ, входящих в отделку White-box, нужно уточнить по спецификации."],
  reportedStatements: [],
  observedActions: [],
  inferences: [],
  hypotheses: ["Семье может быть важно сохранить общую зону для совместного времени."],
} as const;

const brokerPersona = {
  fullName: "Тестовый брокер",
  role: "менеджер по недвижимости",
  companyName: "Тестовое агентство",
  responsibility: "консультация по объекту и подбору квартиры",
} as const;

const variants = await model.generate({
  newBuild: true,
  allowedFacts,
  displayedCharacteristics: [
    "Количество комнат",
    "Общая площадь",
    "Цена",
    "ЖК",
    "Отделка",
    "Срок сдачи",
  ],
  buyerBrief,
  brokerPersona,
  requiredAngles: ["FACT_FIRST", "LIFESTYLE", "INVESTMENT"],
});

const report = {
  mode: "ONE_LIVE_OPENAI_REQUEST",
  fixture: "SYNTHETIC_RIVER_QUARTER",
  model: process.env.OPENAI_MODEL ?? "gpt-4.1-mini",
  generatedAt: new Date().toISOString(),
  brokerProfileIsSynthetic: true,
  buyerBriefIsSynthetic: true,
  variants,
};

process.stdout.write(JSON.stringify(report, null, 2) + "\n");
