import assert from "node:assert/strict";
import test from "node:test";
import { OpenAICopywriterModel } from "../src/integrations/openai/openai-copywriter-model.js";
import type { ComplexMarketingProfile } from "../src/application/property/build-complex-marketing-profile.js";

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
    newBuild: true,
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
    assert.match(request.instructions, /COPYWRITING ORCHESTRATOR — MASTER SPEC 1\.0/i);
    assert.match(request.instructions, /FACT GOVERNANCE:/i);
    assert.match(request.instructions, /REFERENCE CRAFT:/i);
    assert.match(request.instructions, /Prime Park-specific editorial structure/i);
    assert.match(request.instructions, /Do not target a fixed reduction, sentence length or word count/i);
    assert.match(request.instructions, /preserve every distinct buyer-relevant layer and material fact/i);
    assert.match(request.instructions, /never compress the apartment, building\/complex and location argument into fragments/i);
    assert.doesNotMatch(request.instructions, /Aim for roughly 15 words per sentence/i);
    assert.match(request.instructions, /building\/complex environment; wider location/i);
    assert.match(request.instructions, /named responsible broker and personal next step/i);
    assert.doesNotMatch(request.instructions, /REFERENCE: SADOVYE_KVARTALY — FINISHED PREMIUM APARTMENT/i);

    assert.match(request.instructions, /BUYER \/ JTBD:/i);
    assert.match(request.instructions, /EDITORIAL FINISH:/i);
    assert.doesNotMatch(request.instructions, /COPYWRITER ORCHESTRATION — ONE EDITORIAL SYSTEM/i);

    assert.match(request.input, /JSON/i);
    assert.match(request.instructions, /reported statements and observed actions more weight than unsupported inference or segment hypotheses/i);
    assert.match(request.instructions, /same real buyer context but explore materially different evidence-backed ways/i);
    assert.match(request.instructions, /Do not copy sensitive or unnecessary personal details into public copy/i);
    assert.match(request.instructions, /inferences explicitly as manager interpretations and hypotheses explicitly unverified/i);
    assert.match(request.instructions, /hardRequirements are non-negotiable/i);
    assert.match(request.instructions, /do not imply it is resolved and do not invent a feature/i);
    assert.match(request.instructions, /REFERENCE-DRIVEN EDITORIAL LOGIC/i);
    assert.match(request.instructions, /ACTIVE CONTENT STUDIO MVP PRECEDENCE/i);
    assert.match(request.instructions, /acceptance reports and completeness checks are editorial diagnostics, not generation permissions/i);
    assert.match(request.instructions, /They do not prevent draft creation, saving, editing or individual manual export/i);
    assert.match(request.instructions, /they do not determine whether the batch worker records a lot as GENERATED or BLOCKED/i);
    assert.doesNotMatch(request.instructions, /batch orchestrator marks a lot BLOCKED unless every returned variant is READY/i);
    assert.match(request.instructions, /no owner-selected deliverable is attached to this copy run/i);
    assert.match(request.instructions, /CTA POLICY — NEW_BUILD: no owner-selected deliverable is attached/i);
    assert.equal((request.instructions.match(/CTA POLICY/g) ?? []).length, 1);
    assert.equal((request.instructions.match(/FIELD SEPARATION:/g) ?? []).length, 1);
    assert.equal((request.instructions.match(/Never repeat the listing price in the description/g) ?? []).length, 1);
    assert.doesNotMatch(request.instructions, /MANDATORY FOR EVERY SELLING LISTING/i);
    assert.doesNotMatch(request.instructions, /Do not treat a bare CTA as a lead magnet/i);
    assert.doesNotMatch(request.instructions, /apply them together with the existing property-evidence, new-build, premium-reference, compliance and editorial gates/i);

    assert.match(request.instructions, /EDITORIAL REFERENCE LIBRARY — COMPILED FROM OWNER-SUPPLIED SOURCE EXAMPLES/i);
    assert.match(request.instructions, /PRIME_PARK — LAYERED FINISHED PREMIUM APARTMENT/i);
    assert.match(request.instructions, /Sadovye Kvartaly is the unfinished-apartment reference/i);
    assert.match(request.instructions, /SADOVYE_KVARTALY — UNFINISHED APARTMENT WITH FAMILY PARKING/i);
    assert.match(request.instructions, /SHAGAL — MULTI-LEVEL TOWNHOUSE WITH PRIVATE OUTDOOR SPACE/i);
    assert.match(request.instructions, /PRIME_PARK — FINISHED PREMIUM APARTMENT WITH ENGINEERING AND EQUIPMENT/i);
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
    assert.match(request.instructions, /only when a real configured agent profile for this listing is supplied/i);
    assert.match(request.instructions, /Keep the broker paragraph subordinate to the property argument and place it before the single final CTA/i);
    assert.match(request.instructions, /no owner-selected deliverable is attached to this copy run/i);
    assert.match(request.instructions, /draft the property copy without a fabricated offer/i);
    assert.match(request.instructions, /When input.newBuild is false, do not apply new-build-only CTA rules/i);
    assert.match(request.instructions, /single final CTA/i);
    assert.match(request.instructions, /Then move through distinct layers: apartment and its room-use logic; building\/complex environment; wider location/i);
    assert.match(request.instructions, /ANGLE STRATEGY/i);
    assert.match(request.instructions, /must differ in the buyer argument and information order/i);
    assert.match(request.instructions, /different opening argument/i);
    assert.match(request.instructions, /FIELD SEPARATION/i);
    assert.match(request.instructions, /Never repeat the listing price in the description/i);
    assert.match(request.instructions, /Never repeat the exact complex name in the description/i);
    assert.match(request.instructions, /do not restate them unless interpreting a fact adds a genuinely new practical explanation/i);
    assert.match(request.instructions, /Buyer Brief outranks the requested creative angle/i);
    assert.match(request.instructions, /must not turn the offer into an investment thesis/i);
    assert.match(request.instructions, /Do not replace the required lead-magnet CTA with a generic chat invitation/i);
    assert.match(request.instructions, /first description sentence must add a distinct supported reason/i);
    assert.match(request.instructions, /first visible sentence answer one buyer question: what is the strongest verified reason to consider this particular lot/i);
    assert.doesNotMatch(request.instructions, /first 200 characters answer one buyer question/i);
    assert.match(request.instructions, /Do not force all available parameters into the opening/i);
    assert.match(request.instructions, /lead with one concrete differentiator that supports the supplied Buyer Brief/i);
    assert.doesNotMatch(request.instructions, /include at least two available core unit parameters/i);
    assert.match(request.instructions, /otherwise lead with the strongest distinctive practical feature in allowedFacts/i);
    assert.doesNotMatch(request.instructions, /the first 200 characters do the first-screen work together/i);
    assert.match(request.instructions, /title must state one such buyer-relevant differentiator using its exact supplied fact\/value; the value may be numeric or qualitative/i);
    assert.match(request.instructions, /Prefer a second buyer-relevant supporting fact in the opening when available/i);
    assert.match(request.instructions, /not a rhetorical question/i);
    assert.match(request.instructions, /not permission to repeat every structured characteristic/i);
  }
});


test("ready lead-magnet asset reaches the actual OpenAI request and prompt rules", async () => {
  const originalFetch = globalThis.fetch;
  let request: { instructions: string; input: string } | undefined;
  const asset = {
    kind: "VIDEO" as const,
    title: "Видеообзор корпуса",
    ready: true,
    approved: true,
    deliverable: true,
    deliverySla: "в течение 10 минут",
    deliverableSummary: "видеообзор входной группы и корпуса",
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
  const payload = JSON.parse(request!.input) as { leadMagnetAssets: typeof asset[]; newBuild: boolean; displayedCharacteristics: string[]; buyerBrief?: unknown };
  assert.deepEqual(payload.leadMagnetAssets, [asset]);
  assert.equal(payload.newBuild, true);
  assert.equal("buyerBrief" in payload, false, "the no-brief first-screen rule must not invent or require buyer priorities");
  assert.match(request!.instructions, /otherwise lead with the strongest distinctive practical feature in allowedFacts/i);
  assert.deepEqual(payload.displayedCharacteristics, ["56 м²", "5 этаж"]);
  assert.match(request!.instructions, /owner-selected primary lead magnet/i);
  assert.match(request!.instructions, /Use only the supplied title and buyer-value summary/i);
  assert.match(request!.instructions, /CTA POLICY/i);
  assert.match(request!.instructions, /owner-selected lead magnet/i);
  assert.match(request!.instructions, /do not replace it with a presentation or another asset/i);
  assert.match(request!.instructions, /invent contents/i);
  assert.doesNotMatch(request!.instructions, /keep the NEW_BUILD copy NOT_READY/i);
  assert.match(request!.instructions, /owner-selected primary lead magnet is/i);
  assert.match(request!.instructions, /Видеообзор корпуса/i);
  assert.match(request!.instructions, /видеообзор входной группы и корпуса/i);
  assert.doesNotMatch(request!.instructions, /the detailed presentation of the advertised ЖК is the mandatory primary lead magnet/i);
  assert.match(request!.instructions, /never promise bank approval/i);
  assert.match(request!.instructions, /built-in Avito chat/i);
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
      newBuild: true,
    });
    assert.equal(variants.length, 3, "the copywriter must still return a complete draft set without an offer");
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.ok(request);
  const payload = JSON.parse(request!.input) as Record<string, unknown>;
  assert.equal("leadMagnetAssets" in payload, false, "the no-offer case must reach the model without a fabricated asset");
  assert.match(request!.instructions, /no owner-selected deliverable is attached to this copy run/i);
  assert.match(request!.instructions, /do not invent or default to a ЖК presentation/i);
  assert.match(request!.instructions, /do not invent or default to a ЖК presentation/i);
  assert.equal((request!.instructions.match(/CTA POLICY/g) ?? []).length, 1);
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

test("configured broker persona reaches the OpenAI request and forbids invented credentials", async () => {
  const originalFetch = globalThis.fetch;
  let request: { instructions: string; input: string } | undefined;
  const persona = {
    fullName: "Никита Иванов",
    role: "брокер по новостройкам",
    companyName: "Агентство недвижимости",
    responsibility: "сопровождение покупки квартиры",
  };
  globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
    request = JSON.parse(String(init?.body)) as { instructions: string; input: string };
    return new Response(JSON.stringify({
      output_text: JSON.stringify({
        variants: [{
          angle: "FACT_FIRST",
          title: "Квартира 42 м² с отдельной спальней",
          description: "Площадь квартиры — 42 м². За сопровождение покупки квартиры отвечает Никита Иванов, брокер по новостройкам. Запросите подробную презентацию ЖК в чате Авито.",
          usedFactKeys: ["areaM2"],
          strategyMap: {
            buyerNeed: null,
            primaryArgument: "Персональный контакт по покупке",
            supportingFactKeys: ["areaM2"],
            objectionAddressed: null,
            narrativeLogic: "Сначала назвать подтверждённую площадь, затем ответственного специалиста и презентацию",
          },
        }],
      }),
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
  try {
    const model = new OpenAICopywriterModel("test-api-key", "test-model");
    const variants = await model.generate({
      allowedFacts: { areaM2: 42 },
      requiredAngles: ["FACT_FIRST"],
      newBuild: true,
      brokerPersona: persona,
    });
    assert.equal(variants.length, 1);
    assert.ok(variants[0]!.description.includes(persona.fullName));
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.ok(request);
  const payload = JSON.parse(request!.input) as { brokerPersona: typeof persona };
  assert.deepEqual(payload.brokerPersona, persona);
  assert.match(request!.instructions, /BROKER PERSONIFICATION: when brokerPersona is supplied/i);
  assert.match(request!.instructions, /Do not invent biography, experience, credentials, awards/i);
  assert.match(request!.instructions, /If brokerPersona is absent, do not invent a name/i);
});


test("named nearby destinations in the passport marketing profile reach the actual copywriter request", async () => {
  const originalFetch = globalThis.fetch;
  let request: { instructions: string; input: string } | undefined;
  const marketingProfile: ComplexMarketingProfile = {
    passportId: "passport-nearby",
    passportVersion: 4,
    complexId: "complex-1",
    complexName: "ЖК Пример",
    city: "Воронеж",
    productSummary: "ЖК Пример · Воронеж",
    characteristics: [{
      id: "characteristic-park",
      factKey: "complex.park",
      value: "Парк Победы — 8 минут пешком",
      category: "GREEN_SPACE",
      scope: "COMPLEX",
      subjectId: "complex-1",
      sourceFactId: "fact-park",
      sourceId: "source-owner",
      evidenceId: "evidence-park",
      sourceTitle: "Материалы владельца",
    }],
    advantages: [{
      id: "destination-passport-destination-fact-park",
      title: "Парк Победы — примерно 8 мин пешком",
      explanation: "Парк Победы: примерно 8 мин пешком от проекта.",
      buyerRelevance: "Конкретная точка для прогулок вне территории ЖК.",
      useCases: ["ACTIVE_LIFESTYLE"],
      supportingCharacteristicIds: [],
      supportingFactIds: ["fact-park"],
      strength: "DIRECT",
    }],
    nearbyDestinations: [{
      id: "passport-destination-fact-park",
      name: "Парк Победы",
      category: "PARK",
      walkingMinutes: 8,
      routeBasis: "OWNER_SUPPLIED",
      sourceFactIds: ["fact-park"],
    }],
    positioning: [],
    uspHypotheses: [],
    diagnostics: [],
  };
  globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
    request = JSON.parse(String(init?.body)) as { instructions: string; input: string };
    return new Response(JSON.stringify({
      output_text: JSON.stringify({
        variants: [{
          angle: "FACT_FIRST",
          title: "Парк Победы — 8 минут пешком",
          description: "Парк Победы находится в 8 минутах пешком от ЖК.",
          usedFactKeys: ["complex.park"],
          strategyMap: {
            buyerNeed: null,
            primaryArgument: "Рядом есть конкретная точка для прогулок",
            supportingFactKeys: ["complex.park"],
            objectionAddressed: null,
            narrativeLogic: "Сначала показать конкретное место, затем объяснить его сценарий использования",
          },
        }],
      }),
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;

  try {
    const model = new OpenAICopywriterModel("test-api-key", "test-model");
    await model.generate({
      allowedFacts: { "complex.park": "Парк Победы — 8 минут пешком" },
      requiredAngles: ["FACT_FIRST"],
      newBuild: true,
      marketingProfile,
    });
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.ok(request);
  const payload = JSON.parse(request!.input) as { marketingProfile: typeof marketingProfile };
  assert.deepEqual(payload.marketingProfile, marketingProfile);
  assert.match(request!.instructions, /PROJECT MARKETING PROFILE — DERIVED EDITORIAL CONTEXT/i);
});
