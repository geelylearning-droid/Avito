import type { ContentVersion } from "../../domain/model.js";
import type { VerifiedPropertyFact } from "./content-engine.js";
import { validateContent } from "./content-validator.js";
import { analyzeDescriptionIntelligence, type BuyerBriefInput, type DescriptionIntelligenceReport, type ReadyLeadMagnet } from "./description-intelligence.js";
import { evaluateNewBuildCopyAcceptance, type NewBuildCopyAcceptanceReport } from "./newbuild-copy-acceptance.js";
import { isVerifiedFactExpressedInText } from "./semantic-intelligence.js";

export type CritiqueRepairStage =
  | "FACTS_AND_PROVENANCE"
  | "BUYER_STRATEGY"
  | "OFFER_AND_CTA"
  | "STRUCTURE"
  | "LANGUAGE"
  | "COMPLIANCE"
  | "HUMAN_REVIEW";

export interface CritiqueIssue {
  code: string;
  severity: "INFO" | "REVIEW" | "BLOCK";
  message: string;
  repairStage: CritiqueRepairStage;
  recommendedAction: string;
}

/**
 * Routes an editorial finding to the part of the existing workflow that can
 * actually fix it. This is diagnostic guidance, not an automatic mutation.
 */
export function routeCritiqueIssue(code: string): Pick<CritiqueIssue, "repairStage" | "recommendedAction"> {
  if (/^(?:unsupported_|unmatched_numeric_claim|contradictory_verified_fact|unverified_descriptor_claim|unsupported_semantic_terms|ungrounded_semantic_claim|ai_as_fact_source|claim_not_mentioned)/.test(code)) {
    return {
      repairStage: "FACTS_AND_PROVENANCE",
      recommendedAction: "Вернитесь к паспорту и claim ledger: проверьте scope, источник и точное значение. Удалите claim или запросите недостающее подтверждение; не исправляйте фактический пробел рекламной формулировкой.",
    };
  }
  if (/^(?:hook_missing|hook_not_grounded|buyer_)/.test(code)) {
    return {
      repairStage: "BUYER_STRATEGY",
      recommendedAction: "Пересмотрите Buyer Brief и Strategy Map: выберите одну подтверждённую потребность и аргумент, который действительно её поддерживает. Не придумывайте мотив покупателя.",
    };
  }
  if (/^(?:cta_|lead_magnet_)/.test(code)) {
    return {
      repairStage: "OFFER_AND_CTA",
      recommendedAction: "Проверьте доступный и одобренный deliverable. Оставьте одно конкретное действие в чате; не обещайте отсутствующий материал или срок отправки.",
    };
  }
  if (/^(?:characteristics_description_overlap|long_sentences|long_paragraphs|average_sentence_length|multiple_cta)/.test(code)) {
    return {
      repairStage: "STRUCTURE",
      recommendedAction: "Перестройте порядок и объём текста: уберите повтор характеристик, разделите перегруженные предложения и оставьте только самостоятельные аргументы.",
    };
  }
  if (/^(?:semantic_stuffing|filler_language|empty_adjective_density|excessive_exclamations|title_promotional_or_empty_language|title_all_caps|title_repeated_keywords)/.test(code)) {
    return {
      repairStage: "LANGUAGE",
      recommendedAction: "Отредактируйте формулировки: удалите пустые эпитеты, клише и искусственное усиление. Сохраните естественный голос и конкретные подтверждённые детали.",
    };
  }
  if (/^(?:external_contact_or_url|title_contact_or_url|title_empty|title_too_long|title_price_should_use_price_field|unverified_promotional_title)/.test(code)) {
    return {
      repairStage: "COMPLIANCE",
      recommendedAction: "Исправьте нарушение формата или площадочных ограничений. Не переносите контакты и цену в запрещённые поля; повторно проверьте карточку перед публикацией.",
    };
  }
  return {
    repairStage: "HUMAN_REVIEW",
    recommendedAction: "Проведите ручную редакторскую диагностику. Не запускайте автоматическое переписывание, пока причина и правильный этап исправления не определены.",
  };
}

function createCritiqueIssue(code: string, severity: CritiqueIssue["severity"], message: string): CritiqueIssue {
  return { code, severity, message, ...routeCritiqueIssue(code) };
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

function isTrustedAngleFact(fact: VerifiedPropertyFact): boolean {
  return fact.provenance.source !== "ai" &&
    (fact.provenance.source !== "derived" || !!fact.provenance.verifiedAt);
}

function evaluateAngleConformance(
  angle: CopyAngle,
  content: ContentVersion,
  facts: readonly VerifiedPropertyFact[],
  buyerBrief?: BuyerBriefInput,
): AngleConformanceReport {
  const text = content.description;
  const opening = text.slice(0, 200);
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
    const core = [findFact(["rooms", "roomCount"]), findFact(["areaM2"]), findFact(["floor"])];
    const coreCount = core.filter((fact) => expressed(fact, opening)).length;
    const complexInOpening = expressed(complex, opening);
    hasAngleEvidence = complexInOpening || coreCount > 0;
    checks = [
      { id: "COMPLEX_IN_OPENING", passed: complexInOpening, evidence: complexInOpening ? ["complex fact appears in first 200 characters"] : [], failure: "Вариант FACT_FIRST должен назвать ЖК в первом экране." },
      { id: "CORE_FACTS_IN_OPENING", passed: coreCount >= 2, evidence: core.filter((fact) => expressed(fact, opening)).map((fact) => "fact:" + fact!.key), failure: "В первом экране должны быть минимум два факта из комнатности, площади и этажа." },
    ];
  } else if (angle === "LIFESTYLE") {
    const featureFacts = facts.filter((fact) =>
      isTrustedAngleFact(fact) &&
      /(?:AreaM2|layout|storage|pantry|balcony|loggia|courtyard|yard|ceiling|window|terrace)/i.test(fact.key) &&
      isVerifiedFactExpressedInText(fact, text),
    );
    const practicalExplanation = /(?:разделить|разместить|организовать|использовать|зона\s+для|место\s+для|предусмотрен[аоы]?\s+для|можно\s+выделить)/i.test(text);
    hasAngleEvidence = featureFacts.length > 0;
    checks = [
      { id: "GROUNDED_FEATURE", passed: featureFacts.length > 0, evidence: featureFacts.map((fact) => "fact:" + fact.key), failure: "В lifestyle-варианте не раскрыта конкретная подтверждённая особенность квартиры или комплекса." },
      { id: "PRACTICAL_USE_EXPLANATION", passed: practicalExplanation, evidence: practicalExplanation ? ["practical-use explanation detected"] : [], failure: "После характеристики нужно объяснить её практическое использование, не приписывая неподтверждённые преимущества." },
    ];
  } else {
    const entryFacts = facts.filter((fact) => {
      if (!isTrustedAngleFact(fact) ||
        !/^(?:priceRubles|price|pricePerM2|purchaseCost|downPayment|equityContribution)$/i.test(fact.key)) return false;
      if (isVerifiedFactExpressedInText(fact, text)) return true;
      // Prices are commonly formatted with spaces or non-breaking spaces
      // (e.g. 5 140 000 ₽), while passport values are stored as integers.
      // Compare the complete digit sequence only for numeric entry parameters.
      const numericValue = Number(fact.value);
      if (!Number.isFinite(numericValue) || numericValue <= 0) return false;
      const digits = String(Math.round(numericValue));
      const textDigits = text.replace(/\D/g, "");
      return textDigits.includes(digits);
    });
    const unsupportedReturnLanguage = /(?:доходност[ьи]|окупаемост[ьи]|гарантированн[а-яё]*\s+(?:доход|доходност|прибыл)|пассивн[а-яё]*\s+доход|рост\s+стоимост[ьи]|арендн[а-яё]*\s+доход)/i.test(text) &&
      !facts.some((fact) => isTrustedAngleFact(fact) && /(?:rent|rental|yield|roi|return|income|priceGrowth)/i.test(fact.key) && isVerifiedFactExpressedInText(fact, text));
    hasAngleEvidence = entryFacts.length > 0 || unsupportedReturnLanguage;
    const buyerGoalText = [
      buyerBrief?.primaryGoal,
      buyerBrief?.audienceContext,
      ...(buyerBrief?.hardRequirements ?? []),
      ...(buyerBrief?.preferences ?? []),
      ...(buyerBrief?.concerns ?? []),
    ].filter(Boolean).join(" ");
    // JavaScript \\w is ASCII-only; use explicit Cyrillic ranges for Russian buyer briefs.
    const buyerGoalSupportsInvestment = /(?:инвестиц|инвестор|доходност|окупаемост|арендн[а-яё]*\s+доход|сдава[а-яё]*\s+в\s+аренд|для\s+сдач[а-яё]*\s+в\s+аренд|финансов[а-яё]*\s+анализ|цен[а-яё]*\s+входа|инвестиц[а-яё]*\s+цел)/i.test(buyerGoalText);
    checks = [
      { id: "KNOWN_ENTRY_PARAMETER", passed: entryFacts.length > 0, evidence: entryFacts.map((fact) => "fact:" + fact.key), failure: "Инвестиционный угол должен опираться хотя бы на один известный параметр входа: цену, стоимость за м² или подтверждённый взнос." },
      { id: "NO_UNSUPPORTED_RETURN_PROMISE", passed: !unsupportedReturnLanguage, evidence: unsupportedReturnLanguage ? [] : ["no unsupported rent/yield/return promise detected"], failure: "Уберите неподтверждённые обещания дохода, аренды, окупаемости или роста стоимости." },
      ...(buyerBrief ? [{
        id: "BUYER_GOAL_SUPPORTS_INVESTMENT_ANGLE",
        passed: buyerGoalSupportsInvestment,
        evidence: buyerGoalSupportsInvestment ? ["buyer brief contains an explicit investment or financial-analysis goal"] : [],
        failure: "Инвестиционный угол не подтверждён задачей покупателя из Buyer Brief. Не подменяйте его основной сценарий инвестиционной аргументацией.",
      }] : []),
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
  options: { newBuild?: boolean; buyerBrief?: BuyerBriefInput; leadMagnetAssets?: readonly ReadyLeadMagnet[]; angle?: CopyAngle; displayedCharacteristics?: readonly string[] } = {},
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
    ? evaluateNewBuildCopyAcceptance({ content, facts, ...(options.buyerBrief ? { buyerBrief: options.buyerBrief } : {}), ...(options.leadMagnetAssets ? { leadMagnetAssets: options.leadMagnetAssets } : {}) })
    : undefined;
  const issues: CritiqueIssue[] = validation.issues.map((code) =>
    createCritiqueIssue(code, validation.status === "BLOCKED" ? "BLOCK" : "REVIEW", code),
  );
  for (const issue of intelligence.quality.issues) {
    if (!issues.some((existing) => existing.code === issue.code)) {
      issues.push(createCritiqueIssue(issue.code, issue.severity, issue.message));
    }
  }
  for (const issue of intelligence.factIntegrity.issues) {
    if (!issues.some((existing) => existing.code === issue.code)) {
      issues.push({ code: issue.code, severity: issue.severity, message: issue.message });
    }
  }
  // Publication acceptance is reported separately and must not distort the
  // generation critique: synthetic/incomplete inputs are valid for copy QA.
  // The content pipeline still applies this report as a hard publication gate.
  if (content.description.trim().length < 80) {
    issues.push(createCritiqueIssue(
      "description_thin",
      "REVIEW",
      "Описание слишком короткое для полноценной карточки; требуется редакторская проверка.",
    ));
  }

  const verdict = issues.some((x) => x.severity === "BLOCK")
    ? "BLOCK"
    : issues.some((x) => x.severity === "REVIEW") ? "REVIEW" : "PASS";

  return { verdict, issues, intelligence, ...(angleConformance ? { angleConformance } : {}), ...(newBuildAcceptance ? { newBuildAcceptance } : {}) };
}
