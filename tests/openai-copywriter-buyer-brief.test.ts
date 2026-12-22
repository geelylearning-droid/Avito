import assert from "node:assert/strict";
import test from "node:test";
import { OpenAICopywriterModel } from "../src/integrations/openai/openai-copywriter-model.js";

test("passport Buyer Brief reaches the actual OpenAI request as distinct operator priorities", async () => {
  const originalFetch = globalThis.fetch;
  const requests: Array<{ instructions: string; input: string }> = [];

  globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as { instructions: string; input: string };
    requests.push(body);
    const payload = JSON.parse(body.input) as { buyerBrief: { primaryGoal: string } };
    const buyerNeed = payload.buyerBrief.primaryGoal;
    return new Response(JSON.stringify({
      output_text: JSON.stringify({
        variants: [
          { angle: "FACT_FIRST", title: "Квартира 42,6 м²", description: "Площадь квартиры — 42,6 м².", usedFactKeys: ["areaM2"], strategyMap: { buyerNeed, primaryArgument: "Параметры квартиры позволяют быстро сравнить варианты", supportingFactKeys: ["areaM2"], objectionAddressed: null, narrativeLogic: "Сначала показать параметр объекта, затем оставить его для сравнения" } },
          { angle: "LIFESTYLE", title: "Планировка 42,6 м²", description: "В ЖК Пример площадь квартиры составляет 42,6 м².", usedFactKeys: ["complex", "areaM2"], strategyMap: { buyerNeed, primaryArgument: "Планировочное решение следует раскрыть через повседневный сценарий", supportingFactKeys: ["complex"], objectionAddressed: null, narrativeLogic: "Начать с практического сценария и связать его с подтверждённой особенностью" } },
          { angle: "INVESTMENT", title: "Объект 42,6 м²", description: "Для сравнения предложена квартира площадью 42,6 м².", usedFactKeys: ["areaM2"], strategyMap: { buyerNeed, primaryArgument: "Известные параметры не заменяют финансовую проверку", supportingFactKeys: ["areaM2"], objectionAddressed: null, narrativeLogic: "Показать известные параметры и обозначить границы вывода" } },
        ],
      }),
    }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;

  const common = {
    allowedFacts: { complex: "ЖК Пример", areaM2: 42.6, availability: "AVAILABLE" },
    maxTitleLength: 50,
    requiredAngles: ["FACT_FIRST", "LIFESTYLE", "INVESTMENT"] as ("FACT_FIRST" | "LIFESTYLE" | "INVESTMENT")[],
  };
  const firstBrief = {
    audienceContext: "Покупатель работает из дома",
    primaryGoal: "Найти отдельное место для работы",
    hardRequirements: ["Нужна отдельная комната"],
    preferences: ["Желательна лоджия"],
    concerns: ["Нужно проверить шумоизоляцию"],
    situation: "Работает из дома и ищет отдельное рабочее пространство",
    trigger: "Текущая квартира не позволяет разделить работу и отдых",
    financialContext: "Способ оплаты пока не уточнён",
    decisionProgress: "Изучил планировки двух жилых комплексов",
    decisionCriteria: ["Отдельная комната", "Тихая зона для работы"],
    alternativesConsidered: ["Остаться в текущей квартире", "Рассмотреть вторичный рынок"],
    reportedStatements: ["Мне важно закрывать дверь во время рабочих звонков"],
    observedActions: ["Запросил планировки с изолированными комнатами"],
    inferences: ["Возможно, важна возможность работать из дома без бытовых отвлечений"],
    hypotheses: ["Отдельная комната может быть важнее лоджии"],
    evidenceSource: "AVITO_CHAT" as const,
    evidenceCapturedAt: "2026-12-19T10:00:00.000Z",
  };
  const secondBrief = {
    audienceContext: "Семья с ребёнком",
    primaryGoal: "Подобрать квартиру для жизни семьи",
    hardRequirements: ["Нужны две изолированные комнаты"],
    preferences: ["Важна близость школы"],
    concerns: ["Беспокоит срок сдачи дома"],
    situation: "Текущая квартира стала тесной для семьи",
    trigger: "Нужно больше пространства для повседневной жизни",
    financialContext: "Планирует покупку после оценки текущей квартиры",
    decisionProgress: "Сравнивает планировки и сроки сдачи",
    decisionCriteria: ["Две изолированные комнаты", "Понятный срок получения ключей"],
    alternativesConsidered: ["Покупка вторичной квартиры", "Остаться в текущем жилье"],
    reportedStatements: ["Не хочу принимать решение, пока не понимаю срок сдачи"],
    observedActions: ["Сравнил планировки и запросил информацию о сроках"],
    inferences: ["Срок переезда может быть важнее дополнительных опций"],
    hypotheses: ["Возможна зависимость покупки от продажи текущей квартиры"],
    evidenceSource: "BUYER_INTERVIEW" as const,
    evidenceCapturedAt: "2026-12-18T10:00:00.000Z",
  };

  try {
    const model = new OpenAICopywriterModel("test-api-key", "test-model");
    const firstVariants = await model.generate({ ...common, buyerBrief: firstBrief });
    const secondVariants = await model.generate({ ...common, buyerBrief: secondBrief });
    assert.ok(firstVariants.every((variant) => variant.strategyMap?.buyerNeed === firstBrief.primaryGoal));
    assert.ok(secondVariants.every((variant) => variant.strategyMap?.buyerNeed === secondBrief.primaryGoal));
    assert.equal(new Set(firstVariants.map((variant) => variant.strategyMap?.primaryArgument)).size, 3);
    assert.equal(new Set(firstVariants.map((variant) => variant.strategyMap?.narrativeLogic)).size, 3);
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(requests.length, 2);
  const firstInput = JSON.parse(requests[0]!.input) as { allowedFacts: Record<string, string | number>; buyerBrief: typeof firstBrief };
  const secondInput = JSON.parse(requests[1]!.input) as { allowedFacts: Record<string, string | number>; buyerBrief: typeof secondBrief };

  assert.deepEqual(firstInput.allowedFacts, common.allowedFacts);
  assert.deepEqual(secondInput.allowedFacts, common.allowedFacts);
  assert.deepEqual(firstInput.buyerBrief, firstBrief);
  assert.deepEqual(secondInput.buyerBrief, secondBrief);
  assert.notEqual(requests[0]!.input, requests[1]!.input);

  for (const request of requests) {
    assert.match(request.instructions, /Use the full Buyer Brief as context, not merely as a label/i);
    assert.match(request.instructions, /Return the response as valid JSON/i);
    assert.match(request.input, /JSON/i);
    assert.match(request.instructions, /reported statements and observed actions more weight than unsupported inference or segment hypotheses/i);
    assert.match(request.instructions, /same real buyer context but explore materially different evidence-backed ways/i);
    assert.match(request.instructions, /Do not copy sensitive or unnecessary personal details into public copy/i);
    assert.match(request.instructions, /inferences explicitly as manager interpretations and hypotheses explicitly unverified/i);
    assert.match(request.instructions, /hardRequirements are non-negotiable/i);
    assert.match(request.instructions, /do not imply it is resolved and do not invent a feature/i);
    assert.match(request.instructions, /REFERENCE-DRIVEN EDITORIAL LOGIC/i);
    assert.match(request.instructions, /ACTIVE CONTENT STUDIO MVP PRECEDENCE/i);
    assert.match(request.instructions, /acceptance reports, completeness checks and publication-readiness criteria are advisory diagnostics, not permission gates/i);
    assert.match(request.instructions, /mandatory presentation CTA never blocks generation, editing, saving or export/i);
    assert.match(request.instructions, /CTA POLICY \(Avito-first\).*MANDATORY FOR NEW_BUILD SELLING LISTINGS/s);
    assert.equal((request.instructions.match(/CTA POLICY \(Avito-first\)/g) ?? []).length, 1);
    assert.doesNotMatch(request.instructions, /MANDATORY FOR EVERY SELLING LISTING/i);
    assert.doesNotMatch(request.instructions, /Do not treat a bare CTA as a lead magnet/i);
    assert.doesNotMatch(request.instructions, /apply them together with the existing property-evidence, new-build, premium-reference, compliance and editorial gates/i);

    assert.match(request.instructions, /EDITORIAL REFERENCE LIBRARY — COMPILED FROM OWNER-SUPPLIED SOURCE EXAMPLES/i);
    assert.match(request.instructions, /SADOVYE_KVARTALY — FINISHED PREMIUM APARTMENT/i);
    assert.match(request.instructions, /SHAGAL — MULTI-LEVEL TOWNHOUSE WITH PRIVATE OUTDOOR SPACE/i);
    assert.match(request.instructions, /PRIME_PARK — FINISHED PREMIUM APARTMENT WITH ENGINEERING AND EQUIPMENT/i);
    assert.match(request.instructions, /CIAN_EXPERT — NAMED ADVISER AND TRUSTED NEXT STEP/i);
    assert.match(request.instructions, /referencePattern \(one property narrative mechanism selected from SADOVYE_KVARTALY, SHAGAL, PRIME_PARK, CONCISE_FACTUAL/i);
    assert.match(request.instructions, /select narrative depth from evidence density/i);
    assert.match(request.instructions, /reference facts are NEVER property facts/i);
    assert.match(request.instructions, /do not import any reference address, brand, dimension, amenity or claim/i);
    assert.match(request.instructions, /THREE-REFERENCE CROSS-PATTERN/i);
    assert.match(request.instructions, /finished interior — verified materials, workmanship, installed systems and equipment/i);
    assert.match(request.instructions, /unfinished\/white-box — verified dimensions, volume, layout and outdoor space/i);
    assert.match(request.instructions, /unusual or multi-level layout — spatial relationships/i);
    assert.match(request.instructions, /complex-led value — verified architecture, entrances, landscaping/i);
    assert.match(request.instructions, /location-led value — a few verified destinations connected to relevant daily scenarios/i);
    assert.match(request.instructions, /The complex layer describes the environment belonging to the project; the location layer describes the wider district/i);
    assert.match(request.instructions, /EDITORIAL_REFERENCES, not performance winners/i);
    assert.match(request.instructions, /sequence of buyer decisions, not a pile of property facts/i);
    assert.match(request.instructions, /named person accepts responsibility for this exact lot/i);
    assert.match(request.instructions, /tangible intermediate information product/i);
    assert.match(request.instructions, /Do not condition this CTA on an attached asset, passport version, approval flag or delivery SLA/i);
    assert.match(request.instructions, /When input.newBuild is false, do not apply new-build-only CTA rules/i);
    assert.match(request.instructions, /The canonical NEW_BUILD CTA policy above is the only source of presentation-offer rules/i);
    assert.match(request.instructions, /exact lot → practical use → honest limitations → building\/complex → location/i);
    assert.match(request.instructions, /ANGLE STRATEGY/i);
    assert.match(request.instructions, /must differ in the buyer argument and information order/i);
    assert.match(request.instructions, /different opening argument/i);
    assert.match(request.instructions, /FIELD SEPARATION/i);
    assert.match(request.instructions, /PRICE FIELD RULE: the lot price is always a separate Avito structured characteristic/i);
    assert.match(request.instructions, /NEVER put the lot purchase price in the generated title or description/i);
    assert.match(request.instructions, /Buyer Brief outranks the requested creative angle/i);
    assert.match(request.instructions, /must not turn the offer into an investment thesis/i);
    assert.match(request.instructions, /avoid empty CTAs such as/i);
    assert.match(request.instructions, /first description sentence must add a distinct supported reason/i);
    assert.match(request.instructions, /the first 200 characters do the first-screen work together: identify the exact residential complex; include at least two available core unit parameters/i);
    assert.match(request.instructions, /the first 200 characters do the first-screen work together/i);
    assert.match(request.instructions, /when a Buyer Brief supplies a relevant priority, express a verified feature that directly supports it; otherwise use the strongest fact-linked provisional buyer hypothesis when available/i);
    assert.match(request.instructions, /title must quantify one such buyer-relevant differentiator with its exact supplied value/i);
    assert.match(request.instructions, /Prefer a second buyer-relevant supporting fact in the opening when available/i);
    assert.match(request.instructions, /not a rhetorical question/i);
    assert.match(request.instructions, /not permission to repeat every structured characteristic/i);
  }
});


test("ready lead-magnet asset reaches the actual OpenAI request and prompt rules", async () => {
  const originalFetch = globalThis.fetch;
  let request: { instructions: string; input: string } | undefined;
  const asset = {
    kind: "FLOOR_PLAN" as const,
    title: "Планировка с размерами",
    ready: true,
    approved: true,
    deliverable: true,
    deliverySla: "в течение 10 минут",
    deliverableSummary: "планировку с размерами",
  };
  globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
    request = JSON.parse(String(init?.body)) as { instructions: string; input: string };
    return new Response(JSON.stringify({
      output_text: JSON.stringify({
        variants: [
          { angle: "FACT_FIRST", title: "Квартира 56 м²", description: "Площадь квартиры — 56 м².", usedFactKeys: ["areaM2"], strategyMap: { buyerNeed: null, primaryArgument: "Фактическая площадь как параметр сравнения", supportingFactKeys: ["areaM2"], objectionAddressed: null, narrativeLogic: "Сначала дать измеримый параметр без интерпретаций" } },
          { angle: "LIFESTYLE", title: "Планировка 56 м²", description: "В этой квартире предусмотрена площадь 56 м².", usedFactKeys: ["areaM2"], strategyMap: { buyerNeed: null, primaryArgument: "Площадь следует рассматривать через сценарий использования пространства", supportingFactKeys: ["areaM2"], objectionAddressed: null, narrativeLogic: "Начать с практического сценария и объяснить значение параметра" } },
          { angle: "INVESTMENT", title: "Объект 56 м²", description: "Для сравнения доступна квартира площадью 56 м².", usedFactKeys: ["areaM2"], strategyMap: { buyerNeed: null, primaryArgument: "Известный параметр входа не заменяет финансовую проверку", supportingFactKeys: ["areaM2"], objectionAddressed: null, narrativeLogic: "Показать исходный параметр и обозначить границы вывода" } },
        ],
      }),
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
  try {
    const model = new OpenAICopywriterModel("test-api-key", "test-model");
    await model.generate({
      allowedFacts: { areaM2: 56 },
      maxTitleLength: 50,
      requiredAngles: ["FACT_FIRST", "LIFESTYLE", "INVESTMENT"],
      newBuild: true,
      displayedCharacteristics: ["56 м²", "5 этаж"],
      leadMagnetAssets: [asset],
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.ok(request);
  const payload = JSON.parse(request!.input) as { leadMagnetAssets: typeof asset[]; newBuild: boolean; displayedCharacteristics: string[] };
  assert.deepEqual(payload.leadMagnetAssets, [asset]);
  assert.equal(payload.newBuild, true);
  assert.deepEqual(payload.displayedCharacteristics, ["56 м²", "5 этаж"]);
  assert.match(request!.instructions, /Do not require a leadMagnetAssets entry for the presentation CTA/i);
  assert.match(request!.instructions, /Use attached asset metadata only to describe optional secondary services/i);
  assert.match(request!.instructions, /CTA POLICY \(Avito-first\)/i);
  assert.match(request!.instructions, /The detailed ЖК presentation is always the primary lead magnet/i);
  assert.match(request!.instructions, /owner is responsible for preparing and delivering/i);
  assert.doesNotMatch(request!.instructions, /Do not claim specific presentation contents or delivery timing/i,
    "presentation fulfilment is outside the copy generator's responsibility");
  assert.doesNotMatch(request!.instructions, /keep the NEW_BUILD copy NOT_READY/i);
  assert.match(request!.instructions, /Missing presentation file setup never blocks drafting, editing, saving or export/i);
  assert.match(request!.instructions, /never guarantee bank approval/i);
  assert.match(request!.instructions, /built-in Avito chat/i);
  assert.match(request!.instructions, /WhatsApp\/Telegram\/another messenger/i);
  assert.match(request!.instructions, /short code word/i);
  assert.match(request!.instructions, /Do not make a viewing appointment the default CTA/i);
  assert.match(request!.instructions, /never request a phone number/i);
  assert.match(request!.instructions, /internal strategyMap/i);
  assert.match(request!.instructions, /supportingFactKeys/i);
  assert.match(request!.instructions, /primaryArgument and narrativeLogic must be materially different/i);
  assert.doesNotMatch(request!.instructions, /this input currently contains no asset registry/i);
});


test("owner research can produce a separately labelled, source-linked buyer hypothesis without Buyer Brief", async () => {
  const originalFetch = globalThis.fetch;
  let request: { instructions: string; input: string } | undefined;
  globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
    request = JSON.parse(String(init?.body)) as { instructions: string; input: string };
    return new Response(JSON.stringify({ output_text: JSON.stringify({ variants: [{
      angle: "FACT_FIRST",
      title: "Квартира с подтверждёнными параметрами",
      description: "Проверенные характеристики квартиры помогут сравнить варианты. Напишите в чат, чтобы получить подробности.",
      usedFactKeys: ["areaM2"],
      strategyMap: {
        buyerNeed: null,
        primaryArgument: "Сопоставить подтверждённые параметры квартиры",
        supportingFactKeys: ["areaM2"],
        objectionAddressed: null,
        narrativeLogic: "Сначала показать объект и его измеримые параметры",
        buyerHypothesis: { statement: "Покупатель может сравнивать несколько квартир перед выбором", evidenceReferences: ["research-voronezh", "areaM2"], confidence: "LOW" },
      },
    }] }) }), { status: 200, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
  try {
    const model = new OpenAICopywriterModel("test-api-key", "test-model");
    const variants = await model.generate({
      allowedFacts: { areaM2: 42.6 },
      requiredAngles: ["FACT_FIRST"],
      ownerContext: [{
        artifactId: "artifact-1", sourceId: "research-voronezh", sourceTitle: "Исследование рынка",
        sourceKind: "PROJECT_DOCUMENT", sourceAuthority: "OFFICIAL_PROJECT_DOCUMENT", evidenceClass: "B",
        capturedAt: "2026-12-19T10:00:00.000Z", sha256: "a".repeat(64), text: "Материал о сравнении предложений.", truncated: false,
      }],
    });
    assert.deepEqual(variants[0]?.strategyMap?.buyerHypothesis, {
      statement: "Покупатель может сравнивать несколько квартир перед выбором",
      evidenceReferences: ["research-voronezh", "areaM2"],
      confidence: "LOW",
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.ok(request);
  assert.match(request!.instructions, /separate buyerHypothesis/i);
  assert.match(request!.instructions, /must never appear as a factual public claim/i);
});

test("OpenAI copywriter accepts a contextual Buyer Brief without an explicit buyer need", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response(JSON.stringify({
    output_text: JSON.stringify({
      variants: [{
        angle: "FACT_FIRST",
        title: "Квартира 42 м²",
        description: "Площадь квартиры — 42 м².",
        usedFactKeys: ["areaM2"],
        strategyMap: {
          buyerNeed: null,
          primaryArgument: "Подтверждённая площадь как основа сравнения",
          supportingFactKeys: ["areaM2"],
          objectionAddressed: null,
          narrativeLogic: "Сначала показать точную площадь, затем оставить её для сравнения",
        },
      }],
    }),
  }), { status: 200, headers: { "Content-Type": "application/json" } })) as typeof fetch;
  try {
    const model = new OpenAICopywriterModel("test-api-key", "test-model");
    const variants = await model.generate({
      allowedFacts: { areaM2: 42 },
      requiredAngles: ["FACT_FIRST"],
      buyerBrief: {
        audienceContext: "Покупатель работает из дома",
        situation: "Сравнивает несколько вариантов",
        reportedStatements: ["Важно не переплачивать за лишнюю площадь"],
      },
    });
    assert.equal(variants.length, 1);
    assert.equal(variants[0]?.strategyMap?.buyerNeed, null);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("OpenAI copywriter normalizes buyer-need and concern matching while preserving operator wording", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response(JSON.stringify({
    output_text: JSON.stringify({
      variants: [{
        angle: "FACT_FIRST",
        title: "Квартира 42 м²",
        description: "Площадь квартиры — 42 м².",
        usedFactKeys: ["areaM2"],
        strategyMap: {
          buyerNeed: "найти квартиру с отдельной спальней!!!",
          primaryArgument: "Отдельная спальня отвечает главному запросу",
          supportingFactKeys: ["areaM2"],
          objectionAddressed: "нужно проверить шумоизоляцию?",
          narrativeLogic: "Сначала показать подтверждённый параметр, затем обозначить вопрос для проверки",
        },
      }],
    }),
  }), { status: 200, headers: { "Content-Type": "application/json" } })) as typeof fetch;
  const buyerBrief = {
    primaryGoal: "Найти квартиру с отдельной спальней",
    concerns: ["Нужно проверить шумоизоляцию"],
  };
  try {
    const model = new OpenAICopywriterModel("test-api-key", "test-model");
    const variants = await model.generate({
      allowedFacts: { areaM2: 42 },
      requiredAngles: ["FACT_FIRST"],
      buyerBrief,
    });
    assert.equal(variants[0]?.strategyMap?.buyerNeed, buyerBrief.primaryGoal);
    assert.equal(variants[0]?.strategyMap?.objectionAddressed, buyerBrief.concerns[0]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("OpenAI copywriter rejects incomplete required angle sets", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response(JSON.stringify({
    output_text: JSON.stringify({
      variants: [{
        angle: "FACT_FIRST",
        title: "Квартира 42 м²",
        description: "Площадь квартиры — 42 м².",
        usedFactKeys: ["areaM2"],
        strategyMap: { buyerNeed: null, primaryArgument: "Площадь для прямого сравнения", supportingFactKeys: ["areaM2"], objectionAddressed: null, narrativeLogic: "Сначала представить проверяемый параметр" },
      }],
    }),
  }), { status: 200, headers: { "Content-Type": "application/json" } })) as typeof fetch;
  try {
    const model = new OpenAICopywriterModel("test-api-key", "test-model");
    await assert.rejects(
      model.generate({
        allowedFacts: { areaM2: 42 },
        maxTitleLength: 50,
        requiredAngles: ["FACT_FIRST", "LIFESTYLE", "INVESTMENT"],
      }),
      /Missing required copy angles: LIFESTYLE,INVESTMENT/,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("OpenAI copywriter rejects strategy maps that invent a buyer need", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response(JSON.stringify({
    output_text: JSON.stringify({
      variants: [{
        angle: "FACT_FIRST",
        title: "Квартира 42 м²",
        description: "Площадь квартиры — 42 м².",
        usedFactKeys: ["areaM2"],
        strategyMap: {
          buyerNeed: "Покупателю нужна гарантированная доходность",
          primaryArgument: "Площадь для сравнения",
          supportingFactKeys: ["areaM2"],
          objectionAddressed: null,
          narrativeLogic: "Сначала показать параметр",
        },
      }],
    }),
  }), { status: 200, headers: { "Content-Type": "application/json" } })) as typeof fetch;
  try {
    const model = new OpenAICopywriterModel("test-api-key", "test-model");
    await assert.rejects(
      model.generate({
        allowedFacts: { areaM2: 42 },
        requiredAngles: ["FACT_FIRST"],
        buyerBrief: { primaryGoal: "Найти первую квартиру", hardRequirements: ["Отдельная спальня"] },
      }),
      /No grounded copy variants passed validation/,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("OpenAI copywriter does not treat audience context as a confirmed buyer need", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response(JSON.stringify({
    output_text: JSON.stringify({
      variants: [{
        angle: "FACT_FIRST",
        title: "Квартира 42 м²",
        description: "Площадь квартиры — 42 м².",
        usedFactKeys: ["areaM2"],
        strategyMap: {
          buyerNeed: "Покупатель работает из дома",
          primaryArgument: "Площадь для сравнения",
          supportingFactKeys: ["areaM2"],
          objectionAddressed: null,
          narrativeLogic: "Сначала показать параметр",
        },
      }],
    }),
  }), { status: 200, headers: { "Content-Type": "application/json" } })) as typeof fetch;
  try {
    const model = new OpenAICopywriterModel("test-api-key", "test-model");
    await assert.rejects(
      model.generate({
        allowedFacts: { areaM2: 42 },
        requiredAngles: ["FACT_FIRST"],
        buyerBrief: {
          audienceContext: "Покупатель работает из дома",
          primaryGoal: "Найти квартиру с отдельным рабочим местом",
        },
      }),
      /No grounded copy variants passed validation/,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
test("missing buyer offer does not stop or mark a new-build copy not ready", async () => {
  const originalFetch = globalThis.fetch;
  let request: { instructions: string; input: string } | undefined;
  globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
    request = JSON.parse(String(init?.body)) as { instructions: string; input: string };
    const makeVariant = (
      angle: "FACT_FIRST" | "LIFESTYLE" | "INVESTMENT",
      title: string,
      description: string,
      primaryArgument: string,
      narrativeLogic: string,
    ) => ({
      angle,
      title,
      description,
      usedFactKeys: ["areaM2"],
      strategyMap: {
        buyerNeed: null,
        primaryArgument,
        supportingFactKeys: ["areaM2"],
        objectionAddressed: null,
        narrativeLogic,
      },
    });
    return new Response(JSON.stringify({
      output_text: JSON.stringify({
        variants: [
          makeVariant("FACT_FIRST", "Квартира 56 м²", "Площадь квартиры — 56 м². Этот параметр помогает сопоставить варианты.", "Проверяемая площадь как основа сравнения", "Сначала назвать точную площадь, затем обозначить её роль при сравнении"),
          makeVariant("LIFESTYLE", "Планировка 56 м²", "На площади 56 м² можно оценить, как организовать повседневные зоны.", "Функциональное использование известной площади", "Начать с возможного сценария использования пространства и связать его с площадью"),
          makeVariant("INVESTMENT", "Объект 56 м²", "Площадь 56 м² — один из исходных параметров для финансовой оценки без вывода о доходности.", "Известный параметр для due diligence", "Отделить исходную площадь от неизвестных финансовых показателей"),
        ],
      }),
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
  try {
    const model = new OpenAICopywriterModel("test-api-key", "test-model");
    const variants = await model.generate({
      allowedFacts: { areaM2: 56 },
      requiredAngles: ["FACT_FIRST", "LIFESTYLE", "INVESTMENT"],
    });
    assert.equal(variants.length, 3, "the copywriter must still return a complete draft set without an offer");
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.ok(request);
  const payload = JSON.parse(request!.input) as Record<string, unknown>;
  assert.equal("leadMagnetAssets" in payload, false, "the no-offer case must reach the model without a fabricated asset");
  assert.match(request!.instructions, /mandatory presentation CTA never blocks generation, editing, saving or export/i);
  assert.match(request!.instructions, /Missing presentation file setup never blocks drafting, editing, saving or export/i);
  assert.match(request!.instructions, /exactly one clear, natural, specific CTA/i);
  assert.equal((request!.instructions.match(/CTA POLICY \(Avito-first\)/g) ?? []).length, 1);
  assert.doesNotMatch(request!.instructions, /Do not treat a bare CTA as a lead magnet/i);
  assert.doesNotMatch(request!.instructions, /keep the NEW_BUILD copy NOT_READY/i);
});

test("OpenAI copywriter rejects a null buyer need when Buyer Brief contains explicit priorities", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response(JSON.stringify({
    output_text: JSON.stringify({
      variants: [{
        angle: "FACT_FIRST",
        title: "Квартира 42 м²",
        description: "Площадь квартиры — 42 м².",
        usedFactKeys: ["areaM2"],
        strategyMap: {
          buyerNeed: null,
          primaryArgument: "Подтверждённая площадь для сравнения",
          supportingFactKeys: ["areaM2"],
          objectionAddressed: null,
          narrativeLogic: "Сначала показать измеримый параметр",
        },
      }],
    }),
  }), { status: 200, headers: { "Content-Type": "application/json" } })) as typeof fetch;
  try {
    const model = new OpenAICopywriterModel("test-api-key", "test-model");
    await assert.rejects(
      model.generate({
        allowedFacts: { areaM2: 42 },
        requiredAngles: ["FACT_FIRST"],
        buyerBrief: { primaryGoal: "Найти квартиру с отдельной спальней" },
      }),
      /No grounded copy variants passed validation/,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});



test("evidence-linked buyer insights and marketing hooks reach the copywriter as hypotheses, not facts", async () => {
  const originalFetch = globalThis.fetch;
  let request: { instructions: string; input: string } | undefined;
  globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
    request = JSON.parse(String(init?.body)) as { instructions: string; input: string };
    return new Response(JSON.stringify({
      output_text: JSON.stringify({
        variants: [{
          angle: "FACT_FIRST",
          title: "Квартира 42 м²",
          description: "Квартира площадью 42 м². Напишите в чат, чтобы получить подробности.",
          usedFactKeys: ["areaM2"],
          strategyMap: {
            buyerNeed: null,
            primaryArgument: "Подтверждённая площадь как параметр сравнения",
            supportingFactKeys: ["areaM2"],
            objectionAddressed: null,
            narrativeLogic: "Сначала показать точный параметр, затем оставить его для сравнения",
          },
        }],
      }),
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
  const marketingProfile = {
    passportId: "passport-1",
    passportVersion: 3,
    complexId: "complex-1",
    complexName: "ЖК Пример",
    city: "Воронеж",
    productSummary: "ЖК Пример",
    characteristics: [],
    advantages: [{
      id: "advantage-courtyard",
      title: "Двор без машин",
      explanation: "В характеристиках проекта указан двор без машин.",
      buyerRelevance: "Может быть важно тем, кто гуляет во дворе.",
      useCases: ["FAMILY_WITH_CHILDREN"],
      supportingCharacteristicIds: ["characteristic-courtyard"],
      supportingFactIds: ["fact-courtyard"],
      strength: "DIRECT",
    }],
    nearbyDestinations: [],
    positioning: [],
    buyerInsights: [{
      id: "buyer-insight-family",
      audience: "FAMILY_WITH_CHILDREN",
      icpHypothesis: "Гипотеза ICP: покупатель выбирает жильё для семейной жизни.",
      jtbdHypothesis: "Когда выбираю жильё для семьи, хочу оценить повседневные сценарии.",
      painHypotheses: ["Сложно оценить семейный быт по площади."],
      objectionHypotheses: ["Подходит ли двор для прогулок?"],
      marketingHooks: ["Двор без машин как возможный аргумент."],
      supportingAdvantageIds: ["advantage-courtyard"],
      supportingFactIds: ["fact-courtyard"],
      qualification: "Гипотеза, не результат интервью.",
    }],
    marketingHooks: [{
      id: "hook-family-courtyard",
      audience: "FAMILY_WITH_CHILDREN",
      statement: "Двор без машин: возможный сценарий прогулок.",
      supportingAdvantageIds: ["advantage-courtyard"],
      supportingFactIds: ["fact-courtyard"],
      qualification: "Редакционный угол на основе паспорта.",
    }],
    uspHypotheses: [],
    diagnostics: [],
  } as const;
  try {
    const model = new OpenAICopywriterModel("test-api-key", "test-model");
    await model.generate({
      allowedFacts: { areaM2: 42, courtyard: "Двор без машин" },
      requiredAngles: ["FACT_FIRST"],
      marketingProfile,
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.ok(request);
  const payload = JSON.parse(request!.input) as { marketingProfile: typeof marketingProfile };
  assert.deepEqual(payload.marketingProfile, marketingProfile);
  assert.match(request!.instructions, /buyerInsights and marketingHooks/i);
  assert.match(request!.instructions, /Use buyerInsights as provisional reasoning cues only/i);
  assert.match(request!.instructions, /never describe their generic pain or objection templates as something real buyers said/i);
  assert.match(request!.instructions, /supportingFactIds and supportingAdvantageIds are provenance references, not substitutes for allowedFacts keys/i);
  assert.match(request!.instructions, /Use marketingHooks to prioritize possible copy angles only when the corresponding claim is independently present in allowedFacts/i);
});


test("fictional broker persona reaches the actual OpenAI request with anti-fabrication boundaries", async () => {
  const originalFetch = globalThis.fetch;
  let request: { instructions: string; input: string } | undefined;
  globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
    request = JSON.parse(String(init?.body)) as { instructions: string; input: string };
    return new Response(JSON.stringify({
      output_text: JSON.stringify({
        variants: [{
          angle: "FACT_FIRST",
          title: "Две отдельные спальни в ЖК Пример",
          description: "Планировка разделяет общую зону и спальни. За разбор планировок и сопоставление требований семьи с характеристиками квартиры отвечает Анна Соколова, брокер по новостройкам. Запросите подробную презентацию ЖК в чате Авито.",
          usedFactKeys: ["layout"],
          strategyMap: {
            buyerNeed: "Разделить общую зону и личные комнаты",
            referencePattern: "CONCISE_FACTUAL",
            trustPattern: "CIAN_EXPERT",
            primaryArgument: "Две отдельные спальни отделены от общей зоны",
            supportingFactKeys: ["layout"],
            objectionAddressed: null,
            narrativeLogic: "Сначала показать разделение пространства, затем обозначить персональное сопровождение и предложить презентацию",
          },
        }],
      }),
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
  const brokerPersona = {
    fullName: "Анна Соколова",
    role: "брокер по новостройкам",
    responsibility: "разбор планировок и сопоставление требований семьи с характеристиками квартиры",
  };
  try {
    const model = new OpenAICopywriterModel("test-api-key", "test-model");
    const variants = await model.generate({
      allowedFacts: { layout: "кухня-гостиная и две отдельные спальни" },
      requiredAngles: ["FACT_FIRST"],
      newBuild: true,
      buyerBrief: { primaryGoal: "Разделить общую зону и личные комнаты" },
      brokerPersona,
    });
    assert.equal(variants.length, 1);
    assert.equal(variants[0]?.strategyMap?.referencePattern, "CONCISE_FACTUAL");
    assert.equal(variants[0]?.strategyMap?.trustPattern, "CIAN_EXPERT");
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.ok(request);
  const payload = JSON.parse(request!.input) as { brokerPersona: typeof brokerPersona };
  assert.deepEqual(payload.brokerPersona, brokerPersona);
  assert.match(request!.instructions, /when brokerPersona is supplied, use that exact fictional or owner-supplied identity naturally/i);
  assert.match(request!.instructions, /without gendered pronouns or guessed grammatical gender/i);
  assert.match(request!.instructions, /Do not invent biography, years of experience, credentials, awards/i);
  assert.match(request!.instructions, /If brokerPersona is absent, do not invent a name/i);
  assert.match(request!.instructions, /mandatory detailed ЖК presentation CTA remains the single final action/i);
  assert.match(request!.instructions, /trustPattern \(CIAN_EXPERT only when a supplied brokerPersona is naturally integrated/i);
  assert.match(request!.instructions, /referencePattern \(one property narrative mechanism selected from SADOVYE_KVARTALY, SHAGAL, PRIME_PARK, CONCISE_FACTUAL/i);
});


test("three mocked synthetic listing scenarios preserve distinct property references and the separate CIAN adviser trust layer", async () => {
  const originalFetch = globalThis.fetch;
  const requests: Array<{ instructions: string; input: string }> = [];
  const scenarios = [
    {
      name: "finished interior and material proof",
      pattern: "SADOVYE_KVARTALY",
      facts: {
        complex: "ЖК «Лесная резиденция»",
        lotFormat: "трёхкомнатная квартира",
        areaM2: 112,
        finishMaterials: "инженерная доска и натуральный камень",
        furnishing: "встроенная мебель",
        layout: "кухня-гостиная, мастер-спальня и отдельная детская",
      },
      supportingKeys: ["complex", "finishMaterials", "furnishing"],
      buyerProof: "не хотите собирать интерьер с нуля",
      buyerBrief: {
        audienceContext: "Пара, которая выбирает готовую квартиру и не хочет самостоятельно комплектовать интерьер",
        primaryGoal: "Оценить состав готовой отделки и комплектации до просмотра",
        hardRequirements: ["Подтверждённые материалы отделки"],
        preferences: ["Встроенная мебель"],
        concerns: ["Что именно входит в комплектацию?"],
      },
      persona: { fullName: "Анна Соколова", role: "брокер по новостройкам", responsibility: "сверку состава отделки и комплектации с требованиями покупателя" },
      title: "Отделка: инженерная доска и натуральный камень",
      description: "В ЖК «Лесная резиденция» в отделке заявлены инженерная доска и натуральный камень, а в комплектацию включена встроенная мебель. Если вы не хотите собирать интерьер с нуля, важно заранее отделить уже предусмотренные материалы и мебель от того, что останется докупить. За сверку состава отделки и комплектации с требованиями покупателя отвечает Анна Соколова, брокер по новостройкам. Запросите подробную презентацию ЖК в чате Авито.",
      argument: "Подтверждённые материалы и комплектация позволяют оценить объём уже выполненных работ",
      narrative: "Сначала назвать конкретные материалы, затем раскрыть состав комплектации и предложить проверку по презентации",
    },
    {
      name: "white-box multi-level home with outdoor space",
      pattern: "SHAGAL",
      facts: {
        complex: "ЖК «Речной берег»",
        lotFormat: "двухуровневый таунхаус",
        areaM2: 168,
        finishStatus: "white-box",
        levels: 2,
        terrace: "частная терраса 18 м²",
        layout: "общая зона на первом уровне, спальни на втором",
      },
      supportingKeys: ["complex", "levels", "layout", "terrace", "finishStatus"],
      buyerProof: "разделяет общие и приватные помещения",
      buyerBrief: {
        audienceContext: "Семья, которой важно разделить общую и приватную части дома",
        primaryGoal: "Сопоставить вертикальное зонирование и частное открытое пространство с планом жизни семьи",
        hardRequirements: ["Два функционально разделённых уровня"],
        preferences: ["Частная терраса"],
        concerns: ["В каком состоянии объект передаётся?"],
      },
      persona: { fullName: "Илья Воронов", role: "брокер по новостройкам", responsibility: "разбор связи уровней и границ текущей отделки по плану объекта" },
      title: "Общая зона внизу, спальни — на втором уровне",
      description: "В таунхаусе ЖК «Речной берег» первый уровень отведён общей зоне, спальни расположены на втором. Так планировка разделяет общие и приватные помещения; частная терраса добавляет отдельное открытое пространство. В описании указано white-box — перед выбором стоит сверить, какие именно работы входят в эту комплектацию. За разбор связи уровней и границ текущей отделки по плану объекта отвечает Илья Воронов, брокер по новостройкам. Запросите подробную презентацию ЖК в чате Авито.",
      argument: "Вертикальное зонирование отделяет общую часть дома от приватных комнат",
      narrative: "Провести покупателя от первого уровня ко второму, затем обозначить террасу и честную границу готовности",
    },
    {
      name: "premium engineering and installed equipment",
      pattern: "PRIME_PARK",
      facts: {
        complex: "ЖК «Городской квартал»",
        lotFormat: "четырёхкомнатная квартира",
        areaM2: 128,
        ventilation: "приточно-вытяжная вентиляция",
        climate: "мультизональная система климат-контроля",
        equipment: "встроенная техника перечислена в спецификации",
      },
      supportingKeys: ["complex", "ventilation", "climate", "equipment"],
      buyerProof: "сравнивает инженерное оснащение",
      buyerBrief: {
        audienceContext: "Покупатель сравнивает квартиры по инженерному оснащению и составу установленного оборудования",
        primaryGoal: "Сравнить инженерные системы и установленное оборудование до выбора квартиры",
        hardRequirements: ["Подтверждённый перечень инженерных систем"],
        preferences: ["Встроенная техника"],
        concerns: ["Какие системы и приборы входят в состав объекта?"],
      },
      persona: { fullName: "Мария Белова", role: "брокер по новостройкам", responsibility: "сверку инженерных систем и состава оборудования со спецификацией квартиры" },
      title: "Приточно-вытяжная вентиляция и климат-контроль",
      description: "В ЖК «Городской квартал» спецификация квартиры включает приточно-вытяжную вентиляцию и мультизональную систему климат-контроля. Встроенная техника вынесена в отдельный перечень: можно сверить не только наличие систем, но и точный состав оборудования. Для покупателя, который сравнивает инженерное оснащение, это предметная основа вместо общих заявлений об уровне проекта. За сверку инженерных систем и состава оборудования со спецификацией квартиры отвечает Мария Белова, брокер по новостройкам. Запросите подробную презентацию ЖК в чате Авито.",
      argument: "Инженерные системы и перечень оборудования дают предметную основу для сравнения",
      narrative: "Сначала раскрыть инженерные системы, затем уточнить состав оборудования и предложить сверку спецификации",
    },
  ] as const;
  globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as { instructions: string; input: string };
    requests.push(body);
    const scenario = scenarios[requests.length - 1]!;
    return new Response(JSON.stringify({
      output_text: JSON.stringify({
        variants: [{
          angle: "FACT_FIRST",
          title: scenario.title,
          description: scenario.description,
          usedFactKeys: [...scenario.supportingKeys],
          strategyMap: {
            buyerNeed: scenario.buyerBrief.primaryGoal,
            primaryArgument: scenario.argument,
            supportingFactKeys: [...scenario.supportingKeys],
            objectionAddressed: null,
            narrativeLogic: scenario.narrative,
            referencePattern: scenario.pattern,
            trustPattern: "CIAN_EXPERT",
          },
        }],
      }),
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
  try {
    const model = new OpenAICopywriterModel("test-api-key", "test-model");
    for (const scenario of scenarios) {
      const variants = await model.generate({
        allowedFacts: scenario.facts,
        buyerBrief: scenario.buyerBrief,
        requiredAngles: ["FACT_FIRST"],
        newBuild: true,
        brokerPersona: scenario.persona,
      });
      assert.equal(variants.length, 1, scenario.name);
      assert.equal(variants[0]?.strategyMap?.referencePattern, scenario.pattern, scenario.name);
      assert.equal(variants[0]?.strategyMap?.trustPattern, "CIAN_EXPERT", scenario.name);
      assert.equal(variants[0]?.strategyMap?.buyerNeed, scenario.buyerBrief.primaryGoal, scenario.name);
      assert.deepEqual(variants[0]?.usedFactKeys, scenario.supportingKeys, scenario.name);
      assert.deepEqual(variants[0]?.strategyMap?.supportingFactKeys, scenario.supportingKeys, scenario.name);
      assert.ok(variants[0]?.description.endsWith("Запросите подробную презентацию ЖК в чате Авито."), scenario.name);
      assert.ok(variants[0]?.description.includes(scenario.persona.fullName), scenario.name);
      assert.ok(variants[0]?.description.includes(scenario.buyerProof), scenario.name + ": buyer-specific proof missing");
      assert.doesNotMatch(variants[0]!.title + variants[0]!.description, /комфортная жизнь|идеальное место|уникальное предложение|всё для жизни/iu, scenario.name + ": generic baseline language leaked into target copy");
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(requests.length, 3);
  const inputs = requests.map((request) => JSON.parse(request.input) as { allowedFacts: Record<string, string | number>; buyerBrief: { primaryGoal: string }; brokerPersona: { fullName: string } });
  assert.deepEqual(inputs.map((input) => input.allowedFacts), scenarios.map((scenario) => scenario.facts));
  assert.deepEqual(inputs.map((input) => input.buyerBrief.primaryGoal), scenarios.map((scenario) => scenario.buyerBrief.primaryGoal));
  assert.deepEqual(inputs.map((input) => input.brokerPersona.fullName), scenarios.map((scenario) => scenario.persona.fullName));
  for (const request of requests) {
    assert.match(request.instructions, /finished interior with confirmed material\/equipment facts: use Sadovye Kvartaly and Prime Park methods/i);
    assert.match(request.instructions, /unfinished or white-box with multi-level \/ outdoor-space facts: use Shagal method/i);
    assert.match(request.instructions, /named accountable adviser and a concrete buyer-facing responsibility: use the CIAN Expert trust pattern only for the adviser\/next-step layer/i);
    assert.match(request.instructions, /referencePattern \(one property narrative mechanism selected from SADOVYE_KVARTALY, SHAGAL, PRIME_PARK, CONCISE_FACTUAL/i);
    assert.match(request.instructions, /trustPattern \(CIAN_EXPERT only when a supplied brokerPersona is naturally integrated/i);
  }
});
