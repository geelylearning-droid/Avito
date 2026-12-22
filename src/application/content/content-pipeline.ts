import type { ContentVersion } from "../../domain/model.js";
import type { CopyVariant, CopywriterInput, CopywriterModel } from "./ai-copywriter.js";
import type { BuyerBriefInput } from "./description-intelligence.js";
import { generateCopyVariants, variantToContentVersion } from "./ai-copywriter.js";
import { critiqueCopy, type CritiqueResult } from "./copy-critic.js";
import { evaluateNewBuildCopyAcceptance, type NewBuildCopyAcceptanceReport } from "./newbuild-copy-acceptance.js";
import { isVerifiedFactExpressedInText } from "./semantic-intelligence.js";
import { analyzeDescriptionIntelligence } from "./description-intelligence.js";

export interface ReviewedContent {
  angle: CopyVariant["angle"];
  content: ContentVersion;
  critique: CritiqueResult;
  newBuildAcceptance?: NewBuildCopyAcceptanceReport;
}

/**
 * Ranks already-reviewed drafts for the operator's primary slot.
 * Safety blockers always lose; among safe drafts, prefer balanced acceptance,
 * then editorial critique, fewer unresolved issues, and a stable angle tie-break.
 * This is a deterministic editorial choice, not a conversion-performance claim.
 */
export function rankReviewedVariants(variants: readonly ReviewedContent[], buyerBrief?: BuyerBriefInput): ReviewedContent[] {
  const verdictRank = (verdict: CritiqueResult["verdict"]): number =>
    verdict === "PASS" ? 2 : verdict === "REVIEW" ? 1 : 0;
  const acceptanceRank = (status: NewBuildCopyAcceptanceReport["status"]): number =>
    status === "READY" ? 2 : status === "NOT_READY" ? 1 : 0;
  const angleRank: Record<CopyVariant["angle"], number> = {
    FACT_FIRST: 3,
    LIFESTYLE: 2,
    INVESTMENT: 1,
  };
  const normalizeNeed = (value: string): string => value.toLocaleLowerCase("ru").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const buyerNeedPriority = (item: ReviewedContent): number => {
    const need = item.content.generator?.strategyMap?.buyerNeed;
    if (!buyerBrief || !need?.trim()) return 0;
    const normalizedNeed = normalizeNeed(need);
    if (buyerBrief.primaryGoal && normalizedNeed === normalizeNeed(buyerBrief.primaryGoal)) return 4;
    if (buyerBrief.hardRequirements?.some((value) => normalizedNeed === normalizeNeed(value))) return 3;
    if (buyerBrief.preferences?.some((value) => normalizedNeed === normalizeNeed(value))) return 2;
    if (buyerBrief.concerns?.some((value) => normalizedNeed === normalizeNeed(value))) return 1;
    return 0;
  };
  const minimumCriterionScore = (item: ReviewedContent): number => {
    const criteria = item.newBuildAcceptance?.criteria ?? [];
    return criteria.length ? Math.min(...criteria.map((criterion) => criterion.score)) : 0;
  };
  return [...variants].sort((a, b) => {
    // Diagnostic acceptance findings never disqualify a draft from the primary slot.
    const aBlocked = a.content.complianceStatus === "BLOCKED";
    const bBlocked = b.content.complianceStatus === "BLOCKED";
    if (aBlocked !== bBlocked) return Number(aBlocked) - Number(bBlocked);
    // Missing editorial/acceptance data is advisory, but unsupported factual claims
    // should never outrank a grounded draft solely because their critique score is high.
    const aHasHardBlockers = (a.newBuildAcceptance?.hardBlockers.length ?? 0) > 0;
    const bHasHardBlockers = (b.newBuildAcceptance?.hardBlockers.length ?? 0) > 0;
    if (aHasHardBlockers !== bHasHardBlockers) return Number(aHasHardBlockers) - Number(bHasHardBlockers);
    const safety = verdictRank(b.critique.verdict) - verdictRank(a.critique.verdict);
    if (safety) return safety;
    const balance = minimumCriterionScore(b) - minimumCriterionScore(a);
    if (balance) return balance;
    // When editorial balance is equal, respect the explicit Buyer Brief priority before the generic angle tie-break.
    const buyerPriority = buyerNeedPriority(b) - buyerNeedPriority(a);
    if (buyerPriority) return buyerPriority;
    const score = (b.newBuildAcceptance?.score ?? 0) - (a.newBuildAcceptance?.score ?? 0);
    if (score) return score;
    const issues = a.critique.issues.length - b.critique.issues.length;
    if (issues) return issues;
    return angleRank[b.angle] - angleRank[a.angle];
  });
}

export interface VariantSimilarityFinding {
  firstAngle: CopyVariant["angle"];
  secondAngle: CopyVariant["angle"];
  similarity: number;
  sharedPhrases: string[];
}

/**
 * Conservative lexical guardrail for obvious copy reuse between variants.
 * It deliberately reports REVIEW rather than claiming to understand semantics.
 * Final CTA sentences are excluded because a shared Avito-chat action is expected.
 */
export function findNearDuplicateVariantDescriptions(
  variants: readonly Pick<CopyVariant, "angle" | "description">[],
): VariantSimilarityFinding[] {
  const stopWords = new Set([
    "и", "в", "во", "на", "с", "со", "по", "для", "из", "к", "ко", "от", "до",
    "а", "но", "или", "что", "это", "как", "так", "при", "без", "за", "же",
    "уже", "можно", "будет", "есть", "который", "которая", "которые", "этот",
    "эта", "эти", "его", "ее", "их", "мы", "вы", "вам", "вас", "покупки",
    "покупатель", "квартира", "объект",
  ]);
  const bigrams = (description: string): Set<string> => {
    const body = description
      .split(/(?<=[.!?])\s+/u)
      .filter((sentence) => !/(?:напишите|напишем|пишите)\s+в\s+чат|\bчат\b.*(?:план|расчет|сравнение)/iu.test(sentence))
      .join(" ")
      .toLocaleLowerCase("ru")
      .match(/[\p{L}\p{N}]+/gu) ?? [];
    const tokens = body.filter((token) => token.length > 2 && !stopWords.has(token));
    const result = new Set<string>();
    for (let index = 0; index < tokens.length - 1; index += 1) {
      result.add(tokens[index] + " " + tokens[index + 1]);
    }
    return result;
  };
  const findings: VariantSimilarityFinding[] = [];
  for (let left = 0; left < variants.length; left += 1) {
    for (let right = left + 1; right < variants.length; right += 1) {
      const a = bigrams(variants[left]!.description);
      const b = bigrams(variants[right]!.description);
      if (a.size < 8 || b.size < 8) continue;
      let shared = 0;
      for (const phrase of a) if (b.has(phrase)) shared += 1;
      const similarity = (2 * shared) / (a.size + b.size);
      if (similarity >= 0.72) {
        const sharedPhrases = [...a]
          .filter((phrase) => b.has(phrase))
          .sort((first, second) => second.length - first.length)
          .slice(0, 4);
        findings.push({
          firstAngle: variants[left]!.angle,
          secondAngle: variants[right]!.angle,
          similarity: Number(similarity.toFixed(3)),
          sharedPhrases,
        });
      }
    }
  }
  return findings;
}

export async function createReviewedVariants(
  model: CopywriterModel,
  input: CopywriterInput,
): Promise<ReviewedContent[]> {
  const variants = await generateCopyVariants(model, input);
  const uniqueAngles = new Set(variants.map((variant) => variant.angle));
  if (uniqueAngles.size !== variants.length) {
    throw new Error("Copywriter returned duplicate content angles");
  }

  const reviewed = variants.map((variant) => {
    const content = variantToContentVersion(variant, input);
    const critique = critiqueCopy(content, input.facts, input.searchIntent, {
      newBuild: input.newBuild,
      ...(input.buyerBrief ? { buyerBrief: input.buyerBrief } : {}),
      ...(input.leadMagnetAssets ? { leadMagnetAssets: input.leadMagnetAssets } : {}),
      ...(input.passportVersion ? { passportVersion: input.passportVersion } : {}),
      ...(input.displayedCharacteristics ? { displayedCharacteristics: input.displayedCharacteristics } : {}),
      angle: variant.angle,
    });
    content.complianceStatus =
      critique.verdict === "BLOCK" ? "BLOCKED" :
      critique.verdict === "REVIEW" || critique.angleConformance?.status === "REVIEW" ? "REVIEW" : "PASSED";
    const newBuildAcceptance = input.newBuild
      ? evaluateNewBuildCopyAcceptance({
          content,
          facts: input.facts,
          ...(input.buyerBrief ? { buyerBrief: input.buyerBrief } : {}),
          ...(input.leadMagnetAssets ? { leadMagnetAssets: input.leadMagnetAssets } : {}),
          ...(input.passportVersion ? { passportVersion: input.passportVersion } : {}),
        })
      : undefined;
    // New Build Acceptance is an editorial diagnostic, not a permission gate.
    // Keep its findings visible without preventing draft creation or export.
    return {
      angle: variant.angle,
      content,
      critique,
      ...(newBuildAcceptance ? { newBuildAcceptance } : {}),
    };
  });

  // Compare the actual descriptions, not just model-supplied strategy metadata.
  // Shared CTA language is ignored; strong phrase reuse routes the pair to review.
  const similarityFindings = findNearDuplicateVariantDescriptions(variants);
  for (const finding of similarityFindings) {
    for (const angle of [finding.firstAngle, finding.secondAngle]) {
      const affected = reviewed.find((item) => item.angle === angle);
      if (!affected) continue;
      const code = "variant_text_similarity";
      if (!affected.critique.issues.some((issue) => issue.code === code)) {
        affected.critique.issues.push({
          code,
          severity: "REVIEW",
          message: `Варианты ${finding.firstAngle} и ${finding.secondAngle} используют одинаковые фрагменты основного текста (лексическое сходство ${Math.round(finding.similarity * 100)}%).`,
          excerpt: finding.sharedPhrases.map((phrase) => `«${phrase}»`).join(" · "),
          reason: `Совпадающие формулировки: ${finding.sharedPhrases.join("; ")}. Повторяется не только CTA, но и аргументация описания.`,
          suggestedAction: `Для варианта ${angle}: сохраните подтверждённые характеристики, но замените предложения с повторяющимися формулировками. Выберите другой мотив покупателя и объясните пользу через другой подтверждённый факт. Не меняйте только заголовок; общий призыв в чат можно оставить.`,
          route: "BUYER_STRATEGY",
        });
      }
      if (affected.critique.verdict !== "BLOCK") affected.critique.verdict = "REVIEW";
      if (affected.content.complianceStatus !== "BLOCKED") affected.content.complianceStatus = "REVIEW";
    }
  }
  // Strategy maps are part of the shared CopywriterModel contract, not an
  // OpenAI-adapter-only safeguard. Catch exact strategy reuse for every model.
  const normalizeStrategy = (value: string): string =>
    value.toLocaleLowerCase("ru").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  for (let left = 0; left < variants.length; left += 1) {
    for (let right = left + 1; right < variants.length; right += 1) {
      const first = variants[left]!;
      const second = variants[right]!;
      if (!first.strategyMap || !second.strategyMap) continue;
      const sameArgument =
        normalizeStrategy(first.strategyMap.primaryArgument) === normalizeStrategy(second.strategyMap.primaryArgument);
      const sameNarrative =
        normalizeStrategy(first.strategyMap.narrativeLogic) === normalizeStrategy(second.strategyMap.narrativeLogic);
      if (!sameArgument && !sameNarrative) continue;
      const pair = [first.angle, second.angle] as const;
      for (const angle of pair) {
        const affected = reviewed.find((item) => item.angle === angle);
        if (!affected) continue;
        const code = "variant_strategy_reuse";
        if (!affected.critique.issues.some((issue) => issue.code === code)) {
          const repeated = sameArgument ? "центральный аргумент" : "логика раскрытия аргумента";
          affected.critique.issues.push({
            code,
            severity: "REVIEW",
            message: `Варианты ${pair[0]} и ${pair[1]} повторяют ${repeated}; разные названия углов не создают разные способы продажи.`,
            excerpt: sameArgument ? first.strategyMap.primaryArgument : first.strategyMap.narrativeLogic,
            reason: "Внутренняя карта стратегии показывает одинаковую аргументацию или одинаковый порядок её раскрытия.",
            suggestedAction: `Для ${angle} выберите другой подтверждённый аргумент, связанный с задачей покупателя, и перестройте ход объяснения. Не подменяйте отличие синонимами и не добавляйте неподтверждённые факты.`,
            route: "BUYER_STRATEGY",
          });
        }
        if (affected.critique.verdict !== "BLOCK") affected.critique.verdict = "REVIEW";
        if (affected.content.complianceStatus !== "BLOCKED") affected.content.complianceStatus = "REVIEW";
      }
    }
  }
  // A pair of variants should not rely on the same evidence bundle when
  // the property has enough facts to support different buyer-facing arguments.
  // Sparse evidence is not penalized: the guard only activates for 2+ shared
  // support facts and a high Jaccard overlap.
  for (let left = 0; left < variants.length; left += 1) {
    for (let right = left + 1; right < variants.length; right += 1) {
      const first = variants[left]!;
      const second = variants[right]!;
      const firstKeys = new Set(first.strategyMap?.supportingFactKeys ?? []);
      const secondKeys = new Set(second.strategyMap?.supportingFactKeys ?? []);
      if (firstKeys.size < 2 || secondKeys.size < 2) continue;
      const sharedKeys = [...firstKeys].filter((key) => secondKeys.has(key));
      const unionSize = new Set([...firstKeys, ...secondKeys]).size;
      const overlap = unionSize ? sharedKeys.length / unionSize : 0;
      const availableKeys = new Set(input.facts.filter((fact) =>
        fact.provenance.source !== "ai" &&
        (fact.provenance.source !== "derived" || !!fact.provenance.verifiedAt),
      ).map((fact) => fact.key));
      const alternativeEvidenceExists = [...availableKeys].some((key) => !sharedKeys.includes(key));
      if (sharedKeys.length < 2 || overlap < 0.8 || !alternativeEvidenceExists) continue;
      for (const angle of [first.angle, second.angle]) {
        const affected = reviewed.find((item) => item.angle === angle);
        if (!affected) continue;
        const code = "variant_evidence_reuse";
        if (!affected.critique.issues.some((issue) => issue.code === code)) {
          affected.critique.issues.push({
            code,
            severity: "REVIEW",
            message: `Варианты ${first.angle} и ${second.angle} опираются почти на один и тот же набор фактов; аргументы могут различаться только формулировкой.`,
            excerpt: sharedKeys.join(", "),
            reason: `Совпадающие опорные факты: ${sharedKeys.join(", ")}. Пересечение наборов — ${Math.round(overlap * 100)}%.`,
            suggestedAction: `Для ${angle} найдите другой подтверждённый факт, который лучше раскрывает его задачу покупателя. Не добавляйте неподтверждённые характеристики. Если альтернативных фактов нет, передайте вариант на редакторскую оценку вместо искусственного отличия.`,
            route: "BUYER_STRATEGY",
          });
        }
        if (affected.critique.verdict !== "BLOCK") affected.critique.verdict = "REVIEW";
        if (affected.content.complianceStatus !== "BLOCKED") affected.content.complianceStatus = "REVIEW";
      }
    }
  }

  // Validate strategy metadata against the actual Buyer Brief and fact trace.
  // This is a REVIEW-only contract check; it never invents or rewrites copy.
  const normalizeBuyerNeed = (value: string): string =>
    value.toLocaleLowerCase("ru").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  for (const variant of variants) {
    const strategy = variant.strategyMap;
    if (!strategy) {
      if (input.newBuild) {
        const affected = reviewed.find((item) => item.angle === variant.angle);
        if (affected) {
          affected.critique.issues.push({
            code: "variant_strategy_map_missing",
            severity: "REVIEW",
            message: `Вариант ${variant.angle} не содержит карты стратегии покупателя.`,
            reason: "Без buyerNeed, центрального аргумента, опорных фактов и логики раскрытия менеджер не может проверить, чем этот вариант отличается по смыслу и на чём основан.",
            suggestedAction: "Добавьте карту стратегии: свяжите аргумент с Buyer Brief, укажите подтверждённые supportingFactKeys и объясните последовательность подачи. Не придумывайте задачу покупателя или факты.",
            route: "BUYER_STRATEGY",
          });
          if (affected.critique.verdict !== "BLOCK") affected.critique.verdict = "REVIEW";
          if (affected.content.complianceStatus !== "BLOCKED") affected.content.complianceStatus = "REVIEW";
        }
      }
      continue;
    }
    const problems: string[] = [];
    const allowedBuyerNeeds = input.buyerBrief ? [
      input.buyerBrief.primaryGoal,
      ...(input.buyerBrief.hardRequirements ?? []),
      ...(input.buyerBrief.preferences ?? []),
      ...(input.buyerBrief.concerns ?? []),
    ].filter((value): value is string => typeof value === "string" && value.trim().length > 0) : [];
    if (input.buyerBrief && allowedBuyerNeeds.length > 0) {
      const selectedNeed = strategy.buyerNeed;
      if (!selectedNeed || !allowedBuyerNeeds.some((need) =>
        normalizeBuyerNeed(need) === normalizeBuyerNeed(selectedNeed),
      )) {
        problems.push("buyerNeed не совпадает ни с одной целью, потребностью или опасением из Buyer Brief");
      }
    } else if (strategy.buyerNeed !== null) {
      problems.push("buyerNeed должен быть null, если Buyer Brief не содержит явных целей, требований, предпочтений или опасений");
    }
    const usedKeys = new Set(variant.usedFactKeys);
    const declaredKeys = new Set(strategy.supportingFactKeys);
    if (input.buyerBrief && allowedBuyerNeeds.length > 0 && strategy.buyerNeed) {
      const variantContent = reviewed.find((item) => item.angle === variant.angle)?.content;
      const briefItems = variantContent
        ? analyzeDescriptionIntelligence({
            content: variantContent,
            facts: input.facts,
            buyerBrief: input.buyerBrief,
          }).buyerBrief.items
        : [];
      const selectedNeed = briefItems.find((item) =>
        normalizeBuyerNeed(item.statement) === normalizeBuyerNeed(strategy.buyerNeed ?? ""),
      );
      if (!selectedNeed) {
        problems.push("выбранная задача покупателя не найдена среди анализируемых элементов Buyer Brief");
      } else {
        const alignedSupport = selectedNeed.evidenceFactKeys.filter((key) => declaredKeys.has(key));
        if (selectedNeed.evidenceStatus !== "GROUNDED" || alignedSupport.length === 0) {
          problems.push(
            "опорные факты стратегии не подтверждают выбранную задачу покупателя: " +
            (selectedNeed.evidenceFactKeys.length
              ? "доступные факты " + selectedNeed.evidenceFactKeys.join(", ") + " не выбраны в supportingFactKeys"
              : "для этой задачи не найдено подтверждённых фактов"),
          );
        }
        const argumentFactKeys = input.facts.filter((fact) =>
          fact.provenance.source !== "ai" &&
          (fact.provenance.source !== "derived" || !!fact.provenance.verifiedAt) &&
          isVerifiedFactExpressedInText(fact, strategy.primaryArgument),
        ).map((fact) => fact.key);
        if (argumentFactKeys.length > 0 &&
            !argumentFactKeys.some((key) => selectedNeed.evidenceFactKeys.includes(key))) {
          problems.push("центральный аргумент опирается на факт, не относящийся к выбранной задаче покупателя");
        }
      }
    }
    // Any concrete passport fact asserted inside the strategy argument must
    // be part of this variant's declared/used evidence bundle. The argument is
    // an editorial summary, so it need not be a verbatim copy sentence.
    const concreteArgumentFacts = input.facts.filter((fact) =>
      fact.provenance.source !== "ai" &&
      (fact.provenance.source !== "derived" || !!fact.provenance.verifiedAt) &&
      isVerifiedFactExpressedInText(fact, strategy.primaryArgument),
    );
    // The strategy is useful only when its concrete central argument is visible
    // to the buyer, not merely buried later in the description or retained as metadata.
    const firstScreenText = variant.title + "\n" + variant.description.slice(0, 200);
    const argumentFactsOutsideFirstScreen = concreteArgumentFacts
      .filter((fact) => !isVerifiedFactExpressedInText(fact, firstScreenText));
    if (argumentFactsOutsideFirstScreen.length) {
      problems.push("центральный аргумент не раскрыт в заголовке/первом экране: " +
        argumentFactsOutsideFirstScreen.map((fact) => fact.key).join(", "));
    }
    const undeclaredArgumentFacts = concreteArgumentFacts
      .filter((fact) => !declaredKeys.has(fact.key) || !usedKeys.has(fact.key));
    if (undeclaredArgumentFacts.length) {
      problems.push("центральный аргумент содержит факты вне supportingFactKeys/usedFactKeys: " +
        undeclaredArgumentFacts.map((fact) => fact.key).join(", "));
    }
    const missingTrace = [...declaredKeys].filter((key) => !usedKeys.has(key));
    if (missingTrace.length) problems.push("опорные факты стратегии отсутствуют в usedFactKeys: " + missingTrace.join(", "));
    const trustedKeys = new Set(input.facts.filter((fact) =>
      fact.provenance.source !== "ai" &&
      (fact.provenance.source !== "derived" || !!fact.provenance.verifiedAt),
    ).map((fact) => fact.key));
    const unsupportedKeys = [...declaredKeys].filter((key) => !trustedKeys.has(key));
    if (unsupportedKeys.length) problems.push("стратегия ссылается на неподтверждённые или отсутствующие факты: " + unsupportedKeys.join(", "));
    const factByKey = new Map(input.facts.map((fact) => [fact.key, fact]));
    const unexpressedKeys = [...declaredKeys].filter((key) => {
      const fact = factByKey.get(key);
      return !!fact && trustedKeys.has(key) && !isVerifiedFactExpressedInText(fact, variant.description);
    });
    if (unexpressedKeys.length) problems.push("опорные факты стратегии не выражены в тексте варианта: " + unexpressedKeys.join(", "));
    if (!problems.length) continue;
    const affected = reviewed.find((item) => item.angle === variant.angle);
    if (!affected) continue;
    affected.critique.issues.push({
      code: "variant_strategy_evidence_mismatch",
      severity: "REVIEW",
      message: `Карта стратегии варианта ${variant.angle} не согласована с Buyer Brief или трассировкой фактов.`,
      excerpt: problems.join("; "),
      reason: problems.join("; "),
      suggestedAction: "Сверьте основную задачу с Buyer Brief и оставьте в supportingFactKeys только подтверждённые факты, которые действительно указаны в usedFactKeys. Не добавляйте факты ради прохождения проверки.",
      route: "BUYER_STRATEGY",
    });
    if (affected.critique.verdict !== "BLOCK") affected.critique.verdict = "REVIEW";
    if (affected.content.complianceStatus !== "BLOCKED") affected.content.complianceStatus = "REVIEW";
  }
  return reviewed;
}
