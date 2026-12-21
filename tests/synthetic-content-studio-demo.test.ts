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
    const expectedWithheldAngle = scenario.id === "investor-incomplete" ? "LIFESTYLE" : "INVESTMENT";
    assert.deepEqual(scenario.withheldAngles.map((item) => item.angle), [expectedWithheldAngle]);
    assert.ok(scenario.withheldAngles[0]!.reason.length > 40);
    const titleProofPatterns: Record<string, RegExp> = {
      "first-home": /10,4 м²|16,8 м²|5,14 млн ₽/u,
      "family": /14,2 м²|11,8 м²|19,6 м²|12,4 млн ₽/u,
      "investor-incomplete": /900 м|26,8 м²|6,45 млн ₽/u,
    };
    const firstScreenProofPatterns: Record<string, Record<string, RegExp>> = {
      "first-home": {
        FACT_FIRST: /кухни-гостиной 16,8 м²/u,
        LIFESTYLE: /отдельную спальню 10,4 м² — для сна/u,
        INVESTMENT: /Отдельная спальня — 10,4 м²/u,
      },
      "family": {
        FACT_FIRST: /кухня-гостиная 19,6 м²/u,
        LIFESTYLE: /спальни 14,2 м² и 11,8 м² остаются отдельными комнатами/u,
        INVESTMENT: /Две спальни — 14,2 и 11,8 м²/u,
      },
      "investor-incomplete": {
        FACT_FIRST: /за 6 450 000 ₽/u,
        LIFESTYLE: /Площадь лота — 26,8 м²/u,
        INVESTMENT: /университет указан на расстоянии 900 м/u,
      },
    };
    assert.ok(
      scenario.variants.every((variant) => titleProofPatterns[scenario.id]!.test(variant.title)),
      scenario.id + ": every angle must carry a numeric, buyer-relevant differentiator in its headline",
    );
    for (const variant of scenario.variants) {
      const firstScreen = variant.description.slice(0, 200);
      assert.match(
        firstScreen,
        firstScreenProofPatterns[scenario.id]![variant.angle]!,
        scenario.id + "/" + variant.angle + ": first screen must add a distinct buyer-relevant fact beyond the title",
      );
      assert.ok(variant.strategyMap);
      assert.equal(variant.strategyMap.buyerNeed, scenario.fixture.buyerBrief.primaryGoal);
      const displayedArea = String(scenario.fixture.property.areaM2).replace(".", ",") + " м²";
      assert.ok(firstScreen.includes(displayedArea), "first screen must orient the buyer with the exact apartment area");
      assert.ok(firstScreen.includes(`${scenario.fixture.property.floor} этаже`), "first screen must include the exact floor");
      assert.ok(firstScreen.includes(scenario.id === "first-home" ? "ЖК «Северный парк»" : scenario.id === "family" ? "ЖК «Речной квартал»" : "ЖК «Маяк»"),
        "first screen must identify the exact complex");
      assert.ok(!variant.description.slice(200).includes(displayedArea), "do not mechanically repeat structured area after the first screen");
      assert.ok(variant.strategyMap!.primaryArgument.length > 20);
      assert.ok(variant.strategyMap!.narrativeLogic.length > 20);
      const usedFactKeys = variant.usedFacts.map((fact) => fact.claim.split("=")[0]);
      assert.ok(variant.strategyMap.supportingFactKeys.length > 0);
      assert.ok(variant.strategyMap.supportingFactKeys.every((key) => usedFactKeys.includes(key)));
      assert.equal(
        variant.strategyMap.objectionAddressed,
        null,
        "a concern must not be marked addressed unless the copy explicitly answers it with relevant trusted evidence",
      );
      assert.ok(variant.usedFacts.length > 0);
      const presentationCtas = variant.description.match(/Напишите в чат «ПРЕЗЕНТАЦИЯ», чтобы запросить подробную презентацию ЖК\./gu) ?? [];
      assert.equal(presentationCtas.length, 1, "exactly one owner-managed presentation CTA");
      assert.ok(variant.description.trim().endsWith(presentationCtas[0]!));
      assert.doesNotMatch(variant.description, /в течение \d+ минут|планировку с размерами|распределением комнат|таблицу исходных параметров/iu,
        "the generator must not invent presentation contents or delivery timing");
      assert.doesNotMatch(variant.description,
        /ипотек[а-яё]*[^.!?\\n]{0,40}\\d+(?:[.,]\\d+)?\\s*%|плат[её]ж[^.!?\\n]{0,40}\\d+|арендн[а-яё]*\\s+ставк[а-яё]*[^.!?\\n]{0,40}\\d+|доходност[ьи]\\s+(?:составит|будет)\\s+\\d|окупаемост[ьи]\\s+(?:составит|будет)\\s+\\d/iu,
        "synthetic variants must not invent mortgage terms, rental rates, yield or payback");
      assert.equal(variant.critique.intelligence.quality.issues.some((issue) => issue.code === "cta_generic"), false);
      assert.equal(variant.critique.intelligence.quality.issues.some((issue) => issue.code === "lead_magnet_unavailable"), false);
      assert.ok(variant.usedFacts.every((fact) =>
        fact.source === "operator" && fact.sourceRecordId === "synthetic-demo-only"));
      assert.equal(variant.newBuildAcceptance?.status, "NEEDS_DATA");
      assert.notEqual(variant.complianceStatus, "BLOCKED");
      assert.ok(variant.critique.intelligence.quality.dimensions.length === 7);
      assert.equal(variant.critique.angleConformance?.status, "PASS",
        scenario.id + "/" + variant.angle + ": selected angle must be supported by the first-screen facts and buyer task");
    }
  }

  const firstHome = result.scenarios.find((scenario) => scenario.id === "first-home")!;
  const family = result.scenarios.find((scenario) => scenario.id === "family")!;
  const investor = result.scenarios.find((scenario) => scenario.id === "investor-incomplete")!;
  assert.match(firstHome.variants[0]!.title, /спальня 10,4 м²/iu);
  assert.match(firstHome.variants[0]!.title, /5,14 млн ₽/u,
    "first-home FACT_FIRST should combine the verified entry price with the separate-bedroom requirement");
  assert.match(firstHome.variants[0]!.description, /за 5 140 000 ₽/u);
  assert.ok(firstHome.variants[0]!.usedFacts.some((fact) => fact.claim.startsWith("priceRubles=")),
    "the first-home price in public copy must retain its fact trace");
  assert.match(firstHome.variants[1]!.title, /кухня-гостиная 16,8 м²/iu,
    "first-home LIFESTYLE title must lead with the shared-space argument, not repeat the separate-bedroom title");
  assert.doesNotMatch(firstHome.variants[1]!.title, /спальня 10,4 м²/u);
  assert.match(family.variants[0]!.description, /дают личное пространство/u,
    "family FACT_FIRST must connect the two-bedroom configuration to the family's room-separation task");
  assert.match(family.variants[0]!.description, /остаётся общей зоной/u);
  assert.match(firstHome.variants[1]!.description, /10,4 м²/);
  assert.match(firstHome.variants[1]!.description, /16,8 м²/,
    "the LIFESTYLE opening must add the separate-bedroom fact to the title's shared-space argument");
  assert.match(firstHome.variants[1]!.description, /кухню-гостиную 16,8 м² можно использовать для готовки и отдыха/u);
  assert.match(family.variants[1]!.description, /кухню-гостиную 19,6 м² можно использовать для общего времени/u);
  assert.match(investor.variants[0]!.title, /900 м до университета/u,
    "investor FACT_FIRST should foreground the exact location input without claiming demand");
  assert.match(investor.variants[0]!.description, /не доказательство арендного спроса/u);
  assert.doesNotMatch(firstHome.variants[0]!.description, /ипотечн(?:ый|ого) плат[её]ж|чернов(?:ая|ой) отделк/u,
    "do not imply that the monthly payment or finish concern is resolved when the copy only has a finish label and no payment terms");
  assert.doesNotMatch(family.variants[0]!.description, /маршрут до школы|время в пути до школы/u,
    "do not imply a verified school route when no route evidence exists");
  assert.match(investor.variants[1]!.description, /нет; без них нельзя оценить окупаемость/u,
    "state the missing financial inputs instead of treating investment objections as resolved");
  assert.match(family.variants[1]!.description, /14,2 м²/);
  assert.match(family.variants[1]!.description, /11,8 м²/);
  assert.match(investor.variants[1]!.title, /Студия 26,8 м² за 6,45 млн ₽/u,
    "the investment headline should foreground the known entry price, not imply rental demand from university proximity");
  assert.doesNotMatch(investor.variants[1]!.title, /университет/u);
  assert.match(investor.variants[1]!.description, /900 м/,
    "keep the exact university distance as a secondary location input, without converting it into a demand claim");
  assert.match(investor.variants[1]!.description, /Данных об арендной ставке/);
  assert.doesNotMatch(investor.variants[1]!.description, /окупаемость составит|доходность гарантирована/i);
  assert.ok(investor.fixture.firstReply.deliverable.contents.some((item) => item.label === "Не хватает данных"));
  assert.match(investor.fixture.firstReply.message, /Доходность, окупаемость и инвестиционный результат не рассчитываются/);
  assert.match(investor.fixture.firstReply.qualificationQuestionAfterDelivery, /арендная ставка/);

  for (const scenario of result.scenarios) {
    assert.equal(scenario.variants.some((variant) =>
      variant.critique.issues.some((issue) =>
        ["variant_strategy_reuse", "variant_evidence_reuse"].includes(issue.code),
      ),
    ), false, scenario.id + ": distinct angles must not reuse the same declared strategy/evidence bundle");
    assert.equal(new Set(scenario.variants.map((variant) => variant.strategyMap!.primaryArgument)).size, 2,
      scenario.id + ": available angles need distinct buyer-facing arguments");
    assert.equal(new Set(scenario.variants.map((variant) => variant.strategyMap!.narrativeLogic)).size, 2,
      scenario.id + ": available angles need distinct narrative logic");
    const investment = scenario.variants.find((variant) => variant.angle === "INVESTMENT");
    if (scenario.id === "investor-incomplete") {
      assert.ok(investment, "investment copy is available only for the explicit investment task");
      const goalCheck = investment.critique.angleConformance?.checks
        .find((check) => check.id === "BUYER_GOAL_SUPPORTS_INVESTMENT_ANGLE");
      assert.equal(goalCheck?.passed, true, scenario.id);
    } else {
      assert.equal(investment, undefined, "do not generate investment copy for an owner-occupier brief");
      assert.ok(scenario.withheldAngles.some((item) => item.angle === "INVESTMENT"));
    }
    if (scenario.id === "investor-incomplete") {
      assert.ok(scenario.withheldAngles.some((item) => item.angle === "LIFESTYLE"),
        "do not force a lifestyle angle from distance-only evidence");
    }
  }
});

test("synthetic demo re-reviews an edit against the selected buyer scenario without saving it", async () => {
  const edited = "Две отдельные спальни и общая кухня-гостиная. Напишите в чат «ПРЕЗЕНТАЦИЯ» — отправлю подробную презентацию ЖК.";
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
