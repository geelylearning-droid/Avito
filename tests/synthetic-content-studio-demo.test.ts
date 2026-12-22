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
    for (const variant of scenario.variants) {
      assert.doesNotMatch(variant.title, /\d[\d\s,.]*\s*(?:₽|руб(?:лей|ля)?|млн\s*₽)/iu,
        `${scenario.id}/${variant.angle}: lot sale price must stay in structured characteristics, not title`);
      assert.doesNotMatch(variant.description, /\d[\d\s,.]*\s*(?:₽|руб(?:лей|ля)?|млн\s*₽)/iu,
        `${scenario.id}/${variant.angle}: lot sale price must stay in structured characteristics, not description`);
    }
    assert.match(scenario.fixture.label, /СИНТЕТИЧЕСКИЕ ДАННЫЕ/);
    assert.ok(scenario.fixture.buyerBrief.primaryGoal.length > 20);
    assert.equal(scenario.fixture.brokerProfile.name, "Анна Соколова");
    assert.equal(scenario.fixture.brokerProfile.role, "брокер по новостройкам");
    const expectedAngles = scenario.id === "investor-incomplete"
      ? ["FACT_FIRST", "INVESTMENT"]
      : ["FACT_FIRST", "LIFESTYLE"];
    assert.deepEqual(scenario.variants.map((variant) => variant.angle), expectedAngles);
    const expectedWithheldAngle = scenario.id === "investor-incomplete" ? "LIFESTYLE" : "INVESTMENT";
    assert.deepEqual(scenario.withheldAngles.map((item) => item.angle), [expectedWithheldAngle]);
    assert.ok(scenario.withheldAngles[0]!.reason.length > 40);
    const titleProofPatterns: Record<string, RegExp> = {
      "first-home": /10,4 м²|16,8 м²/u,
      "family": /14,2 м²|11,8 м²|19,6 м²/u,
      "investor-incomplete": /900 м/u,
    };
    const firstScreenProofPatterns: Record<string, Record<string, RegExp>> = {
      "first-home": {
        FACT_FIRST: /Для пары, которой важно разделить личную и общую зоны, она помогает отделить место для сна; кухня-гостиная 16,8 м² остаётся общей зоной/iu,
        LIFESTYLE: /Отдельная спальня 10,4 м² подойдёт паре/iu,
        INVESTMENT: /Отдельная спальня — 10,4 м²/u,
      },
      "family": {
        FACT_FIRST: /для семьи, которой важно разделить личные зоны, вторая спальня 11,8 м²/iu,
        LIFESTYLE: /для семьи, которой важно сохранить отдельные личные зоны, спальни 14,2 м² и 11,8 м²/iu,
        INVESTMENT: /Две спальни — 14,2 и 11,8 м²/u,
      },
      "investor-incomplete": {
        FACT_FIRST: /для покупателя, которому важно сопоставить локацию с бюджетом, 900 м до университета — ориентир/iu,
        LIFESTYLE: /близость университета — один из параметров сравнения/iu,
        INVESTMENT: /В ЖК «Маяк» 900 м до университета — ориентир для покупателя, которому важно сравнить локации под аренду/iu,
      },
    };
    assert.ok(
      scenario.variants.every((variant) => titleProofPatterns[scenario.id]!.test(variant.title)),
      scenario.id + ": every angle must carry a numeric, buyer-relevant differentiator in its headline",
    );
    for (const variant of scenario.variants) {
      assert.ok(variant.description.includes(scenario.fixture.brokerProfile.name), `${scenario.id}/${variant.angle}: name the responsible broker`);
      assert.ok(variant.description.includes(scenario.fixture.brokerProfile.role), `${scenario.id}/${variant.angle}: state the broker role`);
      assert.ok(variant.description.includes(scenario.fixture.brokerProfile.responsibility), `${scenario.id}/${variant.angle}: explain the broker's concrete responsibility`);
      const firstScreen = variant.description.slice(0, 200);
      assert.match(
        firstScreen,
        firstScreenProofPatterns[scenario.id]![variant.angle]!,
        scenario.id + "/" + variant.angle + ": first screen must add a distinct buyer-relevant fact beyond the title",
      );
      assert.ok(variant.strategyMap);
      assert.equal(variant.strategyMap.buyerNeed, scenario.fixture.buyerBrief.primaryGoal);
      const displayedArea = String(scenario.fixture.property.areaM2).replace(".", ",") + " м²";
      const publicCopy = `${variant.title}\n${variant.description}`;
      assert.equal(publicCopy.includes(displayedArea), false,
        `${scenario.id}/${variant.angle}: total area is already a structured characteristic`);
      assert.equal(publicCopy.includes(`${scenario.fixture.property.floor} этаж`), false,
        `${scenario.id}/${variant.angle}: floor is already a structured characteristic`);
      assert.doesNotMatch(publicCopy, /(?:1-комнатная|2-комнатная|студия)/iu,
        `${scenario.id}/${variant.angle}: room format is already a structured characteristic`);
      assert.doesNotMatch(publicCopy, /черновая отделка|white-box/iu,
        `${scenario.id}/${variant.angle}: finish is already a structured characteristic`);
      assert.equal(variant.critique.intelligence.characteristicsOverlap.status, "PASS",
        `${scenario.id}/${variant.angle}: public copy must not repeat displayed characteristics`);
      const expectedComplex = scenario.id === "first-home" ? "ЖК Северный парк" :
        scenario.id === "family" ? "ЖК Речной квартал" : "ЖК Маяк";
      assert.ok(firstScreen.replace(/[«»"]/gu, "").includes(expectedComplex),
        scenario.id + "/" + variant.angle + ": first screen must identify the exact complex; quotation marks are optional");
      assert.ok(variant.strategyMap!.primaryArgument.length > 20);
      assert.ok(variant.strategyMap!.narrativeLogic.length > 20);
      assert.doesNotMatch(variant.strategyMap!.primaryArgument, /\\d[\\d\\s,.]*\\s*(?:₽|руб(?:лей|ля)?|млн\\s*₽)/iu,
        scenario.id + "/" + variant.angle + ": structured sale price must not become the internal advertising argument");
      assert.ok(!variant.strategyMap!.supportingFactKeys.some((key) => /^(?:price|priceRubles|purchaseCost|pricePerM2)$/i.test(key) || /^lot\\.(?:price|price_per_m2|purchase_cost)$/i.test(key)),
        scenario.id + "/" + variant.angle + ": structured sale-price facts must not support public-copy arguments");
      const usedFactKeys = variant.usedFacts.map((fact) => fact.claim.split("=")[0]);
      assert.ok(variant.strategyMap.supportingFactKeys.length > 0);
      assert.ok(variant.strategyMap.supportingFactKeys.every((key) => usedFactKeys.includes(key)));
      assert.equal(
        variant.strategyMap.objectionAddressed,
        null,
        "a concern must not be marked addressed unless the copy explicitly answers it with relevant trusted evidence",
      );
      assert.doesNotMatch(variant.title, /\d[\d\s,.]*\s*(?:₽|руб(?:лей|ля)?|млн\s*₽)/iu,
        `${scenario.id}/${variant.angle}: price belongs to Avito structured characteristics, not the title`);
      assert.doesNotMatch(variant.description, /\d[\d\s,.]*\s*(?:₽|руб(?:лей|ля)?|млн\s*₽)/iu,
        `${scenario.id}/${variant.angle}: price belongs to Avito structured characteristics, not the description`);
      assert.ok(variant.usedFacts.length > 0);
      if (scenario.id !== "investor-incomplete") {
        const delivery = scenario.id === "first-home" ? "I квартал 2028 года" : "IV квартал 2027 года";
        assert.ok(variant.description.includes(delivery),
          `${scenario.id}/${variant.angle}: include the supplied handover date when it is available`);
        assert.ok(variant.usedFacts.some((fact) => fact.claim === `delivery=${delivery}`),
          `${scenario.id}/${variant.angle}: retain provenance for the handover date used in public copy`);
      }
      const presentationCtas = variant.description.match(/Напишите в чат «ПРЕЗЕНТАЦИЯ», чтобы запросить подробную презентацию ЖК\./gu) ?? [];
      assert.equal(presentationCtas.length, 1, "exactly one owner-managed presentation CTA");
      assert.ok(variant.description.trim().endsWith(presentationCtas[0]!));
      assert.doesNotMatch(variant.description,
        /ипотек[а-яё]*[^.!?\\n]{0,40}\\d+(?:[.,]\\d+)?\\s*%|плат[её]ж[^.!?\\n]{0,40}\\d+|арендн[а-яё]*\\s+ставк[а-яё]*[^.!?\\n]{0,40}\\d+|доходност[ьи]\\s+(?:составит|будет)\\s+\\d|окупаемост[ьи]\\s+(?:составит|будет)\\s+\\d/iu,
        "synthetic variants must not invent mortgage terms, rental rates, yield or payback");
      assert.equal(variant.critique.intelligence.quality.issues.some((issue) => issue.code === "cta_generic"), false);
      assert.equal(variant.critique.intelligence.quality.issues.some((issue) => issue.code === "lead_magnet_unavailable"), false);
      assert.ok(variant.usedFacts.every((fact) =>
        fact.source === "operator" && fact.sourceRecordId === "synthetic-demo-only"));
      assert.equal(variant.newBuildAcceptance?.status, "NEEDS_DATA");
      const acceptance = variant.newBuildAcceptance!;
      assert.ok(acceptance.score >= 9,
        `${scenario.id}/${variant.angle}: editorial score ${acceptance.score}/10; criteria ${JSON.stringify(acceptance.criteria)}; failed checks ${acceptance.checks.filter((check) => !check.passed).map((check) => check.id).join(",")}`);
      for (const criterion of ["HOOK", "JTBD", "LEAD_MAGNET"] as const) {
        assert.equal(
          acceptance.criteria.find((item) => item.key === criterion)?.score,
          2,
          `${scenario.id}/${variant.angle}: ${criterion} score ${acceptance.criteria.find((item) => item.key === criterion)?.score}/2; failed checks ${JSON.stringify(acceptance.checks.filter((check) => check.criterion === criterion && !check.passed))}`,
        );
      }
      assert.notEqual(variant.complianceStatus, "BLOCKED");
      assert.ok(variant.critique.intelligence.quality.dimensions.length === 7);
      const readability = variant.critique.intelligence.quality.readability;
      assert.ok(readability.averageSentenceWords <= 15,
        `${scenario.id}/${variant.angle}: average sentence length must stay within the mobile-reading target`);
      assert.equal(readability.longSentenceCount, 0,
        `${scenario.id}/${variant.angle}: no sentence should exceed the 25-word editorial limit`);
      assert.equal(readability.longParagraphCount, 0,
        `${scenario.id}/${variant.angle}: keep paragraphs below the mobile-reading limit`);
      assert.equal(
        variant.critique.intelligence.quality.dimensions.find((dimension) => dimension.key === "READABILITY")?.status,
        "GOOD",
        `${scenario.id}/${variant.angle}: the readability diagnostic must pass`,
      );
      assert.equal(variant.critique.angleConformance?.status, "PASS",
        scenario.id + "/" + variant.angle + ": selected angle must be supported by the first-screen facts and buyer task");
    }
  }

  const firstHome = result.scenarios.find((scenario) => scenario.id === "first-home")!;
  const family = result.scenarios.find((scenario) => scenario.id === "family")!;
  const investor = result.scenarios.find((scenario) => scenario.id === "investor-incomplete")!;
  assert.match(firstHome.variants[0]!.title, /спальня 10,4 м²/iu);
  assert.doesNotMatch(firstHome.variants[0]!.title, /5,14 млн ₽/u,
    "lot price belongs in Avito structured characteristics, not the headline");
  assert.doesNotMatch(firstHome.variants[0]!.description, /5 140 000 ₽/u,
    "lot price must not be repeated in the description");
  assert.match(firstHome.variants[1]!.title, /кухня-гостиная 16,8 м²/iu,
    "first-home LIFESTYLE title must lead with the shared-space argument, not repeat the separate-bedroom title");
  assert.doesNotMatch(firstHome.variants[1]!.title, /спальня 10,4 м²/u);
  assert.match(family.variants[0]!.description, /для семьи, которой важно разделить личные зоны, вторая спальня 11,8 м²/u,
    "family FACT_FIRST must connect the two-bedroom configuration to the family's room-separation task");
  assert.match(family.variants[0]!.description, /остаётся общей зоной/u);
  assert.match(firstHome.variants[1]!.description, /10,4 м²/);
  assert.match(firstHome.variants[1]!.description, /кухн[а-яё-]*гостин[а-яё]*/iu,
    "the LIFESTYLE opening must add the separate-bedroom fact to the title's shared-space argument");
  assert.match(firstHome.variants[1]!.description, /кухня-гостиная остаётся общей зоной для готовки и отдыха/iu);
  assert.match(family.variants[1]!.description, /Кухня-гостиная остаётся общей зоной для совместных занятий/iu);
  assert.match(investor.variants[0]!.title, /900 м до университета/u,
    "investor FACT_FIRST should foreground the exact location input without claiming demand");
  assert.match(investor.variants[0]!.description, /не доказательств[оа] арендного спроса|не доказывает арендный спрос/u);
  assert.doesNotMatch(firstHome.variants[0]!.description, /ипотечн(?:ый|ого) плат[её]ж|чернов(?:ая|ой) отделк/u,
    "do not imply that the monthly payment or finish concern is resolved when the copy only has a finish label and no payment terms");
  assert.doesNotMatch(family.variants[0]!.description, /маршрут до школы|время в пути до школы/u,
    "do not imply a verified school route when no route evidence exists");
  assert.match(investor.variants[1]!.description, /Без данных об арендной ставке, вакантности, налогах и расходах на управление окупаемость оценить нельзя/u,
    "state the missing financial inputs instead of treating investment objections as resolved");
  assert.match(family.variants[1]!.description, /14,2 м²/);
  assert.match(family.variants[1]!.description, /11,8 м²/);
  assert.doesNotMatch(investor.variants[1]!.title, /6,45 млн ₽/u,
    "investment angle must not use the structured lot price as a headline hook");
  assert.match(investor.variants[1]!.description, /900 м до университета — ориентир для покупателя, которому важно сравнить локации под аренду/u,
    "connect the verified location fact to the investor's comparison task");
  assert.match(investor.variants[1]!.description, /Без данных об арендной ставке/);
  assert.doesNotMatch(investor.variants[1]!.description, /окупаемость составит|доходность гарантирована/i);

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
