import assert from "node:assert/strict";
import test from "node:test";
import { OpenAICopywriterModel } from "../src/integrations/openai/openai-copywriter-model.js";

test("passport Buyer Brief reaches the actual OpenAI request as distinct operator priorities", async () => {
  const originalFetch = globalThis.fetch;
  const requests: Array<{ instructions: string; input: string }> = [];

  globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as { instructions: string; input: string };
    requests.push(body);
    return new Response(JSON.stringify({
      output_text: JSON.stringify({
        variants: [{
          angle: "FACT_FIRST",
          title: "Квартира 42,6 м²",
          description: "Площадь квартиры — 42,6 м².",
          usedFactKeys: ["areaM2"],
        }],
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
  };
  const secondBrief = {
    audienceContext: "Семья с ребёнком",
    primaryGoal: "Подобрать квартиру для жизни семьи",
    hardRequirements: ["Нужны две изолированные комнаты"],
    preferences: ["Важна близость школы"],
    concerns: ["Беспокоит срок сдачи дома"],
  };

  try {
    const model = new OpenAICopywriterModel("test-api-key", "test-model");
    await model.generate({ ...common, buyerBrief: firstBrief });
    await model.generate({ ...common, buyerBrief: secondBrief });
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
    assert.match(request.instructions, /hardRequirements are non-negotiable/i);
    assert.match(request.instructions, /do not imply it is resolved and do not invent a feature/i);
  }
});
