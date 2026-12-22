import type { ContentVersion } from "../../domain/model.js";
import type { PropertyPassportVersion } from "../../domain/property-passport.js";
import type { VerifiedPropertyFact } from "./content-engine.js";
import { validateContent } from "./content-validator.js";
import { analyzeDescriptionIntelligence, type BuyerBriefInput, type DescriptionIntelligenceReport, type ReadyLeadMagnet } from "./description-intelligence.js";
import { evaluateNewBuildCopyAcceptance, type NewBuildCopyAcceptanceReport } from "./newbuild-copy-acceptance.js";
import { isVerifiedFactExpressedInText } from "./semantic-intelligence.js";

export type CritiqueRoute = "FACT" | "BUYER_STRATEGY" | "STRUCTURE" | "EXPRESSION" | "COMPLIANCE";

export interface CritiqueIssue {
  code: string;
  severity: "INFO" | "REVIEW" | "BLOCK";
  message: string;
  /** Exact source text when a deterministic match can be located; never synthesized. */
  excerpt?: string;
  /** Why this issue matters, retained separately for UI/API consumers. */
  reason: string;
  /** A concrete repair instruction; this does not rewrite or auto-approve the copy. */
  suggestedAction: string;
  route: CritiqueRoute;
}

export type CopyAngle = "FACT_FIRST" | "LIFESTYLE" | "INVESTMENT";
export interface AngleConformanceReport {
  angle: CopyAngle;
  status: "PASS" | "REVIEW" | "NOT_ASSESSABLE";
  checks: Array<{ id: string; passed: boolean; evidence: string[]; failure: string }>;
  limitation: string;
}

export interface CritiqueResult {
  verdict: "PASS" | "REVIEW" | "BLOCK";
  issues: CritiqueIssue[];
  intelligence: DescriptionIntelligenceReport;
  angleConformance?: AngleConformanceReport;
  newBuildAcceptance?: NewBuildCopyAcceptanceReport;
}

function routeForIssue(code: string): CritiqueRoute {
  if (/unsupported_declared_fact|unmatched_numeric_claim|contradictory_verified_fact|unverified_descriptor_claim|unsupported_semantic_terms|ungrounded_semantic_claim/.test(code)) return "FACT";
  if (/angle_(?:known_entry_parameter|no_unsupported_return_promise|grounded_feature)/.test(code)) return "FACT";
  if (/buyer_goal_supports_investment|angle_buyer_goal/.test(code)) return "BUYER_STRATEGY";
  if (/angle_/.test(code)) return "STRUCTURE";
  if (/lead_magnet|compliance|contact|prohibited/.test(code)) return "COMPLIANCE";
  if (/hook_|cta_|multiple_cta|characteristics_description_overlap|semantic_stuffing|description_thin|long_paragraphs/.test(code)) return "STRUCTURE";
  return "EXPRESSION";
}

function excerptForIssue(code: string, message: string, description: string): string | undefined {
  const candidates = [
    message.match(/«([^»]+)»/)?.[1],
    code.includes(":") ? code.slice(code.indexOf(":") + 1) : undefined,
  ].filter((value): value is string => !!value && value.length > 1);
  for (const candidate of candidates) {
    const exact = description.match(new RegExp(candidate.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"))?.[0];
    if (exact) return exact;
  }
  const sentences = description.split(/(?<=[.!?])\s+/u).filter(Boolean);
  if (/hook_/.test(code)) return sentences[0]?.slice(0, 240);
  if (/cta_|multiple_cta/.test(code)) return sentences.find((sentence) => /(?:напиш|позвон|получ|уточн|спрос|запиш|свяж)/i.test(sentence))?.slice(0, 240);
  if (/filler_language|empty_adjective_density|long_sentences|average_sentence_length|excessive_exclamations/.test(code)) {
    return sentences.find((sentence) => sentence.length > 80 || /(?:уникальн|идеальн|прекрасн|комфортн|престижн|современ|выгодн)/i.test(sentence))?.slice(0, 240);
  }
  return undefined;
}

function repairForIssue(code: string, route: CritiqueRoute): string {
  if (/unsupported_declared_fact|unverified_descriptor_claim|unsupported_semantic_terms/.test(code)) return "Удалите утверждение либо подтвердите его фактом нужного объекта и scope; не заменяйте его догадкой.";
  if (/unmatched_numeric_claim|contradictory_verified_fact/.test(code)) return "Сверьте значение с подтверждённым фактом того же типа; исправьте текст или отправьте исходный факт на перепроверку.";
  if (/angle_no_unsupported_return_promise/.test(code)) return "Удалите неподтверждённое обещание аренды, доходности или окупаемости; если финансовых данных нет, прямо обозначьте, что вывод требует отдельного расчёта.";
  if (/angle_known_entry_parameter/.test(code)) return "Покажите точный подтверждённый параметр входа — например, стоимость квартиры или цену за м² — без вывода о доходности.";
  if (/angle_financial_context/.test(code)) return "Назовите подтверждённый финансовый параметр либо прямо укажите, каких данных не хватает для оценки; не подменяйте расчёт одной ценой.";
  if (/angle_grounded_feature/.test(code)) return "Выберите функциональную особенность, которая подтверждена фактом объекта, и объясните её практическое использование без новых обещаний.";
  if (/buyer_goal_supports_investment|angle_buyer_goal/.test(code)) return "Верните аргументацию к задаче из Buyer Brief; не меняйте цель покупателя ради выбранного творческого угла.";
  if (/angle_/.test(code)) return "Исправьте именно отмеченный элемент выбранного угла, сохранив факты и не добавляя неподтверждённых характеристик.";
  if (/characteristics_description_overlap/.test(code)) return "Уберите механический повтор характеристики; оставьте только дополнительное практическое объяснение, подтверждённое паспортом.";
  if (/hook_/.test(code)) return "Начните с конкретного подтверждённого отличия, которое добавляет смысл к заголовку и характеристикам.";
  if (/cta_missing|cta_generic/.test(code)) return "Сформулируйте одно конкретное действие в чате Авито, связанное с задачей покупателя; не обещайте отсутствующий материал.";
  if (/multiple_cta/.test(code)) return "Оставьте один основной следующий шаг и уберите конкурирующие просьбы.";
  if (/cta_not_final/.test(code)) return "Перенесите единственный основной призыв в конец описания.";
  if (/lead_magnet/.test(code)) return "Уберите только предложение о дополнительном материале без готового файла. Обязательный финальный CTA с запросом подробной презентации ЖК сохраните; не добавляйте обещаний срока или автоматической отправки.";
  if (/semantic_stuffing/.test(code)) return "Оставьте поисковые формулировки только там, где они естественно помогают понять объект.";
  if (route === "EXPRESSION") return "Перепишите только отмеченный фрагмент простым естественным русским языком, сохранив факты и смысл.";
  if (route === "STRUCTURE") return "Перестройте порядок или разбивку текста, не добавляя новых характеристик.";
  return "Исправьте проблему на соответствующем этапе и повторно выполните существующую проверку.";
}

type RawCritiqueIssue = Pick<CritiqueIssue, "code" | "severity" | "message">;

function makeActionableIssue(issue: RawCritiqueIssue, description: string): CritiqueIssue {
  const route = routeForIssue(issue.code);
  const excerpt = excerptForIssue(issue.code, issue.message, description);
  return {
    ...issue,
    ...(excerpt ? { excerpt } : {}),
    reason: issue.message,
    suggestedAction: repairForIssue(issue.code, route),
    route,
  };
}

function isTrustedAngleFact(fact: VerifiedPropertyFact): boolean {
  return fact.provenance.source !== "ai" &&
    (fact.provenance.source !== "derived" || !!fact.provenance.verifiedAt);
}

function buyerBriefSupportsInvestment(brief?: BuyerBriefInput): boolean {
  if (!brief) return false;
  const primaryGoal = brief.primaryGoal ?? "";
  // A stated owner-occupier goal takes precedence over incidental mentions
  // of renting/investment in a concern or comparison.
  if (/(?:для\s+(?:собственного|личного)\s+проживан|для\s+себя|перв[а-яё]*\s+квартир[а-яё]*|для\s+жизни)/i.test(primaryGoal)) {
    return false;
  }
  // Do not mistake a concern or hard requirement mentioning rent for an
  // investment task. Use explicit task/context and buyer-reported behaviour.
  const buyerGoalText = [
    brief.primaryGoal,
    brief.audienceContext,
    brief.situation,
    brief.trigger,
    brief.financialContext,
    brief.decisionProgress,
    ...(brief.reportedStatements ?? []),
    ...(brief.observedActions ?? []),
  ].filter(Boolean).join(" ");
  return /(?:инвестиц|инвестор|доходност|окупаемост|арендн[а-яё]*\s+доход|сдава[а-яё]*\s+в\s+аренд|для\s+сдач[а-яё]*\s+в\s+аренд|финансов[а-яё]*\s+анализ|цен[а-яё]*\s+входа|инвестиц[а-яё]*\s+цел)/i.test(buyerGoalText);
}

/** Select only editorial angles supported by this passport and buyer task. */
export function requiredNewBuildCopyAngles(
  facts: readonly VerifiedPropertyFact[],
  buyerBrief?: BuyerBriefInput,
): CopyAngle[] {
  const angles: CopyAngle[] = ["FACT_FIRST"];
  const hasLifestyleEvidence = facts.some((fact) =>
    isTrustedAngleFact(fact) && (
      /^(?:kitchen(?:Living)?AreaM2|bedroom(?:One|Two)?AreaM2|layout|storage|pantry|balcony|loggia|courtyard|yard|ceiling|window|terrace)$/i.test(fact.key) ||
      /^lot\.(?:kitchen_area|bedroom_area|layout|storage|pantry|balcony|loggia|terrace|ceiling_height|window_view)$/i.test(fact.key) ||
      /^complex\.courtyard$/i.test(fact.key)
    ),
  );
  if (hasLifestyleEvidence) angles.push("LIFESTYLE");
  const hasEntryParameter = facts.some((fact) =>
    isTrustedAngleFact(fact) && (
      /^(?:priceRubles|price|pricePerM2|purchaseCost|downPayment|equityContribution)$/i.test(fact.key) ||
      /^lot\.(?:price|price_per_m2|purchase_cost|down_payment|equity_contribution)$/i.test(fact.key)
    ),
  );
  if (hasEntryParameter && buyerBriefSupportsInvestment(buyerBrief)) angles.push("INVESTMENT");
  return angles;
}

function evaluateAngleConformance(
  angle: CopyAngle,
  content: ContentVersion,
  facts: readonly VerifiedPropertyFact[],
  buyerBrief?: BuyerBriefInput,
): AngleConformanceReport {
  const text = content.title + "\n" + content.description;
  const opening = content.description.slice(0, 200);
  const expressed = (fact: VerifiedPropertyFact | undefined, source: string): boolean =>
    !!fact && isTrustedAngleFact(fact) && isVerifiedFactExpressedInText(fact, source);
  const findFact = (keys: readonly string[]): VerifiedPropertyFact | undefined => {
    const matches = facts.filter((fact) => keys.includes(fact.key) && isTrustedAngleFact(fact));
    return matches.length === 1 ? matches[0] : undefined;
  };
  let checks: AngleConformanceReport["checks"];
  let hasAngleEvidence = false;
  if (angle === "FACT_FIRST") {
    const complex = findFact(["complex", "complexName"]);
    const complexInOpening = expressed(complex, opening);
    // Avito already renders room count, total area, floor and sale price as
    // structured characteristics. FACT_FIRST must lead with the ЖК and a
    // distinct verified property fact, not duplicate those dedicated fields.
    const structuredCharacteristicKeys = new Set([
      "rooms", "roomCount", "areaM2", "floor", "floorsTotal",
      "price", "priceRubles", "pricePerM2", "purchaseCost",
      "lot.price", "lot.price_per_m2", "lot.purchase_cost",
    ]);
    const buyerRelevantOpeningFacts = facts.filter((fact) =>
      !structuredCharacteristicKeys.has(fact.key) &&
      !["complex", "complexName"].includes(fact.key) &&
      isTrustedAngleFact(fact) &&
      isVerifiedFactExpressedInText(fact, opening),
    );
    hasAngleEvidence = complexInOpening || buyerRelevantOpeningFacts.length > 0;
    checks = [
      { id: "COMPLEX_IN_OPENING", passed: complexInOpening, evidence: complexInOpening ? ["complex fact appears in first 200 characters"] : [], failure: "Вариант FACT_FIRST должен назвать ЖК в первом экране." },
      {
        id: "BUYER_RELEVANT_FACT_IN_OPENING",
        passed: buyerRelevantOpeningFacts.length > 0,
        evidence: buyerRelevantOpeningFacts.map((fact) => "fact:" + fact.key),
        failure: "В первом экране нужен конкретный подтверждённый аргумент помимо структурированных характеристик Авито.",
      },
    ];
  } else if (angle === "LIFESTYLE") {
    // Total apartment area alone is not a lifestyle feature. Require a
    // functional/room-specific fact that can support an everyday-use explanation.
    const featureFacts = facts.filter((fact) =>
      isTrustedAngleFact(fact) &&
      (
        /(?:^kitchen(?:Living)?AreaM2$|^bedroom(?:One|Two)?AreaM2$|layout|storage|pantry|balcony|loggia|courtyard|yard|ceiling|window|terrace)/i.test(fact.key) ||
        /^lot\.(?:kitchen_area|bedroom_area|layout|storage|pantry|balcony|loggia|terrace|ceiling_height|window_view)$/i.test(fact.key) ||
        /^complex\.courtyard$/i.test(fact.key)
      ) &&
      isVerifiedFactExpressedInText(fact, text),
    );
    const practicalPattern = /(?:разделить|разместить|организовать|использовать|зон[а-яё]*\s+для|место\s+для|предусмотрен[аоы]?\s+для|можно\s+выделить)/i;
    const sentences = text.split(/(?<=[.!?])\s+/u);
    const practicalSentences = featureFacts.flatMap((fact) =>
      sentences.filter((sentence) => {
        const exactFactInSentence = isVerifiedFactExpressedInText(fact, sentence);
        // A feature may be named and quantified in the headline, then referred to
        // naturally in the description without mechanically repeating its area.
        const sameFeatureReference =
          /^(?:kitchen(?:Living)?AreaM2)$/i.test(fact.key) && /кухн[а-яё-]*гостин[а-яё]*/iu.test(sentence) ||
          /^bedroom(?:One|Two)?AreaM2$/i.test(fact.key) && /спальн[а-яё]*/iu.test(sentence);
        return (exactFactInSentence || sameFeatureReference) && practicalPattern.test(sentence);
      }),
    );
    const practicalExplanation = practicalSentences.length > 0;
    hasAngleEvidence = featureFacts.length > 0;
    checks = [
      { id: "GROUNDED_FEATURE", passed: featureFacts.length > 0, evidence: featureFacts.map((fact) => "fact:" + fact.key), failure: "В lifestyle-варианте нет подтверждённой функциональной особенности: одной общей площади квартиры недостаточно." },
      { id: "PRACTICAL_USE_EXPLANATION", passed: practicalExplanation, evidence: practicalSentences.map((sentence) => "sentence:" + sentence.slice(0, 160)), failure: "В том же предложении, где названа подтверждённая особенность, объясните её практическое использование без неподтверждённых преимуществ." },
    ];
  } else {
    const entryFacts = facts.filter((fact) => {
      if (!isTrustedAngleFact(fact) ||
        !/^(?:priceRubles|price|pricePerM2|purchaseCost|downPayment|equityContribution)$/i.test(fact.key) &&
        !/^lot\.(?:price|price_per_m2|purchase_cost|down_payment|equity_contribution)$/i.test(fact.key)) return false;
      // Total lot sale price is already rendered in Avito’s dedicated price field.
      // Its verified presence is enough for the investment entry-parameter check;
      // never require the copywriter to repeat it in title or description.
      if (/^(?:priceRubles|price|purchaseCost)$/i.test(fact.key) ||
        /^lot\.(?:price|purchase_cost)$/i.test(fact.key)) return true;
      if (isVerifiedFactExpressedInText(fact, text)) return true;
      // Prices are commonly formatted with spaces or non-breaking spaces
      // (e.g. 5 140 000 ₽), while passport values are stored as integers.
      // Compare the complete digit sequence only for numeric entry parameters.
      const numericValue = Number(fact.value);
      if (!Number.isFinite(numericValue) || numericValue <= 0) return false;
      const digits = String(Math.round(numericValue));
      const textDigits = text.replace(/\D/g, "");
      if (textDigits.includes(digits)) return true;
      // Buyer-facing headlines often abbreviate prices in millions (e.g. 6,45 млн ₽).
      // Match the normalized amount to the verified passport value, not arbitrary digits.
      // Require an explicit currency unit so unrelated "million" quantities cannot prove a price.
      const millionAmounts = [...text.matchAll(/(\d+(?:[.,]\d+)?)\s*млн\s*(?:₽|руб(?:лей|ля)?)/giu)];
      return millionAmounts.some((match) =>
        Math.round(Number(match[1]!.replace(",", ".")) * 1_000_000) === Math.round(numericValue),
      );
    });
    const explicitFinancialGap = /(?:нет\s+(?:данных|информации)|данн[а-яё]*.{0,100}\s+нет|не\s+(?:указан[аоы]?|известн[аоы]?)|требу[ею]т\s+(?:отдельного\s+)?расч[её]та|нужно\s+(?:уточнить|рассчитать)|остальн[а-яё]*\s+(?:расход[а-яё]*|услови[а-яё]*).{0,80}(?:уточнить|рассчитать|сопоставить|требу[ею]т)|без\s+(?:данных|расч[её]та))/i.test(text);
    const hasVerifiedYieldFact = facts.some((fact) =>
      isTrustedAngleFact(fact) &&
      /(?:yield|roi|return|payback|profitability|priceGrowth)/i.test(fact.key) &&
      isVerifiedFactExpressedInText(fact, text),
    );
    const hasVerifiedRentalFact = facts.some((fact) =>
      isTrustedAngleFact(fact) &&
      /(?:rent|rental)/i.test(fact.key) &&
      isVerifiedFactExpressedInText(fact, text),
    );
    // A disclaimer about missing inputs must not cancel a positive claim elsewhere
    // in the same description. Keep yield/payback and rental-rate evidence separate:
    // a verified rent amount does not prove a yield, and a yield fact does not prove rent.
    const quantifiedYieldClaim =
      /(?:доходност[ьи]|окупаемост[ьи])[^.!?\n]{0,40}\d/i.test(text);
    const quantifiedRentClaim =
      /арендн[а-яё]*\s+(?:ставк[а-яё]*|плат[а-яё]*|доход[а-яё]*)[^.!?\n]{0,40}\d|ставк[а-яё]*\s+аренд[а-яё]*[^.!?\n]{0,40}\d|аренд[а-яё]*\s+(?:—|:|от)\s*\d|сда[её]тся\s+за\s+\d/i.test(text);
    const unqualifiedReturnPromise =
      /(?:гарантированн[а-яё]*\s+(?:доход|доходност|прибыл)|пассивн[а-яё]*\s+доход|рост\s+стоимост[ьи]|арендн[а-яё]*\s+доход)/i.test(text);
    const positiveRentalIncomePromise =
      /(?:квартир[а-яё]*|объект|инвестиц[а-яё]*|аренд[а-яё]*)[^.!?\n]{0,60}(?:будет\s+)?(?:приносить|приносит|обеспечит|даст)\s+(?:стабильн[а-яё]*\s+|регулярн[а-яё]*\s+)?(?:арендн[а-яё]*\s+)?доход|(?:доход|прибыл[ьи])\s+от\s+аренд[а-яё]*[^.!?\n]{0,50}(?:гарантирован|обеспечен|стабилен|ожидает)/i.test(text);
    const positiveFinancialOutcomePromise =
      /(?:окупаемост[ьи]|доходност[ьи])[^.!?\n]{0,40}(?:гарантирован[а-яё]*|обеспечен[а-яё]*|подтвержден[а-яё]*|достижим[а-яё]*)|(?:гарантирован[а-яё]*|обеспечен[а-яё]*|подтвержден[а-яё]*|достижим[а-яё]*)[^.!?\n]{0,40}(?:окупаемост[ьи]|доходност[ьи])/i.test(text);
    const unsupportedReturnLanguage =
      (quantifiedYieldClaim && !hasVerifiedYieldFact) ||
      (positiveFinancialOutcomePromise && !hasVerifiedYieldFact) ||
      (quantifiedRentClaim && !hasVerifiedRentalFact) ||
      (positiveRentalIncomePromise && !hasVerifiedRentalFact) ||
      (!explicitFinancialGap && /(?:доходност[ьи]|окупаемост[ьи])/i.test(text) && !hasVerifiedYieldFact) ||
      (!explicitFinancialGap && unqualifiedReturnPromise &&
        (/(?:арендн[а-яё]*\s+доход|пассивн[а-яё]*\s+доход)/i.test(text) ? !hasVerifiedRentalFact : !hasVerifiedYieldFact));
    const verifiedFinancialContext = facts.some((fact) =>
      isTrustedAngleFact(fact) &&
      /(?:rent|rental|yield|roi|return|income|priceGrowth|maintenance|utilities|mortgage|downPayment|payment|commission|tax|operatingCost)/i.test(fact.key) &&
      isVerifiedFactExpressedInText(fact, text),
    );
    hasAngleEvidence = entryFacts.length > 0 || unsupportedReturnLanguage;
    const buyerGoalSupportsInvestment = buyerBriefSupportsInvestment(buyerBrief);
    checks = [
      { id: "KNOWN_ENTRY_PARAMETER", passed: entryFacts.length > 0, evidence: entryFacts.map((fact) => "fact:" + fact.key), failure: "Инвестиционный угол должен опираться хотя бы на один известный параметр входа: цену, стоимость за м² или подтверждённый взнос." },
      { id: "NO_UNSUPPORTED_RETURN_PROMISE", passed: !unsupportedReturnLanguage, evidence: unsupportedReturnLanguage ? [] : ["no unsupported rent/yield/return promise detected"], failure: "Уберите неподтверждённые обещания дохода, аренды, окупаемости или роста стоимости." },
      { id: "FINANCIAL_CONTEXT", passed: verifiedFinancialContext || explicitFinancialGap, evidence: verifiedFinancialContext ? ["verified financial facts are expressed in the copy"] : explicitFinancialGap ? ["copy explicitly identifies missing financial inputs or the need for a separate calculation"] : [], failure: "Цена сама по себе не даёт финансовой оценки. Покажите подтверждённый финансовый параметр или прямо обозначьте, какие данные отсутствуют и что требует расчёта." },
      {
        id: "BUYER_GOAL_SUPPORTS_INVESTMENT_ANGLE",
        passed: !!buyerBrief && buyerGoalSupportsInvestment,
        evidence: buyerGoalSupportsInvestment ? ["buyer brief contains an explicit investment or financial-analysis goal"] : [],
        failure: buyerBrief
          ? "Инвестиционный угол не подтверждён задачей покупателя из Buyer Brief. Не подменяйте его основной сценарий инвестиционной аргументацией."
          : "Для оценки инвестиционного угла заполните Buyer Brief: без описания задачи покупателя нельзя считать инвестиционную подачу уместной.",
      },
    ];
  }
  const passed = checks.every((check) => check.passed);
  return {
    angle,
    status: !hasAngleEvidence ? "NOT_ASSESSABLE" : passed ? "PASS" : "REVIEW",
    checks,
    limitation: "Эвристическая проверка соответствия заявленному углу. Она не доказывает убедительность текста и не заменяет редакторскую оценку.",
  };
}

export function critiqueCopy(
  content: ContentVersion,
  facts: readonly VerifiedPropertyFact[],
  searchIntent?: string,
  options: { newBuild?: boolean; buyerBrief?: BuyerBriefInput; leadMagnetAssets?: readonly ReadyLeadMagnet[]; passportVersion?: PropertyPassportVersion; angle?: CopyAngle; displayedCharacteristics?: readonly string[] } = {},
): CritiqueResult {
  const validation = validateContent(content, facts);
  const intelligence = analyzeDescriptionIntelligence({
    content,
    facts,
    ...(searchIntent ? { searchIntent } : {}),
    ...(options.buyerBrief ? { buyerBrief: options.buyerBrief } : {}),
    ...(options.leadMagnetAssets ? { leadMagnetAssets: options.leadMagnetAssets } : {}),
    ...(options.displayedCharacteristics ? { displayedCharacteristics: options.displayedCharacteristics } : {}),
  });
  const angleConformance = options.angle ? evaluateAngleConformance(options.angle, content, facts, options.buyerBrief) : undefined;
  const newBuildAcceptance = options.newBuild
    ? evaluateNewBuildCopyAcceptance({ content, facts, ...(options.buyerBrief ? { buyerBrief: options.buyerBrief } : {}), ...(options.leadMagnetAssets ? { leadMagnetAssets: options.leadMagnetAssets } : {}), ...(options.passportVersion ? { passportVersion: options.passportVersion } : {}) })
    : undefined;
  const issues: RawCritiqueIssue[] = validation.issues.map((code) => ({
    code,
    severity: validation.status === "BLOCKED" ? "BLOCK" : "REVIEW",
    message: code,
  }));
  for (const issue of intelligence.quality.issues) {
    if (!issues.some((existing) => existing.code === issue.code)) {
      issues.push({ code: issue.code, severity: issue.severity, message: issue.message });
    }
  }
  for (const issue of intelligence.factIntegrity.issues) {
    if (!issues.some((existing) => existing.code === issue.code)) {
      issues.push({ code: issue.code, severity: issue.severity, message: issue.message });
    }
  }
  // Publication acceptance is reported separately and must not distort the
  // generation critique: synthetic/incomplete inputs are valid for copy QA.
  // The report remains an editorial diagnostic; it does not block draft creation,
  // saving or export. The pipeline may use it to rank otherwise reviewed drafts.
  if (content.description.trim().length < 80) {
    issues.push({
      code: "description_thin",
      severity: "REVIEW",
      message: "Описание слишком короткое для полноценной карточки; требуется редакторская проверка.",
    });
  }

  // Convert angle-check failures into routed editorial issues. This keeps the
  // diagnosis visible in the same critic contract without adding a second gate.
  for (const check of angleConformance?.checks ?? []) {
    if (!check.passed) {
      const code = "angle_" + check.id.toLowerCase();
      if (!issues.some((issue) => issue.code === code)) {
        issues.push({ code, severity: "REVIEW", message: check.failure });
      }
    }
  }

  const actionableIssues = issues.map((issue) => makeActionableIssue(issue, content.description));
  const verdict = actionableIssues.some((x) => x.severity === "BLOCK")
    ? "BLOCK"
    : actionableIssues.some((x) => x.severity === "REVIEW") ? "REVIEW" : "PASS";

  return { verdict, issues: actionableIssues, intelligence, ...(angleConformance ? { angleConformance } : {}), ...(newBuildAcceptance ? { newBuildAcceptance } : {}) };
}
