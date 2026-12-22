import assert from "node:assert/strict";
import test from "node:test";
import { createReviewedVariants, rankReviewedVariants, type ReviewedContent } from "../src/application/content/content-pipeline.js";
import { analyzeDescriptionIntelligence } from "../src/application/content/description-intelligence.js";
import { critiqueCopy, requiredNewBuildCopyAngles } from "../src/application/content/copy-critic.js";
import { generateCopyVariants, type CopywriterModel } from "../src/application/content/ai-copywriter.js";
import { isVerifiedFactExpressedInText } from "../src/application/content/semantic-intelligence.js";

const property = {
  id: "p1", propertyType: "apartment", status: "AVAILABLE",
  features: [], advantages: [], disadvantages: [], infrastructureFacts: [],
  transportFacts: [], targetAudiences: [], provenance: {},
  createdAt: "2026-10-29T00:00:00Z", updatedAt: "2026-10-29T00:00:00Z",
} as const;

test("passport copy angles are limited to evidence-backed buyer-relevant alternatives", () => {
  const provenance = {
    source: "operator" as const,
    observedAt: "2026-12-19T00:00:00Z",
    verifiedAt: "2026-12-19T00:00:00Z",
  };
  const facts = [
    { key: "areaM2", value: 42.6, provenance },
    { key: "kitchenAreaM2", value: 18.2, provenance },
    { key: "priceRubles", value: 12400000, provenance },
  ];
  assert.deepEqual(
    requiredNewBuildCopyAngles(facts),
    ["FACT_FIRST", "LIFESTYLE"],
    "without a Buyer Brief, verified layout facts may support lifestyle but price alone must not imply investment intent",
  );
  assert.deepEqual(
    requiredNewBuildCopyAngles(facts, { primaryGoal: "Оценить цену входа для сдачи в аренду" }),
    ["FACT_FIRST", "LIFESTYLE", "INVESTMENT"],
  );
  assert.deepEqual(
    requiredNewBuildCopyAngles(facts, {
      audienceContext: "Покупатель сравнивает небольшие квартиры для возможной сдачи в аренду",
      primaryGoal: "Понять, достаточно ли исходных параметров для финансового анализа",
    }),
    ["FACT_FIRST", "LIFESTYLE", "INVESTMENT"],
    "rental intent expressed as «возможной сдачи в аренду» must select the investment angle",
  );
  assert.deepEqual(
    requiredNewBuildCopyAngles([{ key: "areaM2", value: 42.6, provenance }], {
      primaryGoal: "Найти квартиру для собственного проживания",
    }),
    ["FACT_FIRST"],
  );
  assert.deepEqual(
    requiredNewBuildCopyAngles(facts, { primaryGoal: "Найти квартиру для собственного проживания" }),
    ["FACT_FIRST", "LIFESTYLE"],
  );
  assert.deepEqual(
    requiredNewBuildCopyAngles(facts, {
      primaryGoal: "Найти квартиру для собственного проживания",
      concerns: ["Не хочу сдавать квартиру в аренду и заниматься арендаторами"],
    }),
    ["FACT_FIRST", "LIFESTYLE"],
  );
  assert.deepEqual(
    requiredNewBuildCopyAngles(facts, {
      primaryGoal: "Сравнить варианты покупки",
      financialContext: "Рассматриваю инвестицию в квартиру для получения арендного дохода",
      reportedStatements: ["Хочу понять потенциальную доходность объекта"],
    }),
    ["FACT_FIRST", "LIFESTYLE", "INVESTMENT"],
  );
  assert.deepEqual(
    requiredNewBuildCopyAngles([
      { key: "lot.kitchen_area", value: 18.2, provenance },
      { key: "lot.price", value: 12400000, provenance },
      { key: "lot.layout", value: "Кухня-гостиная", provenance },
    ], { primaryGoal: "Оценить инвестиционную доходность и аренду" }),
    ["FACT_FIRST", "LIFESTYLE", "INVESTMENT"],
  );
});

test("explicit new-build classification and displayed characteristics reach the model", async () => {
  let received: { newBuild?: boolean; displayedCharacteristics?: readonly string[] } | undefined;
  const model: CopywriterModel = {
    async generate(input) {
      received = input;
      return [];
    },
  };
  const displayedCharacteristics = ["42,6 м²", "4 этаж", "12 400 000 ₽"];
  await generateCopyVariants(model, {
    property,
    facts: [],
    newBuild: true,
    buyerBrief: { primaryGoal: "Найти квартиру для собственного проживания" },
    displayedCharacteristics,
    requiredAngles: ["FACT_FIRST"],
  });
  assert.equal(received?.newBuild, true);
  assert.deepEqual(received?.displayedCharacteristics, displayedCharacteristics);
});

test("new-build generation without a Buyer Brief never infers an investment angle from price alone", async () => {
  const provenance = {
    source: "operator" as const,
    observedAt: "2026-12-19T00:00:00Z",
    verifiedAt: "2026-12-19T00:00:00Z",
  };
  let received: Parameters<CopywriterModel["generate"]>[0] | undefined;
  const model: CopywriterModel = {
    async generate(input) {
      received = input;
      return [];
    },
  };
  await generateCopyVariants(model, {
    property,
    newBuild: true,
    facts: [
      { key: "complexName", value: "ЖК Северный парк", provenance },
      { key: "areaM2", value: 33.2, provenance },
      { key: "kitchenAreaM2", value: 16.8, provenance },
      { key: "priceRubles", value: 5140000, provenance },
    ],
  });
  assert.deepEqual(received?.requiredAngles, ["FACT_FIRST", "LIFESTYLE"]);
});

test("reviewed content persists the buyer strategy map alongside grounded claims", async () => {
  const strategyMap = {
    buyerNeed: "Найти квартиру с отдельной спальней",
    primaryArgument: "Разделение общей и приватной зон отвечает главной задаче покупателя",
    supportingFactKeys: ["bedroomAreaM2"],
    objectionAddressed: "Нужно отдельное пространство для сна",
    narrativeLogic: "Сначала показать отдельную спальню, затем объяснить её роль в планировке",
    buyerHypothesis: {
      statement: "Покупатель может искать функциональное разделение приватной и общей зон",
      evidenceReferences: ["bedroomAreaM2"],
      confidence: "LOW" as const,
    },
  };
  const model: CopywriterModel = {
    async generate() {
      return [{
        angle: "LIFESTYLE",
        title: "Квартира с отдельной спальней",
        description: "Отдельная спальня позволяет отделить место для сна от общей зоны.",
        usedFactKeys: ["bedroomAreaM2"],
        strategyMap,
      }];
    },
  };
  const facts = [{
    key: "bedroomAreaM2",
    value: 12.4,
    provenance: { source: "operator" as const, observedAt: "2026-12-19T00:00:00Z", verifiedAt: "2026-12-19T00:00:00Z" },
  }];
  const buyerBrief = {
    audienceContext: "Покупатель работает из дома",
    situation: "Сравнивает варианты для переезда",
    trigger: "Текущий формат жилья перестал подходить",
    primaryGoal: "Найти квартиру с отдельным рабочим местом",
    hardRequirements: ["Нужна отдельная комната"],
    preferences: ["Желательна лоджия"],
    decisionCriteria: ["Функциональность планировки"],
    concerns: ["Беспокоит состояние ремонта"],
    alternativesConsidered: ["Квартира с кухней-гостиной"],
    reportedStatements: ["Важно разделить работу и отдых"],
    observedActions: ["Запросил планировки"],
    inferences: ["Вероятно, работает из дома"],
    hypotheses: ["Может рассматривать несколько сценариев переезда"],
    evidenceSource: "AVITO_CHAT" as const,
    evidenceCapturedAt: "2026-12-19T12:00:00.000Z",
  };
  const [reviewed] = await createReviewedVariants(model, { property, facts, buyerBrief });
  assert.deepEqual(reviewed?.content.generator?.strategyMap, { ...strategyMap, buyerNeed: null, objectionAddressed: null }, "model metadata is retained only when it exactly matches supplied Buyer Brief fields and evidence");
  assert.deepEqual(reviewed?.content.generator?.strategyMap?.buyerHypothesis, strategyMap.buyerHypothesis);
  assert.deepEqual(reviewed?.content.generator?.buyerBrief, buyerBrief);
});

test("objection metadata is retained only for an exact Buyer Brief concern answered by a relevant trusted fact", async () => {
  const provenance = { source: "operator" as const, observedAt: "2026-12-19T00:00:00Z", verifiedAt: "2026-12-19T00:00:00Z" };
  const buyerBrief = { primaryGoal: "Найти квартиру с отдельной спальней", concerns: ["Нужно отдельное пространство для сна"] };
  const concern = buyerBrief.concerns[0]!;
  const fact = { key: "bedroomAreaM2", value: 12.4, provenance };
  const supportedModel: CopywriterModel = {
    async generate() {
      return [{
        angle: "LIFESTYLE",
        title: "Отдельная спальня 12,4 м²",
        description: "Отдельная спальня 12,4 м² позволяет выделить место для сна отдельно от общей зоны.",
        usedFactKeys: ["bedroomAreaM2"],
        strategyMap: {
          buyerNeed: buyerBrief.primaryGoal,
          primaryArgument: "Отдельное место для сна подтверждено площадью спальни.",
          supportingFactKeys: ["bedroomAreaM2"],
          objectionAddressed: concern,
          narrativeLogic: "Сначала показать отдельную спальню, затем связать её с задачей покупателя.",
        },
      }];
    },
  };
  const [supported] = await createReviewedVariants(supportedModel, { property, facts: [fact], buyerBrief });
  assert.equal(supported?.content.generator?.strategyMap?.buyerNeed, buyerBrief.primaryGoal);
  assert.equal(supported?.content.generator?.strategyMap?.objectionAddressed, concern);

  const unsupportedModel: CopywriterModel = {
    async generate() {
      return [{
        angle: "FACT_FIRST",
        title: "Квартира за 5,14 млн ₽",
        description: "Цена квартиры — 5 140 000 ₽.",
        usedFactKeys: ["priceRubles"],
        strategyMap: {
          buyerNeed: buyerBrief.primaryGoal,
          primaryArgument: "Цена квартиры.",
          supportingFactKeys: ["priceRubles"],
          objectionAddressed: concern,
          narrativeLogic: "Сначала показать цену.",
        },
      }];
    },
  };
  const priceFact = { key: "priceRubles", value: 5140000, provenance };
  const [unsupported] = await createReviewedVariants(unsupportedModel, { property, facts: [priceFact], buyerBrief });
  assert.equal(unsupported?.content.generator?.strategyMap?.objectionAddressed, null);

  const compoundBrief = { primaryGoal: "Оценить финансовые условия", concerns: ["Налоги и расходы на управление"] };
  const taxFact = { key: "taxRate", value: "6%", provenance };
  const incompleteCompoundModel: CopywriterModel = {
    async generate() {
      return [{
        angle: "INVESTMENT",
        title: "Налоговая ставка 6%",
        description: "Налоговая ставка — 6%.",
        usedFactKeys: ["taxRate"],
        strategyMap: {
          buyerNeed: compoundBrief.primaryGoal,
          primaryArgument: "Известна налоговая ставка.",
          supportingFactKeys: ["taxRate"],
          objectionAddressed: compoundBrief.concerns[0]!,
          narrativeLogic: "Назвать известную часть расходов.",
        },
      }];
    },
  };
  const [incompleteCompound] = await createReviewedVariants(incompleteCompoundModel, {
    property,
    facts: [taxFact],
    buyerBrief: compoundBrief,
  });
  assert.equal(incompleteCompound?.content.generator?.strategyMap?.objectionAddressed, null,
    "one part of a compound concern cannot stand in for all requested cost inputs");
});

// Prompt version tracks the model-input contract, including explicit broker personification.
test("reviewed passport copy preserves owner research source lineage without storing raw document text", async () => {
  const ownerContext = [{
    artifactId: "artifact-market-research",
    sourceId: "source-market-research",
    sourceTitle: "Исследование рынка",
    sourceKind: "PROJECT_DOCUMENT",
    sourceAuthority: "OFFICIAL_PROJECT_DOCUMENT",
    evidenceClass: "B",
    capturedAt: "2026-12-19T10:00:00.000Z",
    sha256: "a".repeat(64),
    text: "Сегмент покупателей и гипотезы позиционирования.",
    truncated: true,
  }] as const;
  const model: CopywriterModel = {
    async generate() {
      return [{
        angle: "FACT_FIRST",
        title: "Квартира с подтверждёнными параметрами",
        description: "Параметры квартиры можно сопоставить с другими предложениями. Напишите в чат, чтобы уточнить детали.",
        usedFactKeys: ["bedroomAreaM2"],
        strategyMap: {
          buyerNeed: null,
          primaryArgument: "Проверяемые параметры для сравнения",
          supportingFactKeys: ["bedroomAreaM2"],
          objectionAddressed: null,
          narrativeLogic: "Сначала обозначить объект, затем дать основание для сравнения",
        },
      }];
    },
  };
  const facts = [{
    key: "bedroomAreaM2",
    value: 12.4,
    provenance: { source: "operator" as const, observedAt: "2026-12-19T00:00:00Z", verifiedAt: "2026-12-19T00:00:00Z" },
  }];
  const [reviewed] = await createReviewedVariants(model, { property, facts, ownerContext });
  assert.deepEqual(reviewed?.content.generator?.ownerContextSources, [{
    artifactId: "artifact-market-research",
    sourceId: "source-market-research",
    sourceTitle: "Исследование рынка",
    sha256: "a".repeat(64),
    capturedAt: "2026-12-19T10:00:00.000Z",
    excerptCharacters: ownerContext[0].text.length,
    truncated: true,
  }]);
  assert.equal(JSON.stringify(reviewed?.content.generator).includes(ownerContext[0].text), false);
  assert.equal(reviewed?.content.generator?.promptVersion, "copywriter-v9-reference-persona-lineage");
});

test("new-build variants without a strategy map are sent to editorial review", async () => {
  const model: CopywriterModel = {
    async generate() {
      return [{
        angle: "FACT_FIRST",
        title: "Квартира",
        description: "Квартира с подтверждёнными параметрами объекта.",
        usedFactKeys: [],
      }];
    },
  };
  const reviewed = await createReviewedVariants(model, { property, facts: [], newBuild: true });
  assert.ok(reviewed[0]?.critique.issues.some((issue) => issue.code === "variant_strategy_map_missing"));
  assert.notEqual(reviewed[0]?.content.complianceStatus, "PASSED");
});

test("AI variant cannot smuggle an unsupported fact key into claims", async () => {
  const model: CopywriterModel = {
    async generate() {
      return [{
        angle: "FACT_FIRST",
        title: "Квартира",
        description: "Описание объекта с неподтвержденным видом, которое должно быть остановлено до публикации.",
        usedFactKeys: ["view"],
      }];
    },
  };

  await assert.rejects(
    () => createReviewedVariants(model, { property, facts: [] }),
    /unsupported fact/,
  );
});


test("new-build variants remain blocked by missing mandatory intake without inventing a lead magnet", async () => {
  const model: CopywriterModel = {
    async generate() {
      return [{
        angle: "FACT_FIRST",
        title: "Квартира",
        description: "Квартира с подтверждёнными характеристиками. Напишите в чат.",
        usedFactKeys: [],
      }];
    },
  };
  const [reviewed] = await createReviewedVariants(model, {
    property,
    facts: [],
    newBuild: true,
  });
  assert.equal(reviewed?.newBuildAcceptance?.status, "NEEDS_DATA");
  assert.notEqual(reviewed?.content.complianceStatus, "BLOCKED");
  assert.ok(!reviewed?.newBuildAcceptance?.hardBlockers.includes("ready_lead_magnet_missing"));
  assert.ok(reviewed?.newBuildAcceptance?.hardBlockers.includes("mandatory_field_missing:developer"));
  assert.notEqual(reviewed?.critique.verdict, "BLOCK");
  assert.ok(!reviewed?.critique.issues.some((issue) => issue.code === "newbuild_copy_acceptance_failed"));
});

test("reviewed variants preserve non-AI provenance", async () => {
  const model: CopywriterModel = {
    async generate() {
      return [{
        angle: "FACT_FIRST",
        title: "2-комн. квартира, 61.4 м²",
        description: "Квартира площадью 61.4 м². Две комнаты. Факты получены из карточки объекта и не дополнены предположениями.",
        usedFactKeys: ["rooms", "areaM2"],
      }];
    },
  };
  const facts = [
    { key: "rooms", value: 2, provenance: { source: "crm" as const, observedAt: "2026-10-29T00:00:00Z" } },
    { key: "areaM2", value: 61.4, provenance: { source: "property_system" as const, observedAt: "2026-10-29T00:00:00Z" } },
  ];

  const [reviewed] = await createReviewedVariants(model, { property, facts });
  assert.equal(reviewed?.content.claims.length, 2);
  assert.equal(reviewed?.content.claims[0]?.provenance.source, "crm");
  assert.notEqual(reviewed?.content.complianceStatus, "BLOCKED");
});


test("AI variant with an ungrounded sentence is sent to review", async () => {
  const model: CopywriterModel = {
    async generate() {
      return [{
        angle: "LIFESTYLE",
        title: "2-комн. квартира",
        description: "Квартира площадью 61.4 м². Рядом метро в двух минутах пешком, хотя такого факта в источниках нет.",
        usedFactKeys: ["areaM2"],
      }];
    },
  };
  const facts = [
    { key: "areaM2", value: 61.4, provenance: { source: "crm" as const, observedAt: "2026-10-29T00:00:00Z" } },
  ];

  const [reviewed] = await createReviewedVariants(model, { property, facts });
  assert.equal(reviewed?.content.complianceStatus, "REVIEW");
});


test("declaring one trusted fact does not authorize other factual claims", async () => {
  const model: CopywriterModel = {
    async generate() {
      return [{
        angle: "LIFESTYLE",
        title: "2-комн. квартира",
        description: "Рядом метро в двух минутах пешком.",
        usedFactKeys: ["areaM2"],
      }];
    },
  };
  const facts = [
    { key: "areaM2", value: 61.4, provenance: { source: "crm" as const, observedAt: "2026-10-29T00:00:00Z" } },
    { key: "transport", value: "10 минут пешком", provenance: { source: "crm" as const, observedAt: "2026-10-29T00:00:00Z" } },
  ];

  const [reviewed] = await createReviewedVariants(model, { property, facts });
  assert.equal(reviewed?.content.complianceStatus, "REVIEW");
  assert.ok(reviewed?.critique.issues.some((issue) => issue.code.includes("ungrounded_semantic_claim:transport")));
});

test("a declared fact must be represented by its value in generated copy", async () => {
  const model: CopywriterModel = {
    async generate() {
      return [{
        angle: "FACT_FIRST",
        title: "Квартира рядом с метро",
        description: "Площадь объекта 61.4 м².",
        usedFactKeys: ["areaM2", "transport"],
      }];
    },
  };
  const facts = [
    { key: "areaM2", value: 61.4, provenance: { source: "crm" as const, observedAt: "2026-10-29T00:00:00Z" } },
    { key: "transport", value: "10 минут пешком", provenance: { source: "crm" as const, observedAt: "2026-10-29T00:00:00Z" } },
  ];

  const [reviewed] = await createReviewedVariants(model, { property, facts });
  assert.equal(reviewed?.content.complianceStatus, "REVIEW");
  assert.ok(reviewed?.critique.issues.some((issue) => issue.code.startsWith("claim_not_mentioned:transport=")));
});


test("unverified derived facts are not sent to the copywriter", async () => {
  let receivedFacts: Readonly<Record<string, string | number>> = {};
  const model: CopywriterModel = {
    async generate(input) {
      receivedFacts = input.allowedFacts;
      return [{
        angle: "FACT_FIRST",
        title: "Квартира",
        description: "Квартира с описанием на основе подтверждённых данных объекта, без неподтверждённых характеристик.",
        usedFactKeys: [],
      }];
    },
  };
  const facts = [
    { key: "complex", value: "ЖК Не проверен", provenance: { source: "derived" as const, observedAt: "2026-10-29T00:00:00Z" } },
    { key: "rooms", value: 2, provenance: { source: "crm" as const, observedAt: "2026-10-29T00:00:00Z" } },
  ];
  await createReviewedVariants(model, { property, facts });
  assert.deepEqual(receivedFacts, { rooms: 2 });
});

test("copywriter cannot promote an unverified derived fact into a claim", async () => {
  const model: CopywriterModel = {
    async generate() {
      return [{
        angle: "FACT_FIRST",
        title: "Квартира в ЖК Не проверен",
        description: "Квартира в жилом комплексе ЖК Не проверен, описание требует проверки исходных данных.",
        usedFactKeys: ["complex"],
      }];
    },
  };
  const facts = [
    { key: "complex", value: "ЖК Не проверен", provenance: { source: "derived" as const, observedAt: "2026-10-29T00:00:00Z" } },
  ];
  await assert.rejects(
    () => createReviewedVariants(model, { property, facts }),
    /unsupported fact: complex/,
  );
});


test("research-based title quality validator flags hype, price, contacts and keyword stuffing", async () => {
  const { validateContent } = await import("../src/application/content/content-validator.js");
  const base = {
    id: "content-title-check", propertyId: "p1", title: "СРОЧНО!!! ШИКАРНАЯ КВАРТИРА 9 000 000 руб.",
    description: "Квартира с проверенными характеристиками объекта.",
    sellingPoints: [], claims: [], generator: { promptVersion: "test" },
    complianceStatus: "PENDING" as const, createdAt: "2026-11-09T00:00:00Z",
  };
  const result = validateContent(base, []);
  assert.ok(result.issues.includes("title_promotional_or_empty_language"));
  assert.ok(result.issues.includes("title_price_should_use_price_field"));
  assert.ok(result.issues.includes("title_all_caps"));
  const contact = validateContent({ ...base, title: "Квартира +7 999 123-45-67" }, []);
  assert.ok(contact.issues.includes("title_contact_or_url"));
  const descriptionPhone = validateContent({ ...base, description: "Звоните +7 999 123-45-67 для подробностей." }, []);
  assert.ok(descriptionPhone.issues.includes("external_contact_or_url"));
  assert.equal(descriptionPhone.status, "BLOCKED");
  const externalMessenger = validateContent({ ...base, description: "Напишите в Telegram для получения деталей." }, []);
  assert.ok(externalMessenger.issues.includes("external_contact_or_url"));
  assert.equal(externalMessenger.status, "BLOCKED");
  const phoneCall = validateContent({ ...base, description: "Позвоните, чтобы договориться о просмотре." }, []);
  assert.equal(phoneCall.status, "BLOCKED");
  const russianMessenger = validateContent({ ...base, description: "Напишите в Телеграм для получения деталей." }, []);
  assert.equal(russianMessenger.status, "BLOCKED");
  const telephoneMention = validateContent({ ...base, description: "Уточнить по телефону." }, []);
  assert.equal(telephoneMention.status, "BLOCKED");
  const stuffed = validateContent({ ...base, title: "Квартира квартира квартира квартира квартира" }, []);
  assert.ok(stuffed.issues.includes("title_repeated_keywords"));
});

test("copywriter applies title length only when an explicit verified limit is supplied", async () => {
  const title = "2-комнатная квартира в жилом комплексе с длинным названием, 61 м²";
  const model: CopywriterModel = {
    async generate() {
      return [{ angle: "FACT_FIRST", title, description: "Две комнаты и подтверждённая площадь. Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю подробную презентацию ЖК.", usedFactKeys: ["rooms", "areaM2"] }];
    },
  };
  const facts = [
    { key: "rooms", value: 2, provenance: { source: "crm" as const, observedAt: "2026-10-29T00:00:00Z" } },
    { key: "areaM2", value: 61, provenance: { source: "property_system" as const, observedAt: "2026-10-29T00:00:00Z" } },
  ];
  const [unlimited] = await createReviewedVariants(model, { property, facts });
  assert.equal(unlimited?.content.title, title);
  await assert.rejects(() => createReviewedVariants(model, { property, facts, maxTitleLength: 50 }), /exceeds maximum length/);
});

test("clean factual real estate title remains valid", async () => {
  const { validateContent } = await import("../src/application/content/content-validator.js");
  const content = {
    id: "content-title-clean", propertyId: "p1", title: "2-комнатная квартира, 56 м²",
    description: "Площадь квартиры 56 м². Две комнаты.",
    sellingPoints: [], claims: [], generator: { promptVersion: "test" },
    complianceStatus: "PENDING" as const, createdAt: "2026-11-09T00:00:00Z",
  };
  const verifiedFacts = [
    { key: "rooms", value: 2, provenance: { source: "operator" as const, observedAt: "2026-11-09T00:00:00Z", verifiedAt: "2026-11-09T00:00:00Z" } },
    { key: "areaM2", value: 56, provenance: { source: "operator" as const, observedAt: "2026-11-09T00:00:00Z", verifiedAt: "2026-11-09T00:00:00Z" } },
  ];
  const groundedContent = {
    ...content,
    claims: [
      { claim: "rooms=2", provenance: verifiedFacts[0]!.provenance },
      { claim: "areaM2=56", provenance: verifiedFacts[1]!.provenance },
    ],
  };
  assert.equal(validateContent(groundedContent, verifiedFacts).status, "PASSED");
});


test("buyer search intent is passed to the copywriter without inventing keyword volume", async () => {
  let receivedSearchIntent: string | undefined;
  const model: CopywriterModel = {
    async generate(input) {
      receivedSearchIntent = input.searchIntent;
      return [{
        angle: "FACT_FIRST",
        title: "2-комнатная квартира, 56 м²",
        description: "Квартира площадью 56 м², две комнаты.",
        usedFactKeys: ["rooms", "areaM2"],
      }];
    },
  };
  const facts = [
    { key: "rooms", value: 2, provenance: { source: "crm" as const, observedAt: "2026-10-29T00:00:00Z" } },
    { key: "areaM2", value: 56, provenance: { source: "property_system" as const, observedAt: "2026-10-29T00:00:00Z" } },
  ];
  await createReviewedVariants(model, { property, facts, searchIntent: "2-комнатная квартира 56 м²" });
  assert.equal(receivedSearchIntent, "2-комнатная квартира 56 м²");
});

test("passes only explicit competitor editorial hypotheses to the copywriter", async () => {
  let receivedGuidance: unknown;
  const model: CopywriterModel = {
    async generate(input) {
      receivedGuidance = input.editorialGuidance;
      return [{
        angle: "FACT_FIRST",
        title: "2-комнатная квартира, 56 м²",
        description: "Квартира площадью 56 м². Две комнаты. Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю подробную презентацию ЖК.",
        usedFactKeys: ["rooms", "areaM2"],
      }];
    },
  };
  const guidance = [{
    code: "ADD_CONCRETE_PROOF" as const,
    direction: "Начать с подтверждённой характеристики.",
    observation: "Низкая конкретика в 12 из 20 описаний.",
    listings: 12, denominator: 20, prevalence: 0.6,
    observationClass: "FREQUENCY_ONLY" as const,
    evidenceClass: "EDITORIAL_HYPOTHESIS" as const,
    effectiveness: "NOT_MEASURED" as const,
    guardrail: "Использовать только проверенные факты.",
  }];
  const facts = [
    { key: "rooms", value: 2, provenance: { source: "crm" as const, observedAt: "2026-10-29T00:00:00Z" } },
    { key: "areaM2", value: 56, provenance: { source: "property_system" as const, observedAt: "2026-10-29T00:00:00Z" } },
  ];
  await createReviewedVariants(model, { property, facts, editorialGuidance: guidance });
  assert.deepEqual(receivedGuidance, guidance);
});


test("operator Buyer Brief reaches the copywriter with its priority classes intact", async () => {
  const buyerBrief = {
    audienceContext: "Покупатель работает из дома",
    primaryGoal: "Найти квартиру с отдельным рабочим местом",
    hardRequirements: ["Нужна отдельная комната"],
    preferences: ["Желательна лоджия"],
    concerns: ["Беспокоит состояние ремонта"],
  };
  let received: Parameters<CopywriterModel["generate"]>[0] | undefined;
  const model: CopywriterModel = {
    async generate(input) {
      received = input;
      return [{
        angle: "FACT_FIRST",
        title: "2-комнатная квартира, 56 м²",
        description: "Две комнаты, площадь 56 м². Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю подробную презентацию ЖК.",
        usedFactKeys: ["rooms", "areaM2"],
      }];
    },
  };
  const trustedFacts = [
    { key: "rooms", value: 2, provenance: { source: "crm" as const, observedAt: "2026-10-29T00:00:00Z" } },
    { key: "areaM2", value: 56, provenance: { source: "property_system" as const, observedAt: "2026-10-29T00:00:00Z" } },
    { key: "view", value: "панорамный", provenance: { source: "ai" as const, observedAt: "2026-10-29T00:00:00Z" } },
  ];
  await generateCopyVariants(model, { property, facts: trustedFacts, buyerBrief });
  assert.deepEqual(received?.buyerBrief, buyerBrief);
  assert.deepEqual(received?.allowedFacts, { rooms: 2, areaM2: 56 });
  assert.deepEqual(received?.requiredAngles, ["FACT_FIRST", "LIFESTYLE", "INVESTMENT"]);
});


test("synthetic Metropol acceptance produces three distinct grounded editorial angles", async () => {
  const facts = [
    { key: "rooms", value: 1, provenance: { source: "operator" as const, observedAt: "2026-12-18T00:00:00Z", verifiedAt: "2026-12-18T00:00:00Z" } },
    { key: "areaM2", value: 42.6, provenance: { source: "operator" as const, observedAt: "2026-12-18T00:00:00Z", verifiedAt: "2026-12-18T00:00:00Z" } },
    { key: "floor", value: 12, provenance: { source: "operator" as const, observedAt: "2026-12-18T00:00:00Z", verifiedAt: "2026-12-18T00:00:00Z" } },
    { key: "floorsTotal", value: 17, provenance: { source: "operator" as const, observedAt: "2026-12-18T00:00:00Z", verifiedAt: "2026-12-18T00:00:00Z" } },
    { key: "kitchenAreaM2", value: 18.2, provenance: { source: "operator" as const, observedAt: "2026-12-18T00:00:00Z", verifiedAt: "2026-12-18T00:00:00Z" } },
    { key: "bedroomAreaM2", value: 13.1, provenance: { source: "operator" as const, observedAt: "2026-12-18T00:00:00Z", verifiedAt: "2026-12-18T00:00:00Z" } },
    { key: "complexName", value: "ЖК Метрополь", provenance: { source: "operator" as const, observedAt: "2026-12-18T00:00:00Z", verifiedAt: "2026-12-18T00:00:00Z" } },
    { key: "delivery", value: "IV квартал 2027 года", provenance: { source: "operator" as const, observedAt: "2026-12-18T00:00:00Z", verifiedAt: "2026-12-18T00:00:00Z" } },
  ];
  let receivedAllowedFacts: Readonly<Record<string, string | number>> = {};
  let receivedAngles: string[] = [];
  const model: CopywriterModel = {
    async generate(input) {
      receivedAllowedFacts = input.allowedFacts;
      receivedAngles = input.requiredAngles;
      return [
        {
          angle: "FACT_FIRST",
          title: "1-комнатная квартира, 42,6 м²",
          description: "Однокомнатная квартира площадью 42,6 м² на 12 этаже 17-этажного дома. ЖК Метрополь. Сдача заявлена на IV квартал 2027 года. Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю подробную презентацию ЖК.",
          usedFactKeys: ["rooms", "areaM2", "floor", "floorsTotal", "complexName", "delivery"],
        },
        {
          angle: "LIFESTYLE",
          title: "Кухня-гостиная 18,2 м² в ЖК Метрополь",
          description: "Кухня-гостиная площадью 18,2 м² и отдельная спальня 13,1 м². Общая площадь квартиры — 42,6 м². Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю подробную презентацию ЖК.",
          usedFactKeys: ["kitchenAreaM2", "bedroomAreaM2", "areaM2"],
        },
        {
          angle: "INVESTMENT",
          title: "Квартира 42,6 м² в строящемся ЖК",
          description: "Площадь квартиры — 42,6 м². Проект ЖК Метрополь заявлен со сроком сдачи в IV квартале 2027 года. Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю подробную презентацию ЖК.",
          usedFactKeys: ["areaM2", "complexName", "delivery"],
        },
      ];
    },
  };

  const reviewed = await createReviewedVariants(model, { property, facts, maxTitleLength: 50 });
  assert.deepEqual(receivedAngles, ["FACT_FIRST", "LIFESTYLE", "INVESTMENT"]);
  assert.equal(Object.keys(receivedAllowedFacts).length, facts.length);
  assert.deepEqual(reviewed.map((item) => item.angle), ["FACT_FIRST", "LIFESTYLE", "INVESTMENT"]);
  assert.equal(new Set(reviewed.map((item) => item.content.title)).size, 3);
  assert.deepEqual(reviewed.map((item) => item.content.claims.map((claim) => claim.claim)), [
    ["rooms=1", "areaM2=42.6", "floor=12", "floorsTotal=17", "complexName=ЖК Метрополь", "delivery=IV квартал 2027 года"],
    ["kitchenAreaM2=18.2", "bedroomAreaM2=13.1", "areaM2=42.6"],
    ["areaM2=42.6", "complexName=ЖК Метрополь", "delivery=IV квартал 2027 года"],
  ]);
  assert.ok(reviewed.every((item) => item.content.complianceStatus !== "BLOCKED"));

  const qualityReports = reviewed.map((item) => {
    const audience = item.angle === "INVESTMENT"
      ? "Инвестор"
      : item.angle === "LIFESTYLE"
        ? "Практичный покупатель"
        : "Покупатель первой квартиры";
    return {
      angle: item.angle,
      report: analyzeDescriptionIntelligence({
        content: { ...item.content, audience },
        facts,
      }),
    };
  });
  for (const { angle, report } of qualityReports) {
    assert.equal(report.quality.dimensions.length, 7);
    assert.equal(report.quality.dimensions.find((dimension) => dimension.key === "FACTUAL_SUPPORT")?.status, "GOOD", JSON.stringify(report.factIntegrity));
    assert.equal(report.quality.dimensions.find((dimension) => dimension.key === "HOOK_SPECIFICITY")?.status, "GOOD");
    assert.equal(report.quality.dimensions.find((dimension) => dimension.key === "READABILITY")?.status, "GOOD");
    assert.equal(report.quality.dimensions.find((dimension) => dimension.key === "CTA")?.status, "GOOD");
    assert.equal(report.quality.dimensions.find((dimension) => dimension.key === "BUYER_RELEVANCE")?.status, "NEEDS_WORK");
    assert.equal(report.quality.dimensions.find((dimension) => dimension.key === "SEMANTIC_COVERAGE")?.status, "NEEDS_WORK");
    assert.ok(report.quality.dimensions.find((dimension) => dimension.key === "BUYER_RELEVANCE")?.evidence
      .some((evidence) => evidence.startsWith("evidence-gap:")));
    assert.deepEqual(report.factIntegrity.suspiciousNumericClaims, []);
    assert.notEqual(report.verdict, "BLOCK");
  }
});


test("each generated angle receives an independent conformance diagnosis and weak investment claims remain flagged", async () => {
  const facts = [
    { key: "complexName", value: "ЖК Северный парк", provenance: { source: "operator" as const, observedAt: "2026-12-19T00:00:00Z", verifiedAt: "2026-12-19T00:00:00Z" } },
    { key: "rooms", value: 1, provenance: { source: "operator" as const, observedAt: "2026-12-19T00:00:00Z", verifiedAt: "2026-12-19T00:00:00Z" } },
    { key: "areaM2", value: 33.2, provenance: { source: "operator" as const, observedAt: "2026-12-19T00:00:00Z", verifiedAt: "2026-12-19T00:00:00Z" } },
    { key: "floor", value: 2, provenance: { source: "operator" as const, observedAt: "2026-12-19T00:00:00Z", verifiedAt: "2026-12-19T00:00:00Z" } },
    { key: "kitchenAreaM2", value: 16.8, provenance: { source: "operator" as const, observedAt: "2026-12-19T00:00:00Z", verifiedAt: "2026-12-19T00:00:00Z" } },
    { key: "priceRubles", value: 5140000, provenance: { source: "operator" as const, observedAt: "2026-12-19T00:00:00Z", verifiedAt: "2026-12-19T00:00:00Z" } },
  ];
  const model: CopywriterModel = {
    async generate() {
      return [
        {
          angle: "FACT_FIRST",
          title: "ЖК Северный парк, 1-комнатная, 33,2 м²",
          description: "ЖК Северный парк — кухня-гостиная 16,8 м². Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю подробную презентацию ЖК.",
          usedFactKeys: ["complexName", "kitchenAreaM2"],
        },
        {
          angle: "LIFESTYLE",
          title: "Кухня-гостиная 16,8 м²",
          description: "В квартире кухня-гостиная площадью 16,8 м² — её можно использовать как общую зону для приготовления еды и отдыха. Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю подробную презентацию ЖК.",
          usedFactKeys: ["kitchenAreaM2"],
        },
        {
          angle: "INVESTMENT",
          title: "Объект за 5,14 млн ₽",
          description: "Цена объекта — 5 140 000 ₽. Окупаемость составит пять лет. Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю подробную презентацию ЖК.",
          usedFactKeys: ["priceRubles"],
        },
      ];
    },
  };
  const reviewed = await createReviewedVariants(model, { property, facts });
  assert.equal(reviewed[0]?.critique.angleConformance?.angle, "FACT_FIRST");
  assert.equal(reviewed[0]?.critique.angleConformance?.status, "PASS");
  assert.equal(reviewed[1]?.critique.angleConformance?.angle, "LIFESTYLE");
  assert.equal(reviewed[1]?.critique.angleConformance?.status, "PASS");
  assert.equal(reviewed[2]?.critique.angleConformance?.angle, "INVESTMENT");
  assert.equal(reviewed[2]?.critique.angleConformance?.status, "REVIEW");
  assert.ok(reviewed[2]?.critique.angleConformance?.checks
    .some((check) => check.id === "NO_UNSUPPORTED_RETURN_PROMISE" && !check.passed));
  // Angle diagnosis is advisory and does not replace existing critique or publication acceptance.
  assert.ok(reviewed.every((item) => item.critique.verdict !== "BLOCK"));
});

test("angle diagnostics cover all three synthetic buyer scenarios without rewarding missing angle evidence", async () => {
  const provenance = {
    source: "operator" as const,
    observedAt: "2026-12-19T00:00:00Z",
    verifiedAt: "2026-12-19T00:00:00Z",
  };
  const makeFacts = (entries: Array<[string, string | number]>) =>
    entries.map(([key, value]) => ({ key, value, provenance }));
  const scenarios = [
    {
      name: "first-home",
      facts: makeFacts([
        ["complexName", "ЖК Северный парк"], ["rooms", 1], ["areaM2", 33.2],
        ["floor", 2], ["kitchenAreaM2", 16.8], ["bedroomAreaM2", 10.4], ["priceRubles", 5140000],
      ]),
      variants: [
        { angle: "FACT_FIRST" as const, title: "ЖК Северный парк, 1-комн., 33,2 м²", description: "ЖК Северный парк — кухня-гостиная 16,8 м². Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю подробную презентацию ЖК.", usedFactKeys: ["complexName", "kitchenAreaM2"] },
        { angle: "LIFESTYLE" as const, title: "Отдельная спальня 10,4 м²", description: "Отдельная спальня площадью 10,4 м² позволяет выделить место для сна отдельно от кухни-гостиной 16,8 м². Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю подробную презентацию ЖК.", usedFactKeys: ["bedroomAreaM2", "kitchenAreaM2"] },
        { angle: "INVESTMENT" as const, title: "Цена квартиры 5,14 млн ₽", description: "Цена квартиры — 5 140 000 ₽. Это известный параметр покупки; остальные финансовые условия можно отдельно сопоставить. Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю подробную презентацию ЖК.", usedFactKeys: ["priceRubles"] },
      ],
    },
    {
      name: "family",
      facts: makeFacts([
        ["complexName", "ЖК Речной квартал"], ["rooms", 2], ["areaM2", 61.4],
        ["floor", 5], ["kitchenLivingAreaM2", 19.6], ["bedroomOneAreaM2", 14.2],
        ["bedroomTwoAreaM2", 11.8], ["priceRubles", 12400000],
      ]),
      variants: [
        { angle: "FACT_FIRST" as const, title: "ЖК Речной квартал, 2-комн., 61,4 м²", description: "ЖК Речной квартал — отдельная спальня 11,8 м². Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю подробную презентацию ЖК.", usedFactKeys: ["complexName", "bedroomTwoAreaM2"] },
        { angle: "LIFESTYLE" as const, title: "Кухня-гостиная 19,6 м²", description: "Кухня-гостиная площадью 19,6 м² позволяет организовать общую зону для еды и отдыха, а отдельные спальни сохраняют разделение комнат. Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю подробную презентацию ЖК.", usedFactKeys: ["kitchenLivingAreaM2", "bedroomOneAreaM2", "bedroomTwoAreaM2"] },
        { angle: "INVESTMENT" as const, title: "Цена квартиры 12,4 млн ₽", description: "Цена квартиры — 12 400 000 ₽. Это известный параметр входа; остальные расходы и условия сделки требуют отдельного расчёта. Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю подробную презентацию ЖК.", usedFactKeys: ["priceRubles"] },
      ],
    },
    {
      name: "investor-incomplete",
      facts: makeFacts([
        ["complexName", "ЖК Маяк"], ["rooms", 0], ["areaM2", 26.8],
        ["floor", 14], ["priceRubles", 6450000], ["universityDistanceM", 900],
      ]),
      variants: [
        { angle: "FACT_FIRST" as const, title: "ЖК Маяк, студия, 26,8 м²", description: "ЖК Маяк — до университета 900 м. Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю подробную презентацию ЖК.", usedFactKeys: ["complexName", "universityDistanceM"] },
        { angle: "LIFESTYLE" as const, title: "Студия площадью 26,8 м²", description: "Площадь студии 26,8 м² позволяет организовать компактную зону для сна и отдыха. Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю подробную презентацию ЖК.", usedFactKeys: ["areaM2"] },
        { angle: "INVESTMENT" as const, title: "Цена студии 6,45 млн ₽", description: "Цена студии — 6 450 000 ₽. Университет находится в 900 м; данных об аренде и эксплуатационных расходах нет. Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю подробную презентацию ЖК.", usedFactKeys: ["priceRubles", "universityDistanceM"] },
      ],
    },
  ];

  for (const scenario of scenarios) {
    const model: CopywriterModel = { async generate() { return scenario.variants; } };
    const buyerBrief = {
      audienceContext: scenario.name === "first-home" ? "Покупает первое жильё вместо аренды" :
        scenario.name === "family" ? "Семья с ребёнком переезжает из однокомнатной квартиры" :
          "Сравнивает компактные объекты для возможной аренды",
      primaryGoal: scenario.name === "first-home" ? "Найти доступную квартиру с отдельной спальней" :
        scenario.name === "family" ? "Получить отдельные спальни и общую семейную зону" :
          "Оценить цену входа и достаточность данных для финансового анализа",
    };
    const reviewed = await createReviewedVariants(model, { property, facts: scenario.facts, buyerBrief });
    assert.equal(reviewed.length, scenario.variants.length);
    assert.ok(reviewed.every((item) => item.content.description.trim().endsWith("Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю подробную презентацию ЖК.")));
    const expectedStatuses = scenario.name === "investor-incomplete"
      ? ["PASS", "NOT_ASSESSABLE", "PASS"]
      : ["PASS", "PASS", "REVIEW"];
    assert.deepEqual(reviewed.map((item) => item.critique.angleConformance?.status), expectedStatuses, scenario.name);
    assert.deepEqual(reviewed.map((item) => item.critique.angleConformance?.angle), ["FACT_FIRST", "LIFESTYLE", "INVESTMENT"], scenario.name);
    if (scenario.name === "investor-incomplete") {
      assert.equal(reviewed[1]?.content.complianceStatus, "REVIEW", "total area alone must not qualify as a lifestyle feature");
      assert.ok(reviewed[1]?.critique.issues.some((issue) => issue.code === "angle_grounded_feature"));
    }
    const investmentGoalCheck = reviewed[2]?.critique.angleConformance?.checks
      .find((check) => check.id === "BUYER_GOAL_SUPPORTS_INVESTMENT_ANGLE");
    assert.equal(investmentGoalCheck?.passed, scenario.name === "investor-incomplete", scenario.name);
    if (reviewed[2]?.critique.angleConformance?.status === "REVIEW") {
      assert.equal(reviewed[2]?.content.complianceStatus, "REVIEW", scenario.name);
    } else {
      assert.equal(
        reviewed[2]?.content.complianceStatus,
        reviewed[2]?.critique.verdict === "BLOCK" ? "BLOCKED" :
          reviewed[2]?.critique.verdict === "REVIEW" ? "REVIEW" : "PASSED",
        scenario.name,
      );
    }
  }

  const { critiqueCopy } = await import("../src/application/content/copy-critic.js");
  const unrelatedFact = makeFacts([["floor", 3]]);
  const notAssessable = critiqueCopy(
    { ...((await createReviewedVariants({ async generate() { return [{
      angle: "FACT_FIRST" as const, title: "Квартира", description: "Квартира на 3 этаже с характеристиками из исходных данных. Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю подробную презентацию ЖК.", usedFactKeys: ["floor"],
    }]; } }, { property, facts: unrelatedFact }))[0]!.content) },
    unrelatedFact,
    undefined,
    { angle: "LIFESTYLE" },
  );
  assert.equal(notAssessable.angleConformance?.status, "NOT_ASSESSABLE");
});

test("ready lead-magnet assets reach the copywriter model boundary", async () => {
  const asset = {
    kind: "FLOOR_PLAN" as const,
    title: "Планировка с размерами",
    ready: true,
    approved: true,
    deliverable: true,
    deliverySla: "в течение 10 минут",
    deliverableSummary: "планировку с размерами",
    operationalEvidence: {
      passportMediaId: "media-floor-plan",
      passportArtifactId: "artifact-floor-plan",
      assetLocator: "artifact:artifact-floor-plan",
      sha256: "c".repeat(64),
    },
  };
  let received: unknown;
  const model: CopywriterModel = {
    async generate(input) {
      received = input.leadMagnetAssets;
      return [{
        angle: "FACT_FIRST",
        title: "Квартира 56 м²",
        description: "Площадь квартиры — 56 м². Напишите в чат, отправим планировку с размерами в течение 10 минут.",
        usedFactKeys: ["areaM2"],
      }];
    },
  };
  const facts = [
    { key: "areaM2", value: 56, provenance: { source: "operator" as const, observedAt: "2026-12-19T00:00:00Z", verifiedAt: "2026-12-19T00:00:00Z" } },
  ];
  await generateCopyVariants(model, { property, facts, leadMagnetAssets: [asset] });
  assert.deepEqual(received, [{
    kind: "FLOOR_PLAN",
    title: "Планировка с размерами",
    ready: true,
    approved: true,
    deliverable: true,
    deliverySla: "в течение 10 минут",
    deliverableSummary: "планировку с размерами",
  }]);
  assert.equal("operationalEvidence" in (received as Array<Record<string, unknown>>)[0]!, false);
});

test("copy critique receives the same Buyer Brief and ready lead-magnet assets as generation", async () => {
  const buyerBrief = {
    audienceContext: "Покупатель работает из дома",
    primaryGoal: "Найти квартиру с отдельной рабочей зоной",
    hardRequirements: ["Нужна отдельная комната"],
  };
  const asset = {
    kind: "FLOOR_PLAN" as const,
    title: "Планировка с размерами",
    ready: true,
    approved: true,
    deliverable: true,
    deliverySla: "в течение 10 минут",
    deliverableSummary: "планировку с размерами",
    operationalEvidence: {
      passportMediaId: "media-floor-plan",
      passportArtifactId: "artifact-floor-plan",
      assetLocator: "artifact:artifact-floor-plan",
      sha256: "c".repeat(64),
    },
  };
  const model: CopywriterModel = {
    async generate() {
      return [{
        angle: "FACT_FIRST",
        title: "Квартира 56 м²",
        description: "Площадь квартиры — 56 м². Напишите в чат, отправим планировку с размерами в течение 10 минут.",
        usedFactKeys: ["areaM2"],
      }];
    },
  };
  const facts = [
    { key: "areaM2", value: 56, provenance: { source: "operator" as const, observedAt: "2026-12-19T00:00:00Z", verifiedAt: "2026-12-19T00:00:00Z" } },
  ];
  const [reviewed] = await createReviewedVariants(model, { property, facts, buyerBrief, leadMagnetAssets: [asset] });
  assert.equal(reviewed?.critique.intelligence.buyerBrief.supplied, true);
  assert.equal(reviewed?.critique.intelligence.quality.leadMagnet.readyAssetCount, 1);
  const goal = reviewed?.critique.intelligence.buyerBrief.items.find((item) => item.classification === "PRIMARY_GOAL");
  assert.equal(goal?.statement, buyerBrief.primaryGoal);
  assert.deepEqual(goal?.evidenceFactKeys, ["areaM2"]);
  assert.ok(goal?.evidenceGaps.includes("layout"));
  assert.equal(goal?.evidenceStatus, "GROUNDED");
  assert.match(goal?.groundedCopyDirection ?? "", /не обещая, что они автоматически решают задачу покупателя/);
});


test("three synthetic benchmark cases traverse the offline generator and retain the publication gate", async () => {
  const cases = [
    {
      name: "first-home compact apartment",
      expectedAngles: ["FACT_FIRST", "LIFESTYLE"] as const,
      buyerBrief: {
        audienceContext: "Покупатель впервые приобретает собственную квартиру вместо аренды",
        primaryGoal: "Найти компактную квартиру с отдельной спальней в пределах бюджета",
        hardRequirements: ["Отдельная спальня", "Цена не выше 5,3 млн ₽"],
        preferences: ["Лоджия", "Невысокий этаж"],
        concerns: ["Состав черновой отделки", "Ежемесячный ипотечный платёж"],
      },
      facts: [
        ["complexName", "ЖК Северный парк"], ["rooms", 1], ["areaM2", 33.2],
        ["floor", 2], ["floorsTotal", 24], ["kitchenAreaM2", 16.8],
        ["bedroomAreaM2", 10.4], ["loggia", "есть"], ["finish", "черновая"],
        ["priceRubles", 5140000], ["delivery", "I квартал 2028 года"],
      ] as const,
      lifestyleKeys: ["kitchenAreaM2", "bedroomAreaM2"] as const,
      lifestyleText: "Кухня-гостиная 16,8 м² и отдельная спальня 10,4 м².",
    },
    {
      name: "family room separation",
      expectedAngles: ["FACT_FIRST", "LIFESTYLE"] as const,
      buyerBrief: {
        audienceContext: "Семья с одним ребёнком переезжает из однокомнатной квартиры",
        primaryGoal: "Получить отдельные спальни и общее пространство",
        hardRequirements: ["Две отдельные спальни", "Кухня-гостиная"],
        preferences: ["Кладовая", "Двор без машин"],
        concerns: ["Маршрут до школы", "Состав white-box отделки"],
      },
      facts: [
        ["complexName", "ЖК Речной квартал"], ["rooms", 2], ["areaM2", 61.4],
        ["floor", 5], ["floorsTotal", 17], ["kitchenAreaM2", 19.6],
        ["bedroomOneAreaM2", 14.2], ["bedroomTwoAreaM2", 11.8],
        ["storage", "есть"], ["courtyard", "двор без машин"],
        ["finish", "white-box"], ["priceRubles", 12400000],
        ["delivery", "IV квартал 2027 года"],
      ] as const,
      lifestyleKeys: ["bedroomOneAreaM2", "bedroomTwoAreaM2"] as const,
      lifestyleText: "Спальни площадью 14,2 м² и 11,8 м².",
    },
    {
      name: "incomplete investor intent",
      expectedAngles: ["FACT_FIRST", "INVESTMENT"] as const,
      buyerBrief: {
        audienceContext: "Покупатель сравнивает небольшие квартиры для возможной сдачи в аренду",
        primaryGoal: "Понять, достаточно ли исходных параметров для финансового анализа",
        hardRequirements: ["Бюджет до 6,5 млн ₽"],
        preferences: ["Близость к университету"],
        concerns: ["Арендная ставка", "Вакантность", "Налоги и расходы на управление", "Окупаемость"],
      },
      facts: [
        ["complexName", "ЖК Маяк"], ["areaM2", 26.8], ["floor", 14],
        ["floorsTotal", 25], ["priceRubles", 6450000], ["universityDistanceM", 900],
      ] as const,
      lifestyleKeys: ["universityDistanceM"] as const,
      lifestyleText: "Университет расположен на расстоянии 900 м.",
    },
  ];

  for (const scenario of cases) {
    const facts = scenario.facts.map(([key, value]) => ({
      key,
      value,
      provenance: {
        source: "operator" as const,
        observedAt: "2026-12-19T00:00:00Z",
        verifiedAt: "2026-12-19T00:00:00Z",
      },
    }));
    const allowedFacts = Object.fromEntries(scenario.facts);
    let received: Parameters<CopywriterModel["generate"]>[0] | undefined;
    const model: CopywriterModel = {
      async generate(input) {
        received = input;
        return [
          {
            angle: "FACT_FIRST",
            title: `Квартира, ${allowedFacts.areaM2} м²`,
            description: `${allowedFacts.complexName}. Площадь квартиры — ${allowedFacts.areaM2} м². Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю подробную презентацию ЖК.`,
            usedFactKeys: ["complexName", "areaM2"],
          },
          {
            angle: "LIFESTYLE",
            title: "Планировка с отдельными зонами",
            description: `${scenario.lifestyleText} Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю подробную презентацию ЖК.`,
            usedFactKeys: [...scenario.lifestyleKeys],
          },
          {
            angle: "INVESTMENT",
            title: "Параметры для оценки покупки",
            description: `Цена объекта — ${allowedFacts.priceRubles} ₽. Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю подробную презентацию ЖК.`,
            usedFactKeys: ["priceRubles"],
          },
        ];
      },
    };

    const reviewed = await createReviewedVariants(model, {
      property,
      facts,
      buyerBrief: scenario.buyerBrief,
      audience: scenario.buyerBrief.audienceContext,
      newBuild: true,
    });

    assert.deepEqual(received?.buyerBrief, scenario.buyerBrief, scenario.name);
    assert.deepEqual(received?.allowedFacts, allowedFacts, scenario.name);
    assert.deepEqual(received?.requiredAngles, scenario.expectedAngles, scenario.name);
    assert.deepEqual(reviewed.map((item) => item.angle), scenario.expectedAngles, scenario.name);
    assert.equal(new Set(reviewed.map((item) => item.content.title)).size, scenario.expectedAngles.length, scenario.name);
    assert.ok(reviewed.every((item) => item.newBuildAcceptance?.status === "NEEDS_DATA"), scenario.name);
    assert.ok(reviewed.every((item) => item.content.complianceStatus !== "BLOCKED"), scenario.name + ": missing publication-readiness data must not block a draft");
    assert.ok(reviewed.every((item) => item.critique.verdict !== "BLOCK"), scenario.name);

    // Reuse the production editorial and publication reports for each angle.
    // These intentionally incomplete synthetic fixtures must remain below 9/10;
    // a good angle-conformance result is not a publication approval.
    for (const item of reviewed) {
      const acceptance = item.newBuildAcceptance;
      assert.ok(acceptance, scenario.name + ": missing new-build acceptance report");
      assert.equal(acceptance.criteria.length, 5, scenario.name);
      assert.equal(acceptance.maximumScore, 10, scenario.name);
      assert.ok(acceptance.score < acceptance.threshold, scenario.name + ": incomplete fixture must not reach 9/10");
      assert.ok(acceptance.hardBlockers.length > 0, scenario.name + ": editorial diagnostics must remain visible");
      assert.equal(item.critique.intelligence.quality.dimensions.length, 7, scenario.name);
      assert.ok(item.critique.angleConformance, scenario.name + ": missing angle-specific diagnosis");
      assert.equal(item.critique.angleConformance?.checks.length, item.angle === "INVESTMENT" ? 4 : 2, scenario.name);
    }

    assert.deepEqual(
      reviewed.map((item) => item.content.claims.map((claim) => claim.claim)),
      scenario.expectedAngles.map((angle) => angle === "FACT_FIRST"
        ? [`complexName=${allowedFacts.complexName}`, `areaM2=${allowedFacts.areaM2}`]
        : angle === "LIFESTYLE"
          ? scenario.lifestyleKeys.map((key) => `${key}=${allowedFacts[key]}`)
          : [`priceRubles=${allowedFacts.priceRubles}`]),
      scenario.name,
    );
  }
});


test("Copy Critic returns actionable routed feedback for a buyer-angle mismatch", async () => {
  const model: CopywriterModel = {
    async generate() {
      return [{
        angle: "INVESTMENT",
        title: "Квартира для покупки",
        description: "Цена объекта — 6 490 000 ₽. Это инвестиция с гарантированной доходностью. Напишите в чат, чтобы получить расчёт.",
        usedFactKeys: ["priceRubles"],
      }];
    },
  };
  const facts = [{
    key: "priceRubles",
    value: 6490000,
    provenance: { source: "operator" as const, observedAt: "2026-12-19T00:00:00Z", verifiedAt: "2026-12-19T00:00:00Z" },
  }];
  const [reviewed] = await createReviewedVariants(model, {
    property,
    facts,
    buyerBrief: { primaryGoal: "Купить первое жильё для себя", audienceContext: "Покупатель выбирает квартиру для собственного проживания" },
  });

  const issue = reviewed?.critique.issues.find((item) => item.code === "angle_buyer_goal_supports_investment_angle");
  assert.ok(issue, "buyer-angle mismatch should be represented as a critic issue");
  assert.equal(issue.route, "BUYER_STRATEGY");
  assert.match(issue.reason, /Buyer Brief/);
  assert.match(issue.suggestedAction, /задаче из Buyer Brief/);
  assert.equal(issue.severity, "REVIEW");
});


test("shared review pipeline routes near-duplicate variant descriptions to editorial review", async () => {
  const first = "Планировка объединяет кухню-гостиную и отдельную спальню. Общая зона подходит для приготовления еды и отдыха, а отдельная комната остается пространством для сна. Такое распределение помогает понять, как использовать каждую часть квартиры в повседневной жизни. Напишите в чат «ПЛАН», чтобы получить схему.";
  const lightlyEdited = "Планировка объединяет кухню-гостиную и отдельную спальню. Общая зона подходит для приготовления еды и отдыха, а отдельная комната остается пространством для сна. Такое распределение позволяет понять, как использовать каждую часть квартиры в повседневной жизни. Напишите в чат «ПЛАН», чтобы получить схему.";
  const model: CopywriterModel = {
    async generate() {
      return [
        { angle: "FACT_FIRST", title: "Квартира с отдельной спальней", description: first, usedFactKeys: [] },
        { angle: "LIFESTYLE", title: "Общая зона и отдельная спальня", description: lightlyEdited, usedFactKeys: [] },
      ];
    },
  };
  const reviewed = await createReviewedVariants(model, { property, facts: [] });
  assert.equal(reviewed.length, 2);
  for (const variant of reviewed) {
    assert.equal(variant.content.complianceStatus, "REVIEW");
    const issue = variant.critique.issues.find((item) => item.code === "variant_text_similarity");
    assert.ok(issue);
    assert.ok(issue.excerpt && issue.excerpt.includes("«"));
    assert.ok(issue.reason.includes("Совпадающие формулировки"));
    assert.ok(issue.suggestedAction.includes(variant.angle));
    assert.equal(variant.critique.verdict, "REVIEW");
  }
});


test("lifestyle conformance requires a functional fact and its practical explanation in the same sentence", async () => {
  const provenance = {
    source: "operator" as const,
    observedAt: "2026-12-19T00:00:00Z",
    verifiedAt: "2026-12-19T00:00:00Z",
  };
  const makeBase = async (fact: { key: string; value: number }, description: string) => {
    const facts = [{ ...fact, provenance }];
    const [base] = await createReviewedVariants({
      async generate() {
        return [{
          angle: "FACT_FIRST" as const,
          title: "Квартира",
          description: "Квартира с подтверждёнными характеристиками. Напишите в чат, чтобы уточнить детали.",
          usedFactKeys: [],
        }];
      },
    }, { property, facts });
    return critiqueCopy(
      { ...base!.content, description },
      facts,
      undefined,
      { angle: "LIFESTYLE" },
    );
  };

  const totalAreaOnly = await makeBase(
    { key: "areaM2", value: 26.8 },
    "Площадь студии — 26,8 м². Это позволяет организовать зону для сна и отдыха.",
  );
  assert.equal(totalAreaOnly.angleConformance?.status, "NOT_ASSESSABLE");

  const explanationDetachedFromFact = await makeBase(
    { key: "kitchenLivingAreaM2", value: 19.6 },
    "Кухня-гостиная — 19,6 м². Такое пространство позволяет организовать общую зону для еды и отдыха.",
  );
  assert.equal(explanationDetachedFromFact.angleConformance?.status, "REVIEW");
  assert.ok(explanationDetachedFromFact.angleConformance?.checks
    .some((check) => check.id === "PRACTICAL_USE_EXPLANATION" && !check.passed));

  const groundedExplanation = await makeBase(
    { key: "kitchenLivingAreaM2", value: 19.6 },
    "Кухня-гостиная площадью 19,6 м² позволяет организовать общую зону для еды и отдыха.",
  );
  assert.equal(groundedExplanation.angleConformance?.status, "PASS");
});


test("FACT_FIRST requires the ЖК and a distinct verified fact, not duplicated structured characteristics", async () => {
  const provenance = {
    source: "operator" as const,
    observedAt: "2026-12-19T00:00:00Z",
    verifiedAt: "2026-12-19T00:00:00Z",
  };
  const facts = [
    { key: "complexName", value: "ЖК Северный парк", provenance },
    { key: "rooms", value: 2, provenance },
    { key: "areaM2", value: 61.4, provenance },
    { key: "floor", value: 5, provenance },
    { key: "bedroomAreaM2", value: 13.1, provenance },
  ];
  const [base] = await createReviewedVariants({
    async generate() {
      return [{
        angle: "FACT_FIRST" as const,
        title: "Отдельная спальня 13,1 м²",
        description: "ЖК Северный парк — отдельная спальня 13,1 м². Напишите в чат.",
        usedFactKeys: ["complexName", "bedroomAreaM2"],
      }];
    },
  }, { property, facts });
  const missingDistinctFact = critiqueCopy(
    { ...base!.content, description: "ЖК Северный парк — двухкомнатная квартира площадью 61,4 м² на 5 этаже. Напишите в чат." },
    facts,
    undefined,
    { angle: "FACT_FIRST" },
  );
  assert.equal(missingDistinctFact.angleConformance?.status, "REVIEW");
  assert.ok(missingDistinctFact.angleConformance?.checks
    .some((check) => check.id === "BUYER_RELEVANT_FACT_IN_OPENING" && !check.passed));

  const missingComplex = critiqueCopy(
    { ...base!.content, description: "Отдельная спальня 13,1 м². " + "Описание без названия комплекса. ".repeat(8) + "ЖК Северный парк." },
    facts,
    undefined,
    { angle: "FACT_FIRST" },
  );
  assert.equal(missingComplex.angleConformance?.status, "REVIEW");

  const correctOpening = critiqueCopy(
    { ...base!.content, description: "ЖК Северный парк — отдельная спальня 13,1 м². Напишите в чат." },
    facts,
    undefined,
    { angle: "FACT_FIRST" },
  );
  assert.equal(correctOpening.angleConformance?.status, "PASS");
});

test("INVESTMENT uses structured sale price without copying it and still requires financial context", async () => {
  const provenance = {
    source: "operator" as const,
    observedAt: "2026-12-19T00:00:00Z",
    verifiedAt: "2026-12-19T00:00:00Z",
  };
  const facts = [{ key: "priceRubles", value: 6450000, provenance }];
  const [base] = await createReviewedVariants({
    async generate() {
      return [{
        angle: "INVESTMENT" as const,
        title: "Студия 26,8 м²",
        description: "Студия 26,8 м². Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю подробную презентацию ЖК.",
        usedFactKeys: ["priceRubles"],
      }];
    },
  }, { property, facts });
  const priceOnly = critiqueCopy(
    base!.content,
    facts,
    undefined,
    { angle: "INVESTMENT" },
  );
  assert.equal(priceOnly.angleConformance?.status, "REVIEW");
  assert.ok(priceOnly.angleConformance?.checks
    .some((check) => check.id === "FINANCIAL_CONTEXT" && !check.passed));

  const priceFact = facts[0]!;
  assert.equal(isVerifiedFactExpressedInText(priceFact, "Цена — 6,45 млн ₽."), true);
  assert.equal(isVerifiedFactExpressedInText(priceFact, "Аудитория — 6,45 млн пользователей."), false,
    "a million-count with a different unit must not substantiate a ruble price");

  const wrongUnit = critiqueCopy(
    {
      ...base!.content,
      title: "6,45 млн пользователей",
      description: "В проекте — аудитория 6,45 млн пользователей. Арендная ставка и расходы требуют отдельного расчёта.",
    },
    facts,
    undefined,
    {
      angle: "INVESTMENT",
      buyerBrief: { primaryGoal: "Оценить цену входа и достаточность данных для финансового анализа" },
    },
  );
  assert.equal(wrongUnit.angleConformance?.checks
    .some((check) => check.id === "KNOWN_ENTRY_PARAMETER" && check.passed), true,
  "the verified sale price remains available as a structured listing characteristic, independent of copy text");

  const missingBuyerBrief = critiqueCopy(
    { ...base!.content, description: "Студия 26,8 м². Данных об аренде и эксплуатационных расходах нет, поэтому доходность без отдельного расчёта оценить нельзя." },
    facts,
    undefined,
    { angle: "INVESTMENT" },
  );
  assert.equal(missingBuyerBrief.angleConformance?.status, "REVIEW");
  assert.ok(missingBuyerBrief.angleConformance?.checks
    .some((check) => check.id === "BUYER_GOAL_SUPPORTS_INVESTMENT_ANGLE" && !check.passed));

  const disclaimerCannotMaskYield = critiqueCopy(
    { ...base!.content, description: "Студия 26,8 м². Данных об аренде нет, но доходность составит 12% годовых." },
    facts,
    undefined,
    {
      angle: "INVESTMENT",
      buyerBrief: { primaryGoal: "Понять, достаточно ли исходных параметров для финансового анализа" },
    },
  );
  assert.equal(disclaimerCannotMaskYield.angleConformance?.checks
    .some((check) => check.id === "NO_UNSUPPORTED_RETURN_PROMISE" && !check.passed), true,
  "a missing-data disclaimer must not neutralize a quantified unsupported yield claim");

  const unsupportedRent = critiqueCopy(
    { ...base!.content, description: "Студия 26,8 м². Арендная ставка составит 45 000 ₽ в месяц." },
    facts,
    undefined,
    {
      angle: "INVESTMENT",
      buyerBrief: { primaryGoal: "Понять, достаточно ли исходных параметров для финансового анализа" },
    },
  );
  assert.equal(unsupportedRent.angleConformance?.checks
    .some((check) => check.id === "NO_UNSUPPORTED_RETURN_PROMISE" && !check.passed), true,
  "an unverified rental rate must not be presented as a fact");

  const disclaimerCannotMaskQualitativeIncomePromise = critiqueCopy(
    { ...base!.content, description: "Студия 26,8 м². Данных об аренде пока нет, но квартира будет приносить стабильный доход." },
    facts,
    undefined,
    {
      angle: "INVESTMENT",
      buyerBrief: { primaryGoal: "Понять, достаточно ли исходных параметров для финансового анализа" },
    },
  );
  assert.equal(disclaimerCannotMaskQualitativeIncomePromise.angleConformance?.checks
    .some((check) => check.id === "NO_UNSUPPORTED_RETURN_PROMISE" && !check.passed), true,
  "a missing-data disclaimer must not neutralize an unquantified positive rental-income promise");

  const disclaimerCannotMaskGuaranteedPayback = critiqueCopy(
    { ...base!.content, description: "Студия 26,8 м². Данных об аренде и эксплуатационных расходах нет, но окупаемость гарантирована." },
    facts,
    undefined,
    {
      angle: "INVESTMENT",
      buyerBrief: { primaryGoal: "Понять, достаточно ли исходных параметров для финансового анализа" },
    },
  );
  assert.equal(disclaimerCannotMaskGuaranteedPayback.angleConformance?.checks
    .some((check) => check.id === "NO_UNSUPPORTED_RETURN_PROMISE" && !check.passed), true,
  "a missing-data disclaimer must not neutralize a qualitative guarantee of payback");
  assert.match(
    disclaimerCannotMaskGuaranteedPayback.issues.find((issue) => issue.code === "angle_no_unsupported_return_promise")?.suggestedAction ?? "",
    /Удалите неподтверждённое обещание аренды, доходности или окупаемости/u,
    "the repair instruction must address the unsupported financial promise rather than redirecting the buyer strategy",
  );

  const verifiedRentDoesNotProveYield = critiqueCopy(
    { ...base!.content, description: "Студия 26,8 м². Арендная ставка — 45 000 ₽ в месяц. Доходность составит 12% годовых." },
    [...facts, { key: "rentRublesPerMonth", value: 45000, provenance: {
      source: "operator" as const,
      observedAt: "2026-12-19T00:00:00Z",
      verifiedAt: "2026-12-19T00:00:00Z",
    } }],
    undefined,
    {
      angle: "INVESTMENT",
      buyerBrief: { primaryGoal: "Понять, достаточно ли исходных параметров для финансового анализа" },
    },
  );
  assert.equal(verifiedRentDoesNotProveYield.angleConformance?.checks
    .some((check) => check.id === "NO_UNSUPPORTED_RETURN_PROMISE" && !check.passed), true,
  "a verified rent amount must not be treated as evidence for a claimed yield");

  const honestGap = critiqueCopy(
    { ...base!.content, description: "Студия 26,8 м². Данных об аренде и эксплуатационных расходах нет, поэтому доходность без отдельного расчёта оценить нельзя." },
    facts,
    undefined,
    {
      angle: "INVESTMENT",
      buyerBrief: { primaryGoal: "Понять, достаточно ли исходных параметров для финансового анализа" },
    },
  );
  assert.equal(honestGap.angleConformance?.status, "PASS");
});


test("shared pipeline flags repeated strategy arguments even when copy text differs", async () => {
  const shared = {
    buyerNeed: "Сравнить варианты покупки",
    primaryArgument: "Стоимость квартиры помогает сравнить варианты входа",
    supportingFactKeys: [],
    objectionAddressed: null,
    narrativeLogic: "Сначала назвать цену, затем объяснить её роль при сравнении",
  };
  const model: CopywriterModel = {
    async generate() {
      return [
        {
          angle: "FACT_FIRST",
          title: "Квартира 42 м²",
          description: "Площадь и планировка собраны в одном решении. Здесь удобно сопоставить основные параметры объекта перед выбором.",
          usedFactKeys: [],
          strategyMap: shared,
        },
        {
          angle: "INVESTMENT",
          title: "Параметры покупки",
          description: "Для финансового решения важно отдельно оценить расходы владения и будущие поступления. Одной стоимости недостаточно для вывода.",
          usedFactKeys: ["priceRubles"],
          strategyMap: { ...shared, narrativeLogic: "Сначала назвать цену, затем объяснить её роль при сравнении" },
        },
      ];
    },
  };
  const strategyFacts = [{
    key: "priceRubles",
    value: 6450000,
    provenance: { source: "operator" as const, observedAt: "2026-12-19T00:00:00Z", verifiedAt: "2026-12-19T00:00:00Z" },
  }];
  const reviewed = await createReviewedVariants(model, { property, facts: strategyFacts });
  for (const variant of reviewed) {
    assert.ok(variant.critique.issues.some((issue) => issue.code === "variant_strategy_reuse"));
    assert.equal(variant.content.complianceStatus, "REVIEW");
  }
});


test("shared pipeline flags variants that reuse the same evidence bundle", async () => {
  const facts = [
    { key: "areaM2", value: 56, provenance: { source: "operator" as const, observedAt: "2026-12-19T00:00:00Z", verifiedAt: "2026-12-19T00:00:00Z" } },
    { key: "rooms", value: 2, provenance: { source: "operator" as const, observedAt: "2026-12-19T00:00:00Z", verifiedAt: "2026-12-19T00:00:00Z" } },
    { key: "floor", value: 8, provenance: { source: "operator" as const, observedAt: "2026-12-19T00:00:00Z", verifiedAt: "2026-12-19T00:00:00Z" } },
    { key: "priceRubles", value: 6450000, provenance: { source: "operator" as const, observedAt: "2026-12-19T00:00:00Z", verifiedAt: "2026-12-19T00:00:00Z" } },
  ];
  const model: CopywriterModel = {
    async generate() {
      return [
        {
          angle: "FACT_FIRST",
          title: "Двухкомнатная квартира, 56 м²",
          description: "Площадь 56 м² и две комнаты дают базу для оценки планировки. Сначала можно сопоставить метраж с привычным составом помещений, а затем изучить детали объекта.",
          usedFactKeys: ["areaM2", "rooms"],
          strategyMap: {
            buyerNeed: null,
            primaryArgument: "Метраж и число комнат помогают оценить состав пространства",
            supportingFactKeys: ["areaM2", "rooms"],
            objectionAddressed: null,
            narrativeLogic: "Сначала площадь, затем число комнат и их совместная оценка",
          },
        },
        {
          angle: "INVESTMENT",
          title: "Цена квартиры и параметры входа",
          description: "Финансовое решение требует сопоставить параметры квартиры с личным бюджетом. Известные характеристики дают основу для первичной оценки, а расходы владения нужно проверить отдельно.",
          usedFactKeys: ["areaM2", "rooms"],
          strategyMap: {
            buyerNeed: null,
            primaryArgument: "Финансовое решение начинается с оценки параметров объекта",
            supportingFactKeys: ["areaM2", "rooms"],
            objectionAddressed: null,
            narrativeLogic: "Сначала обозначить параметры, затем перейти к проверке бюджета",
          },
        },
      ];
    },
  };
  const reviewed = await createReviewedVariants(model, { property, facts });
  for (const variant of reviewed) {
    assert.ok(variant.critique.issues.some((issue) => issue.code === "variant_evidence_reuse"));
    assert.equal(variant.content.complianceStatus, "REVIEW");
  }
});

test("shared evidence is not penalized when no alternative trusted facts exist", async () => {
  const facts = [
    { key: "areaM2", value: 56, provenance: { source: "operator" as const, observedAt: "2026-12-19T00:00:00Z", verifiedAt: "2026-12-19T00:00:00Z" } },
    { key: "rooms", value: 2, provenance: { source: "operator" as const, observedAt: "2026-12-19T00:00:00Z", verifiedAt: "2026-12-19T00:00:00Z" } },
  ];
  const model: CopywriterModel = {
    async generate() {
      return [
        {
          angle: "FACT_FIRST",
          title: "Двухкомнатная квартира, 56 м²",
          description: "Площадь и число комнат помогают оценить состав квартиры. Этих подтверждённых параметров достаточно для первичного знакомства с объектом.",
          usedFactKeys: ["areaM2", "rooms"],
          strategyMap: { buyerNeed: null, primaryArgument: "Оценка состава квартиры", supportingFactKeys: ["areaM2", "rooms"], objectionAddressed: null, narrativeLogic: "Сначала площадь, затем число комнат" },
        },
        {
          angle: "LIFESTYLE",
          title: "Пространство для повседневных задач",
          description: "Две комнаты в квартире площадью 56 м² задают основу планировки. Дополнительных подтверждённых особенностей в исходных данных нет.",
          usedFactKeys: ["areaM2", "rooms"],
          strategyMap: { buyerNeed: null, primaryArgument: "Понимание доступного пространства", supportingFactKeys: ["areaM2", "rooms"], objectionAddressed: null, narrativeLogic: "Сначала число комнат, затем площадь" },
        },
      ];
    },
  };
  const reviewed = await createReviewedVariants(model, { property, facts });
  assert.ok(reviewed.every((variant) => !variant.critique.issues.some((issue) => issue.code === "variant_evidence_reuse")));
});

test("shared pipeline requires strategy support facts to appear in the variant text", async () => {
  const facts = [{
    key: "areaM2",
    value: 56,
    provenance: { source: "operator" as const, observedAt: "2026-12-19T00:00:00Z", verifiedAt: "2026-12-19T00:00:00Z" },
  }];
  const model: CopywriterModel = {
    async generate() {
      return [{
        angle: "FACT_FIRST",
        title: "Квартира с параметрами",
        description: "Вариант для оценки объекта по известным параметрам. Напишите в чат, чтобы обсудить детали и доступные сведения.",
        usedFactKeys: ["areaM2"],
        strategyMap: {
          buyerNeed: null,
          primaryArgument: "Площадь помогает оценить пространство",
          supportingFactKeys: ["areaM2"],
          objectionAddressed: null,
          narrativeLogic: "Сначала показать параметр, затем объяснить его значение",
        },
      }];
    },
  };
  const [reviewed] = await createReviewedVariants(model, { property, facts });
  assert.ok(reviewed?.critique.issues.some((issue) =>
    issue.code === "variant_strategy_evidence_mismatch" &&
    issue.reason.includes("не выражены в тексте") &&
    issue.reason.includes("areaM2"),
  ));
  assert.equal(reviewed?.content.complianceStatus, "REVIEW");
});

test("shared pipeline accepts a variant-specific Buyer Brief requirement as its buyerNeed", async () => {
  const facts = [{
    key: "bedroomAreaM2",
    value: 12.4,
    provenance: { source: "operator" as const, observedAt: "2026-12-19T00:00:00Z", verifiedAt: "2026-12-19T00:00:00Z" },
  }];
  const model: CopywriterModel = {
    async generate() {
      return [{
        angle: "LIFESTYLE",
        title: "Квартира с отдельной спальней",
        description: "Отдельная спальня площадью 12,4 м² отделяет место для сна от общей зоны.",
        usedFactKeys: ["bedroomAreaM2"],
        strategyMap: {
          buyerNeed: "Отдельная спальня",
          primaryArgument: "Отдельная спальня закрывает обязательное требование покупателя",
          supportingFactKeys: ["bedroomAreaM2"],
          objectionAddressed: null,
          narrativeLogic: "Сначала показать отдельную спальню, затем объяснить её роль в планировке",
        },
      }];
    },
  };
  const [reviewed] = await createReviewedVariants(model, {
    property,
    facts,
    buyerBrief: {
      primaryGoal: "Подобрать квартиру для первой покупки",
      hardRequirements: ["Отдельная спальня"],
      preferences: ["Лоджия"],
      concerns: ["Какой будет ежемесячный платёж?"],
    },
  });
  assert.equal(reviewed?.critique.issues.some((issue) =>
    issue.code === "variant_strategy_evidence_mismatch" &&
    issue.reason.includes("buyerNeed"),
  ), false);
});

test("shared pipeline reviews a buyer strategy whose supporting facts do not support its selected need", async () => {
  const facts = [
    {
      key: "bedroomAreaM2",
      value: 12.4,
      provenance: { source: "operator" as const, observedAt: "2026-12-19T00:00:00Z", verifiedAt: "2026-12-19T00:00:00Z" },
    },
    {
      key: "priceRubles",
      value: 8950000,
      provenance: { source: "operator" as const, observedAt: "2026-12-19T00:00:00Z", verifiedAt: "2026-12-19T00:00:00Z" },
    },
  ];
  const model: CopywriterModel = {
    async generate() {
      return [{
        angle: "LIFESTYLE",
        title: "Квартира с отдельной спальней",
        description: "Отдельная спальня площадью 12,4 м². Стоимость квартиры — 8 950 000 ₽.",
        usedFactKeys: ["bedroomAreaM2", "priceRubles"],
        strategyMap: {
          buyerNeed: "Отдельная спальня",
          primaryArgument: "Стоимость квартиры помогает оценить бюджет покупки",
          supportingFactKeys: ["priceRubles"],
          objectionAddressed: null,
          narrativeLogic: "Сначала назвать цену, затем связать её с выбором квартиры",
        },
      }];
    },
  };
  const [reviewed] = await createReviewedVariants(model, {
    property,
    facts,
    buyerBrief: {
      primaryGoal: "Подобрать квартиру для первой покупки",
      hardRequirements: ["Отдельная спальня"],
    },
  });
  assert.ok(reviewed?.critique.issues.some((issue) =>
    issue.code === "variant_strategy_evidence_mismatch" &&
    issue.reason.includes("не подтверждают выбранную задачу покупателя"),
  ));
  assert.equal(reviewed?.content.complianceStatus, "REVIEW");
});

test("shared pipeline checks strategy map against Buyer Brief and used fact trace", async () => {
  const model: CopywriterModel = {
    async generate() {
      return [{
        angle: "FACT_FIRST",
        title: "Квартира с параметрами",
        description: "Вариант для оценки объекта по известным параметрам. Напишите в чат, чтобы обсудить детали и доступные сведения.",
        usedFactKeys: [],
        strategyMap: {
          buyerNeed: "Найти квартиру для семьи",
          primaryArgument: "Известные параметры помогают сравнить объект",
          supportingFactKeys: ["priceRubles"],
          objectionAddressed: null,
          narrativeLogic: "Сначала показать параметры, затем объяснить их роль при сравнении",
        },
      }];
    },
  };
  const [reviewed] = await createReviewedVariants(model, {
    property,
    facts: [],
    buyerBrief: { primaryGoal: "Оценить вариант для сдачи в аренду" },
  });
  assert.ok(reviewed?.critique.issues.some((issue) =>
    issue.code === "variant_strategy_evidence_mismatch" &&
    issue.reason.includes("Buyer Brief") &&
    issue.reason.includes("priceRubles"),
  ));
  assert.equal(reviewed?.content.complianceStatus, "REVIEW");
});

test("same apartment produces buyer-specific arguments when only Buyer Brief changes", async () => {
  const facts = [{
    key: "bedroomAreaM2",
    value: 12.4,
    provenance: { source: "operator" as const, observedAt: "2026-12-19T00:00:00Z", verifiedAt: "2026-12-19T00:00:00Z" },
  }];
  const briefs = [
    {
      primaryGoal: "Найти первую квартиру с отдельным местом для сна",
      hardRequirements: ["Отдельная спальня"],
      concerns: ["Не хочу совмещать место для сна с кухней"],
      reportedStatements: ["Важно, чтобы спальня была отдельной"],
    },
    {
      primaryGoal: "Разделить личное и общее пространство при переезде",
      hardRequirements: ["Самостоятельная спальня"],
      concerns: ["Нужно сохранить отдельную личную зону"],
      observedActions: ["Сравнивает планировки с отдельными спальнями"],
    },
  ] as const;
  const model: CopywriterModel = {
    async generate(input) {
      const goal = input.buyerBrief?.primaryGoal;
      const isFirstHome = goal === briefs[0].primaryGoal;
      return [{
        angle: "LIFESTYLE",
        title: "Квартира с отдельной спальней",
        description: isFirstHome
          ? "Отдельная спальня 12,4 м² позволяет организовать место для сна вне общей кухонной зоны."
          : "Спальня 12,4 м² формирует самостоятельную личную зону, отдельную от общего пространства квартиры.",
        usedFactKeys: ["bedroomAreaM2"],
        strategyMap: {
          buyerNeed: goal ?? null,
          primaryArgument: isFirstHome
            ? "Отдельное место для сна не совмещено с кухонной зоной."
            : "Планировка разделяет личную спальню и общее пространство.",
          supportingFactKeys: ["bedroomAreaM2"],
          objectionAddressed: input.buyerBrief?.concerns?.[0] ?? null,
          narrativeLogic: isFirstHome
            ? "Сначала показать отдельную спальню как решение задачи первой покупки, затем объяснить её отличие от общей зоны."
            : "Сначала показать самостоятельную личную зону, затем связать её с задачей разделения пространства при переезде.",
        },
      }];
    },
  };

  const [firstHome] = await createReviewedVariants(model, { property, facts, buyerBrief: briefs[0] });
  const [movingFamily] = await createReviewedVariants(model, { property, facts, buyerBrief: briefs[1] });

  assert.deepEqual(firstHome?.content.claims.map((claim) => claim.claim), ["bedroomAreaM2=12.4"]);
  assert.deepEqual(movingFamily?.content.claims.map((claim) => claim.claim), ["bedroomAreaM2=12.4"]);
  assert.equal(firstHome?.content.generator?.strategyMap?.buyerNeed, briefs[0].primaryGoal);
  assert.equal(movingFamily?.content.generator?.strategyMap?.buyerNeed, briefs[1].primaryGoal);
  assert.notEqual(firstHome?.content.description, movingFamily?.content.description);
  assert.notEqual(
    firstHome?.content.generator?.strategyMap?.primaryArgument,
    movingFamily?.content.generator?.strategyMap?.primaryArgument,
  );
  assert.notEqual(
    firstHome?.content.generator?.strategyMap?.narrativeLogic,
    movingFamily?.content.generator?.strategyMap?.narrativeLogic,
  );
});


test("shared pipeline flags a central argument that contradicts the actual buyer-specific copy", async () => {
  const provenance = { source: "operator" as const, observedAt: "2026-12-19T00:00:00Z", verifiedAt: "2026-12-19T00:00:00Z" };
  const buyerBrief = {
    primaryGoal: "Найти квартиру с отдельной спальней",
    hardRequirements: ["Отдельная спальня"],
  };
  const facts = [
    { key: "bedroomAreaM2", value: 12.4, provenance },
    { key: "priceRubles", value: "5 140 000 ₽", provenance },
  ];
  const model: CopywriterModel = {
    async generate() {
      return [{
        angle: "LIFESTYLE",
        title: "Отдельная спальня 12,4 м²",
        description: "Отдельная спальня 12,4 м² позволяет выделить личное место для сна отдельно от общей зоны.",
        usedFactKeys: ["bedroomAreaM2"],
        strategyMap: {
          buyerNeed: buyerBrief.primaryGoal,
          primaryArgument: "Цена квартиры — 5 140 000 ₽.",
          supportingFactKeys: ["bedroomAreaM2"],
          objectionAddressed: null,
          narrativeLogic: "Сначала показать отдельную спальню, затем связать её с задачей покупателя.",
        },
      }];
    },
  };
  const [reviewed] = await createReviewedVariants(model, { property, facts, buyerBrief });
  assert.equal(reviewed?.critique.issues.some((issue) =>
    issue.code === "variant_strategy_evidence_mismatch" &&
    issue.reason.includes("центральный аргумент содержит факты вне supportingFactKeys/usedFactKeys"),
  ), true);
  assert.equal(reviewed?.critique.verdict, "REVIEW");
  assert.notEqual(reviewed?.content.complianceStatus, "BLOCKED", "strategy diagnostics remain advisory");

  const unrelatedButDeclaredModel: CopywriterModel = {
    async generate() {
      return [{
        angle: "LIFESTYLE",
        title: "Отдельная спальня 12,4 м²",
        description: "Отдельная спальня 12,4 м² выделяет личное место для сна. Цена квартиры — 5 140 000 ₽.",
        usedFactKeys: ["bedroomAreaM2", "priceRubles"],
        strategyMap: {
          buyerNeed: buyerBrief.primaryGoal,
          primaryArgument: "Цена квартиры — 5 140 000 ₽.",
          supportingFactKeys: ["bedroomAreaM2", "priceRubles"],
          objectionAddressed: null,
          narrativeLogic: "Сначала показать цену, затем перейти к спальне.",
        },
      }];
    },
  };
  const [unrelatedButDeclared] = await createReviewedVariants(unrelatedButDeclaredModel, { property, facts, buyerBrief });
  assert.equal(unrelatedButDeclared?.critique.issues.some((issue) =>
    issue.code === "variant_strategy_evidence_mismatch" &&
    issue.reason.includes("центральный аргумент опирается на факт, не относящийся к выбранной задаче покупателя"),
  ), true, "declaring an unrelated fact must not make it relevant to the selected buyer need");
});

test("primary draft ranking chooses the strongest reviewed result, never a blocked draft", () => {
  const make = (
    angle: "FACT_FIRST" | "LIFESTYLE" | "INVESTMENT",
    verdict: "PASS" | "REVIEW" | "BLOCK",
    score: number,
    minimumCriterionScore: number,
    hardBlockers: string[] = [],
    issueCount = 0,
  ) => ({
    angle,
    content: { complianceStatus: "REVIEW" },
    critique: { verdict, issues: Array.from({ length: issueCount }, () => ({})) },
    newBuildAcceptance: {
      status: "NOT_READY",
      score,
      maximumScore: 10,
      threshold: 9,
      criteria: [{ key: "HOOK", score: minimumCriterionScore, maximumScore: 2 }],
      checks: [],
      hardBlockers,
      managerQuestions: [],
    },
  }) as unknown as ReviewedContent;

  const weakerFirst = make("FACT_FIRST", "REVIEW", 6, 1, ["missing_price"], 3);
  const strongerSecond = make("LIFESTYLE", "REVIEW", 8, 2, [], 1);
  const blockedDespiteScore = make("INVESTMENT", "PASS", 10, 2, ["unsupported_claim"], 0);
  const ranked = rankReviewedVariants([weakerFirst, blockedDespiteScore, strongerSecond]);

  assert.deepEqual(ranked.map((item) => item.angle), ["LIFESTYLE", "INVESTMENT", "FACT_FIRST"]);
  assert.equal(ranked[0], strongerSecond, "a safe reviewed draft must outrank every draft with a hard blocker");
  assert.equal(ranked[1], blockedDespiteScore);
  assert.equal(ranked[2], weakerFirst);
});

test("primary draft ranking uses a stable editorial tie-break instead of model return order", () => {
  const make = (angle: "FACT_FIRST" | "LIFESTYLE" | "INVESTMENT") => ({
    angle,
    content: { complianceStatus: "REVIEW" },
    critique: { verdict: "REVIEW", issues: [] },
    newBuildAcceptance: {
      status: "NOT_READY",
      score: 5,
      criteria: [{ key: "HOOK", score: 1, maximumScore: 2 }],
      hardBlockers: [],
    },
  }) as unknown as ReviewedContent;
  const ranked = rankReviewedVariants([make("INVESTMENT"), make("LIFESTYLE"), make("FACT_FIRST")]);
  assert.deepEqual(ranked.map((item) => item.angle), ["FACT_FIRST", "LIFESTYLE", "INVESTMENT"]);
});


test("primary draft ranking follows the explicit Buyer Brief goal when editorial quality is tied", () => {
  const make = (angle: "FACT_FIRST" | "LIFESTYLE" | "INVESTMENT", buyerNeed: string | null) => ({
    angle,
    content: {
      complianceStatus: "REVIEW",
      generator: { strategyMap: { buyerNeed } },
    },
    critique: { verdict: "REVIEW", issues: [] },
    newBuildAcceptance: {
      status: "NOT_READY",
      score: 5,
      criteria: [{ key: "HOOK", score: 1, maximumScore: 2 }],
      hardBlockers: [],
    },
  }) as unknown as ReviewedContent;
  const buyerBrief = {
    primaryGoal: "Найти квартиру с отдельной спальней",
    hardRequirements: ["Кухня-гостиная"],
  };
  const ranked = rankReviewedVariants([
    make("FACT_FIRST", "Кухня-гостиная"),
    make("INVESTMENT", null),
    make("LIFESTYLE", "Найти квартиру с отдельной спальней"),
  ], buyerBrief);
  assert.deepEqual(ranked.map((item) => item.angle), ["LIFESTYLE", "FACT_FIRST", "INVESTMENT"]);
});

test("primary draft ranking orders hard requirements, preferences and concerns when quality is tied", () => {
  const make = (angle: "FACT_FIRST" | "LIFESTYLE" | "INVESTMENT", buyerNeed: string | null) => ({
    angle,
    content: {
      complianceStatus: "REVIEW",
      generator: { strategyMap: { buyerNeed } },
    },
    critique: { verdict: "REVIEW", issues: [] },
    newBuildAcceptance: {
      status: "NOT_READY",
      score: 5,
      criteria: [{ key: "HOOK", score: 1, maximumScore: 2 }],
      hardBlockers: [],
    },
  }) as unknown as ReviewedContent;
  const buyerBrief = {
    hardRequirements: ["Нужна отдельная спальня"],
    preferences: ["Желательна гардеробная"],
    concerns: ["Нужно проверить шумоизоляцию"],
  };
  const ranked = rankReviewedVariants([
    make("FACT_FIRST", "Нужно проверить шумоизоляцию"),
    make("INVESTMENT", "Нужна отдельная спальня"),
    make("LIFESTYLE", "Желательна гардеробная"),
  ], buyerBrief);
  assert.deepEqual(ranked.map((item) => item.angle), ["INVESTMENT", "LIFESTYLE", "FACT_FIRST"]);
});

test("shared pipeline accepts a context-only Buyer Brief without inventing a buyer need", async () => {
  const facts = [{
    key: "bedroomAreaM2",
    value: 12.4,
    provenance: { source: "operator" as const, observedAt: "2026-12-19T00:00:00Z", verifiedAt: "2026-12-19T00:00:00Z" },
  }];
  const model: CopywriterModel = {
    async generate() {
      return [{
        angle: "FACT_FIRST",
        title: "Квартира с подтверждёнными параметрами",
        description: "Площадь отдельной спальни — 12,4 м². Параметр можно сопоставить с планировкой квартиры.",
        usedFactKeys: ["bedroomAreaM2"],
        strategyMap: {
          buyerNeed: null,
          primaryArgument: "Подтверждённая площадь спальни для оценки планировки",
          supportingFactKeys: ["bedroomAreaM2"],
          objectionAddressed: null,
          narrativeLogic: "Сначала показать параметр спальни, затем его роль в оценке планировки",
        },
      }];
    },
  };
  const [reviewed] = await createReviewedVariants(model, {
    property,
    facts,
    buyerBrief: { situation: "Покупатель сравнивает варианты перед переездом" },
  });
  assert.equal(reviewed?.critique.issues.some((issue) =>
    issue.code === "variant_strategy_evidence_mismatch" &&
    issue.reason.includes("buyerNeed"),
  ), false);
  assert.notEqual(reviewed?.content.complianceStatus, "BLOCKED");
});



test("optional unavailable lead magnets do not instruct removing the mandatory presentation CTA", () => {
  const provenance = {
    source: "operator" as const,
    observedAt: "2026-12-19T00:00:00Z",
    verifiedAt: "2026-12-19T00:00:00Z",
  };
  const report = critiqueCopy(
    {
      id: "copy-lead-magnet-guidance",
      propertyId: "p1",
      title: "1-комнатная квартира 42,6 м²",
      description: "1-комнатная квартира площадью 42,6 м². Напишите в чат «ПРЕЗЕНТАЦИЯ», чтобы запросить подробную презентацию ЖК. Дополнительно можно запросить видеообзор квартиры.",
      sellingPoints: [],
      claims: [],
      complianceStatus: "REVIEW",
      createdAt: "2026-12-19T00:00:00Z",
    },
    [{ key: "areaM2", value: 42.6, provenance }],
  );
  assert.equal(report.intelligence.quality.cta.present, true);
  const optionalAssetIssue = report.issues.find((issue) => issue.code === "lead_magnet_unavailable");
  assert.ok(optionalAssetIssue);
  assert.match(optionalAssetIssue.suggestedAction, /Обязательный финальный CTA с запросом подробной презентации ЖК сохраните/u);
  assert.match(optionalAssetIssue.suggestedAction, /не добавляйте обещаний срока или автоматической отправки/u);
});


test("central strategy facts must be visible in the title or first 200 description characters", async () => {
  const provenance = {
    source: "operator" as const,
    observedAt: "2026-12-19T00:00:00Z",
    verifiedAt: "2026-12-19T00:00:00Z",
  };
  const facts = [
    { key: "areaM2", value: 42.6, provenance },
    { key: "priceRubles", value: "5 140 000 ₽", provenance },
  ];
  const lateArgumentModel: CopywriterModel = {
    async generate() {
      return [{
        angle: "FACT_FIRST",
        title: "Квартира 42,6 м²",
        description: "В ЖК «Северный парк» — квартира площадью 42,6 м². В описании раскрыта только базовая информация об объекте, без финансового вывода и без дополнительных обещаний покупателю. Планировка и параметры объекта позволяют сначала оценить доступное пространство, а затем перейти к финансовым условиям. Цена квартиры — 5 140 000 ₽.",
        usedFactKeys: ["areaM2", "priceRubles"],
        strategyMap: {
          buyerNeed: null,
          primaryArgument: "Цена квартиры — 5 140 000 ₽.",
          supportingFactKeys: ["priceRubles"],
          objectionAddressed: null,
          narrativeLogic: "Сначала показать цену как основной параметр сравнения.",
        },
      }];
    },
  };
  const [lateArgument] = await createReviewedVariants(lateArgumentModel, { property, facts });
  assert.ok(lateArgument?.critique.issues.some((issue) =>
    issue.code === "variant_strategy_evidence_mismatch" &&
    issue.reason.includes("центральный аргумент не раскрыт в заголовке/первом экране") &&
    issue.reason.includes("priceRubles"),
  ), "a strategy fact mentioned only after the first screen must not represent the visible central argument");
  assert.equal(lateArgument?.critique.verdict, "REVIEW");
  assert.notEqual(lateArgument?.content.complianceStatus, "BLOCKED",
    "the first-screen strategy diagnostic remains advisory");

  const visibleArgumentModel: CopywriterModel = {
    async generate() {
      return [{
        angle: "FACT_FIRST",
        title: "5,14 млн ₽ · квартира 42,6 м²",
        description: "В ЖК «Северный парк» — квартира площадью 42,6 м². Остальные параметры можно сопоставить отдельно.",
        usedFactKeys: ["areaM2", "priceRubles"],
        strategyMap: {
          buyerNeed: null,
          primaryArgument: "Цена квартиры — 5 140 000 ₽.",
          supportingFactKeys: ["priceRubles"],
          objectionAddressed: null,
          narrativeLogic: "Сначала показать цену как основной параметр сравнения.",
        },
      }];
    },
  };
  const [visibleArgument] = await createReviewedVariants(visibleArgumentModel, { property, facts });
  assert.equal(visibleArgument?.critique.issues.some((issue) =>
    issue.code === "variant_strategy_evidence_mismatch" &&
    issue.reason.includes("центральный аргумент не раскрыт в заголовке/первом экране"),
  ), false, "a verified central-argument fact in the headline is visible to the buyer");
});
