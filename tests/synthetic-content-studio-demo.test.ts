import assert from "node:assert/strict";
import test from "node:test";
import { reviewSyntheticContentStudioEdit, runSyntheticContentStudioDemo } from "../src/application/content/synthetic-content-studio-demo.js";

test("Content Studio synthetic demo runs three buyer scenarios through the existing reviewed pipeline", async () => {
  const result = await runSyntheticContentStudioDemo();

  assert.equal(result.model, "deterministic-synthetic-demo");
  assert.equal(result.saved, false);
  assert.equal(result.published, false);
  assert.equal(result.scenarios.length, 3);
  assert.deepEqual(result.scenarios.map((scenario) => scenario.id), [
    "first-home", "family", "investor-incomplete",
  ]);

  const totalVariants = result.scenarios.flatMap((scenario) => scenario.variants);
  assert.equal(totalVariants.length, 6);
  for (const scenario of result.scenarios) {
    assert.match(scenario.fixture.label, /СИНТЕТИЧЕСКИЕ ДАННЫЕ/);
    assert.ok(scenario.fixture.buyerBrief.primaryGoal.length > 20);
    assert.equal(scenario.fixture.leadMagnet.readiness, "OWNER_MANAGED_PRESENTATION_CTA_ONLY");
    assert.equal(scenario.fixture.leadMagnet.title, "Подробная презентация ЖК");
    assert.deepEqual(Object.keys(scenario.fixture.leadMagnet).sort(), ["readiness", "title"]);
    const firstReply = scenario.fixture.firstReply;
    assert.equal(firstReply.readiness, "SYNTHETIC_REPLY_ONLY");
    assert.equal(firstReply.deliveredBeforeQualification, true);
    assert.equal(firstReply.deliverable.status, "SIMULATED_IN_CHAT");
    assert.ok(firstReply.message.includes(firstReply.deliverable.title));
    assert.ok(firstReply.qualificationQuestionAfterDelivery.endsWith("?"));
    assert.doesNotMatch(firstReply.message, /телефон|WhatsApp|Telegram/i);
    const expectedAngles = scenario.id === "investor-incomplete"
      ? ["FACT_FIRST", "INVESTMENT"]
      : ["FACT_FIRST", "LIFESTYLE"];
    assert.deepEqual(scenario.variants.map((variant) => variant.angle), expectedAngles);
    assert.equal(scenario.withheldAngles.length, 1);
    assert.equal(scenario.withheldAngles[0]?.angle, scenario.id === "investor-incomplete" ? "LIFESTYLE" : "INVESTMENT");
    assert.ok(scenario.withheldAngles[0]?.reason.length > 30);
    const titleProofPatterns: Record<string, RegExp> = {
      "first-home": /10,4 м²|16,8 м²/u,
      "family": /14,2 м²|11,8 м²|19,6 м²/u,
      "investor-incomplete": /900 м/u,
    };
    const firstScreenPatterns: Record<string, { complex: RegExp; coreOne: RegExp; coreTwo: RegExp; buyerProof: RegExp }> = {
      "first-home": { complex: /ЖК «Северный парк»/u, coreOne: /1-комнатная/u, coreTwo: /2 этаже/u, buyerProof: /спальн[а-яё]* 10,4 м²/u },
      "family": { complex: /ЖК «Речной квартал»/u, coreOne: /2-комнатная/u, coreTwo: /5 этаже/u, buyerProof: /двумя отдельными спальнями|14,2 м²|11,8 м²|19,6 м²/u },
      "investor-incomplete": { complex: /ЖК «Маяк»/u, coreOne: /студия/u, coreTwo: /14 этаже/u, buyerProof: /900 м/u },
    };
    assert.ok(
      scenario.variants.every((variant) => titleProofPatterns[scenario.id]!.test(variant.title)),
      scenario.id + ": every angle must carry a numeric, buyer-relevant differentiator in its headline",
    );
    for (const variant of scenario.variants) {
      assert.ok(variant.strategyMap);
      assert.equal(variant.strategyMap.buyerNeed, scenario.fixture.buyerBrief.primaryGoal);
      const displayedArea = String(scenario.fixture.property.areaM2).replace(".", ",") + " м²";
      assert.ok(!variant.description.includes(displayedArea), "description must add value instead of repeating structured total area");
      const firstScreen = variant.description.slice(0, 200);
      const screen = firstScreenPatterns[scenario.id]!;
      assert.match(firstScreen, screen.complex, scenario.id + ": first screen must identify the exact ЖК");
      assert.match(firstScreen, screen.coreOne, scenario.id + ": first screen must identify the apartment format");
      assert.match(firstScreen, screen.coreTwo, scenario.id + ": first screen must include a second core parameter");
      assert.match(firstScreen, screen.buyerProof, scenario.id + ": first screen must connect the buyer task to a verified differentiator");
      assert.ok(variant.strategyMap!.primaryArgument.length > 20);
      assert.ok(variant.strategyMap!.narrativeLogic.length > 20);
      const usedFactKeys = variant.usedFacts.map((fact) => fact.claim.split("=")[0]);
      assert.ok(variant.strategyMap.supportingFactKeys.length > 0);
      assert.ok(variant.strategyMap.supportingFactKeys.every((key) => usedFactKeys.includes(key)));
      if (variant.angle !== "FACT_FIRST" || scenario.id !== "first-home") {
        assert.equal(variant.strategyMap.objectionAddressed, null, "do not mark a Buyer Brief concern as addressed by default");
      }
      assert.ok(variant.usedFacts.length > 0);
      const presentationCtas = variant.description.match(/Напишите в чат «(?:ПЛАН|СРАВНЕНИЕ)», чтобы получить подробную презентацию ЖК\./gu) ?? [];
      assert.equal(presentationCtas.length, 1, "exactly one owner-managed presentation CTA");
      assert.ok(variant.description.trim().endsWith(presentationCtas[0]!));
      assert.doesNotMatch(variant.description, /в течение \d+ минут|планировку с размерами|распределением комнат|таблицу исходных параметров/iu,
        "the generator must not invent presentation contents or delivery timing");
      assert.equal(variant.critique.intelligence.quality.issues.some((issue) => issue.code === "cta_generic"), false);
      assert.equal(variant.critique.intelligence.quality.issues.some((issue) => issue.code === "lead_magnet_unavailable"), false);
      assert.ok(variant.usedFacts.every((fact) =>
        fact.source === "operator" && fact.sourceRecordId === "synthetic-demo-only"));
      assert.equal(variant.newBuildAcceptance?.status, "NEEDS_DATA");
      assert.notEqual(variant.complianceStatus, "BLOCKED");
      assert.ok(variant.critique.intelligence.quality.dimensions.length === 7);
    }
  }

  const firstHome = result.scenarios.find((scenario) => scenario.id === "first-home")!;
  const family = result.scenarios.find((scenario) => scenario.id === "family")!;
  const investor = result.scenarios.find((scenario) => scenario.id === "investor-incomplete")!;
  assert.match(firstHome.variants[1]!.description, /10,4 м²/);
  assert.match(firstHome.variants[1]!.description, /16,8 м²/);
  assert.match(family.variants[1]!.description, /14,2 м²/);
  assert.match(family.variants[1]!.description, /11,8 м²/);
  assert.match(investor.variants[1]!.description, /900 м/);
  assert.match(investor.variants[2]!.description, /Данных об арендной ставке/);
  assert.doesNotMatch(investor.variants[2]!.description, /окупаемость составит|доходность гарантирована/i);
  assert.ok(investor.fixture.firstReply.deliverable.contents.some((item) => item.label === "Не хватает данных"));
  assert.match(investor.fixture.firstReply.message, /Доходность, окупаемость и инвестиционный результат не рассчитываются/);
  assert.match(investor.fixture.firstReply.qualificationQuestionAfterDelivery, /арендная ставка/);

  for (const scenario of result.scenarios) {
    assert.equal(new Set(scenario.variants.map((variant) => variant.strategyMap!.primaryArgument)).size, scenario.variants.length,
      scenario.id + ": each generated angle needs its own buyer-facing argument");
    assert.equal(new Set(scenario.variants.map((variant) => variant.strategyMap!.narrativeLogic)).size, scenario.variants.length,
      scenario.id + ": each generated angle needs its own narrative logic");
    const investment = scenario.variants.find((variant) => variant.angle === "INVESTMENT");
    if (scenario.id === "investor-incomplete") {
      assert.ok(investment);
      const goalCheck = investment.critique.angleConformance?.checks
        .find((check) => check.id === "BUYER_GOAL_SUPPORTS_INVESTMENT_ANGLE");
      assert.equal(goalCheck?.passed, true, scenario.id);
    } else {
      assert.equal(investment, undefined, scenario.id + ": do not manufacture an investment angle for an owner-occupier brief");
    }
  }
});

test("synthetic demo re-reviews an edit against the selected buyer scenario without saving it", async () => {
  const edited = "Две отдельные спальни и общая кухня-гостиная. Напишите в чат «ПЛАН», чтобы получить подробную презентацию ЖК.";
  const result = await reviewSyntheticContentStudioEdit({
    scenarioId: "family",
    angle: "LIFESTYLE",
    title: "Общая зона и две спальни",
    description: edited,
  });

  assert.equal(result.scenarioId, "family");
  assert.equal(result.description, edited);
  assert.equal(result.saved, false);
  assert.equal(result.published, false);
  assert.notEqual(result.complianceStatus, "BLOCKED");
  assert.equal(result.newBuildAcceptance.status, "NEEDS_DATA");
  assert.ok(result.critique.issues.length > 0);
  assert.equal(result.critique.issues.some((issue) => issue.code === "lead_magnet_unavailable"), false);
  assert.equal(result.critique.issues.some((issue) =>
    issue.code === "angle_buyer_goal_supports_investment_angle"), false);
});

test("synthetic demo refuses to re-review an angle unsupported by the selected buyer scenario", async () => {
  await assert.rejects(
    () => reviewSyntheticContentStudioEdit({
      scenarioId: "investor-incomplete",
      angle: "LIFESTYLE",
      title: "До университета 900 м",
      description: "В ЖК «Маяк» университет находится в 900 м. Напишите в чат «СРАВНЕНИЕ», чтобы получить подробную презентацию ЖК.",
    }),
    /Неизвестный угол объявления/,
  );
});

test("synthetic demo rejects an unknown scenario during re-review", async () => {
  await assert.rejects(
    () => reviewSyntheticContentStudioEdit({
      scenarioId: "unknown",
      angle: "FACT_FIRST",
      title: "Квартира",
      description: "Текст для проверки.",
    }),
    /Неизвестный синтетический сценарий/,
  );
});
