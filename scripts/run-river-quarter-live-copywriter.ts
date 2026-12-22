import { OpenAICopywriterModel } from "../src/integrations/openai/openai-copywriter-model.js";

const apiKey = process.env.OPENAI_API_KEY;
if (!apiKey) {
  throw new Error("OPENAI_API_KEY is required. This script makes one live OpenAI Responses API request.");
}

const modelName = process.env.OPENAI_MODEL ?? "gpt-4.1-mini";
const model = new OpenAICopywriterModel(apiKey, modelName, 60_000);

// Entire fixture is synthetic. It is not a real buyer interview or agency employee profile.
const allowedFacts = {
  complexName: "ЖК «Речной квартал»",
  priceRub: 12_400_000,
  totalAreaM2: 61.4,
  roomCount: 2,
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
    "ЖК «Речной квартал»",
    "2 комнаты",
    "61,4 м²",
    "12 400 000 ₽",
    "White-box",
    "IV квартал 2027 года",
  ],
  buyerBrief,
  brokerPersona,
  requiredAngles: ["FACT_FIRST", "LIFESTYLE", "INVESTMENT"],
});

const normalize = (value: string): string => value.toLocaleLowerCase("ru").replace(/ё/g, "е");
const diagnostics = variants.map((variant) => {
  const description = normalize(variant.description);
  const title = normalize(variant.title);
  const lastSentence = (variant.description.split(/(?<=[.!?])\s+/u).at(-1) ?? "").toLocaleLowerCase("ru");
  return {
    angle: variant.angle,
    brokerNamedInDescription: description.includes(normalize(brokerPersona.fullName)),
    complexNameRepeatedInTitleOrDescription:
      title.includes(normalize("Речной квартал")) || description.includes(normalize("Речной квартал")),
    priceRepeatedInTitleOrDescription:
      /12[\s\u00a0]?400[\s\u00a0]?000|12[,.]4\s*млн/u.test(title + " " + description),
    presentationMentioned: /презентац/iu.test(variant.description),
    presentationIsInFinalSentence: /презентац/iu.test(lastSentence),
    description: variant.description,
  };
});

const report = {
  mode: "ONE_LIVE_OPENAI_REQUEST",
  fixture: "SYNTHETIC_RIVER_QUARTER",
  model: modelName,
  generatedAt: new Date().toISOString(),
  brokerProfileIsSynthetic: true,
  buyerBriefIsSynthetic: true,
  variants,
  diagnostics,
};

process.stdout.write(JSON.stringify(report, null, 2) + "\n");
