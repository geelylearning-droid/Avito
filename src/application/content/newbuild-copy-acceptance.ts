import type { ContentVersion } from "../../domain/model.js";
import type { PropertyPassportVersion } from "../../domain/property-passport.js";
import type { VerifiedPropertyFact } from "./content-engine.js";
import {
  analyzeDescriptionIntelligence,
  countPrimaryCtaActions,
  extractCtaSentences,
  type BuyerBriefInput,
  type ReadyLeadMagnet,
  isOperationallyReadyLeadMagnet,
  isLeadMagnetBoundToPassportVersion,
} from "./description-intelligence.js";
import { isVerifiedFactExpressedInText } from "./semantic-intelligence.js";

export type NewBuildCopyCriterion = "HOOK" | "BUYER_PAIN" | "JTBD" | "LEAD_MAGNET" | "COMPLIANCE";
export interface NewBuildCopyCheck {
  id: string;
  criterion: NewBuildCopyCriterion;
  passed: boolean;
  evidence: string[];
  failure?: string;
}
export interface NewBuildCopyAcceptanceReport {
  status: "READY" | "NOT_READY" | "NEEDS_DATA";
  score: number;
  maximumScore: 10;
  threshold: 9;
  criteria: Array<{ key: NewBuildCopyCriterion; score: number; maximumScore: 2 }>;
  checks: NewBuildCopyCheck[];
  hardBlockers: string[];
  managerQuestions: string[];
}

const REQUIRED_FIELDS: ReadonlyArray<{
  id: string;
  label: string;
  keys: readonly string[];
  valid?: (value: string) => boolean;
  requiresFreshCheck?: boolean;
}> = [
  { id: "developer", label: "застройщик", keys: ["developer", "developerName"] },
  { id: "city", label: "город", keys: ["city"] },
  { id: "district", label: "район", keys: ["district", "microLocation"] },
  { id: "complex", label: "название ЖК", keys: ["complex", "complexName"] },
  { id: "rooms", label: "комнатность по правилам Авито", keys: ["rooms", "roomCount"] },
  { id: "roomFormat", label: "подтверждение комнатности и евроформата по плану", keys: ["roomFormatConfirmed", "avitoRoomFormat"] },
  { id: "area", label: "общая площадь", keys: ["areaM2"] },
  { id: "floor", label: "этаж квартиры", keys: ["floor"] },
  { id: "floorsTotal", label: "этажность дома", keys: ["floorsTotal"] },
  { id: "availability", label: "актуальное наличие конкретного лота", keys: ["availability", "lotAvailability", "availabilityStatus", "lot.availability"], valid: (value) => { const normalized = value.trim().toLocaleLowerCase("ru").replace(/[_-]/g, " "); return ["available", "in stock", "for sale", "в продаже"].includes(normalized) || normalized.startsWith("свобод") || normalized.startsWith("доступн"); }, requiresFreshCheck: true },
  { id: "price", label: "цена лота", keys: ["priceRubles", "price"] },
  { id: "priceDate", label: "дата актуальности цены", keys: ["priceValidityDate", "priceCheckedAt"] },
  { id: "delivery", label: "срок сдачи", keys: ["delivery", "deliveryDate", "handoverDate"] },
  { id: "deal", label: "схема сделки (ДДУ/эскроу)", keys: ["dealScheme", "transactionScheme", "contractType"], valid: (value) => /(?:дду|эскроу|договор\\s+долевого\\s+участия)/i.test(value) },
  { id: "finish", label: "состав отделки", keys: ["finishComposition", "finishDetails"] },
  {
    id: "school",
    label: "время пешком до школы",
    keys: ["schoolWalkTime", "school", "schoolDistance"],
    valid: (value) => /(?:\d+\s*(?:мин(?:ут)?)[а-яё]*\s*пешком|(?:нет|не заявляется|не подтверждено)[^.!?]{0,80}(?:школ))/i.test(value),
  },
  {
    id: "kindergarten",
    label: "время пешком до детского сада",
    keys: ["kindergartenWalkTime", "kindergarten", "kindergartenDistance"],
    valid: (value) => /(?:\d+\s*(?:мин(?:ут)?)[а-яё]*\s*пешком|(?:нет|не заявляется|не подтверждено)[^.!?]{0,80}(?:сад|детск))/i.test(value),
  },
  {
    id: "stop",
    label: "время пешком до остановки",
    keys: ["stopWalkTime", "transportStop", "stop", "transport"],
    valid: (value) => /(?:\d+\s*(?:мин(?:ут)?)[а-яё]*\s*пешком|(?:нет|не заявляется|не подтверждено)[^.!?]{0,80}(?:останов|транспорт))/i.test(value),
  },
];

const PHONE_SOLICITATION = /(?:позвон[а-яё]*|звон[а-яё]*|набер[а-яё]*|свяжитесь\s+по\s+телефону)/i;
const EXTERNAL_MESSENGER_SOLICITATION = /(?:whats\s?app|ватсап|telegram|телеграм|viber|вайбер|signal|сигнал)[^.!?\n]{0,100}(?:напиш|пиш|свяж|отправ)|(?:напиш|пиш|свяж|отправ)[^.!?\n]{0,100}(?:whats\s?app|ватсап|telegram|телеграм|viber|вайбер|signal|сигнал)/i;
const SERVICE_TEXT = /(?:тестов[а-яё]*|перед\s+публикацией|необходимо\s+подтвердить|уточнить\s+у\s+менеджера|проверить\s+перед\s+публикацией|для\s+внутреннего\s+использования|\bTODO\b|\[[^\]]+\])/i;
const GENERIC_HEADINGS = /(?:^|\n)\s*(?:о\s+квартире|о\s+жилом\s+комплексе)\s*(?:\n|$)/i;
const WALKING_DISTANCE_ONLY = /[^.!?\n]*(?:до\s+(?:школ[а-яё]*|сад[а-яё]*|останов[а-яё]*|метро|транспорт[а-яё]*)[^.!?\n]*\d[\d\s,\.]*\s*(?:метр(?:а|ов)?|м(?=\s|[,.;)]|$)))[^.!?\n]*/giu;

function trusted(fact: VerifiedPropertyFact): boolean {
  return fact.provenance.source !== "ai" &&
    (fact.provenance.source !== "derived" || !!fact.provenance.verifiedAt);
}
function factByAliases(facts: readonly VerifiedPropertyFact[], keys: readonly string[]): VerifiedPropertyFact | undefined {
  const matches = facts.filter((fact) => keys.includes(fact.key) && trusted(fact));
  if (matches.length !== 1) return undefined;
  return matches[0];
}
function hasConflictingAliasValues(facts: readonly VerifiedPropertyFact[], keys: readonly string[]): boolean {
  const values = new Set(facts
    .filter((fact) => keys.includes(fact.key) && trusted(fact))
    .map((fact) => String(fact.value).trim().toLocaleLowerCase("ru")
      .replace(/[\s\u00a0]/gu, "").replace(/(?:₽|руб(?:лей|ля)?|р\.?)/gu, "").replace(",", ".")));
  return values.size > 1;
}
function factExpressed(fact: VerifiedPropertyFact | undefined, text: string): boolean {
  if (!fact) return false;
  if (isVerifiedFactExpressedInText(fact, text)) return true;
  // Accept ordinary thousands separators and decimal comma for numeric facts,
  // while keeping the value tied to the same trusted fact key.
  const raw = String(fact.value).trim();
  if (!/^\d+(?:[.,]\d+)?$/.test(raw)) return false;
  const normalizedValue = raw.replace(/[\s\u00a0]/g, "").replace(",", ".");
  const normalizedText = text.replace(/[\s\u00a0]/g, "").replace(/,/g, ".");
  return normalizedText.includes(normalizedValue);
}
function assetMatchesCopy(asset: ReadyLeadMagnet, description: string): boolean {
  const text = description.toLocaleLowerCase("ru");
  if (asset.kind === "PRESENTATION") return /презентац/i.test(text);
  if (asset.kind === "PAYMENT_CALCULATION") return /расч[её]т[^.!?\n]{0,40}(?:платеж|платёж)|расч[её]т платеж/i.test(text);
  return false;
}

export function evaluateNewBuildCopyAcceptance(input: {
  content: ContentVersion;
  facts: readonly VerifiedPropertyFact[];
  asOf?: string;
  buyerBrief?: BuyerBriefInput;
  leadMagnetAssets?: readonly ReadyLeadMagnet[];
  passportVersion?: PropertyPassportVersion;
}): NewBuildCopyAcceptanceReport {
  const { content, facts } = input;
  const asOf = input.asOf ?? new Date().toISOString();
  const description = content.description;
  const opening = description.slice(0, 200);
  const blockers: string[] = [];
  const questions: string[] = [];
  const required = new Map(REQUIRED_FIELDS.map((field) => {
    const conflictingAliases = field.id === "price" && hasConflictingAliasValues(facts, field.keys);
    const fact = conflictingAliases ? undefined : factByAliases(facts, field.keys);
    if (conflictingAliases) {
      blockers.push("conflicting_fact_values:" + field.id);
      questions.push("Сверить противоречащие значения: " + field.label + ".");
    }
    const value = fact ? String(fact.value).trim() : "";
    const checkAge = fact?.checkedAt && Number.isFinite(Date.parse(fact.checkedAt)) && Number.isFinite(Date.parse(asOf))
      ? (Date.parse(asOf) - Date.parse(fact.checkedAt)) / 86_400_000
      : undefined;
    const freshCheck = !field.requiresFreshCheck ||
      (checkAge !== undefined && checkAge >= 0 && checkAge <= 1 &&
        !!fact?.checkedBy?.trim() && !!fact?.checkEvidenceReference?.trim());
    const valid = !!fact && !!value && (!field.valid || field.valid(value)) && freshCheck;
    if (!valid) {
      blockers.push("mandatory_field_missing:" + field.id);
      questions.push("Уточнить и подтвердить: " + field.label + ".");
    }
    return [field.id, valid ? fact : undefined] as const;
  }));
  const complex = required.get("complex");
  const area = factByAliases(facts, ["areaM2"]);
  const floor = factByAliases(facts, ["floor"]);
  const delivery = required.get("delivery");
  const firstScreenFacts = facts.filter((fact) => trusted(fact) && factExpressed(fact, opening));
  const roomCount = factByAliases(facts, ["rooms", "roomCount"]);
  // Avito already displays room count, total area, floor and price as structured fields.
  // Requiring them in public copy creates duplication; the first screen needs the ЖК
  // identity and buyer-relevant proof, not a second rendering of listing characteristics.
  const openingIdentifiesComplex = factExpressed(complex, opening) && !/[?？]/u.test(opening);
  const readyAssets = (input.leadMagnetAssets ?? []).filter((asset) =>
    isOperationallyReadyLeadMagnet(asset, asOf) &&
    isLeadMagnetBoundToPassportVersion(asset, input.passportVersion) &&
    ["PRESENTATION", "PAYMENT_CALCULATION"].includes(asset.kind));
  const selectedAsset = readyAssets.find((asset) => assetMatchesCopy(asset, description));
  // If the owner supplied an optional delivery timeframe, exclude it from
  // property-fact numeric matching so it is not mistaken for a walking-time claim.
  const integrityContent = selectedAsset?.deliverySla
    ? { ...content, description: description.replaceAll(selectedAsset.deliverySla, "в подтверждённый срок") }
    : content;
  const intelligence = analyzeDescriptionIntelligence({
    content: integrityContent,
    facts,
    ...(input.buyerBrief ? { buyerBrief: input.buyerBrief } : {}),
    ...(input.leadMagnetAssets ? { leadMagnetAssets: input.leadMagnetAssets } : {}),
  });
  const relevantBriefItems = intelligence.buyerBrief.items;
  // When the operator has not supplied a Buyer Brief, use only the model's
  // explicitly provisional buyer-task hypothesis and its exact trusted fact
  // references. This keeps the one-input workflow useful without presenting
  // an inferred task as an observed buyer need.
  const buyerHypothesis = content.generator?.strategyMap?.buyerHypothesis;
  // Sale price is a dedicated Avito characteristic, not an advertising-copy hook.
  // It can satisfy budget context through the structured listing field, but must
  // never create a title/opening requirement or be repeated in generated prose.
  const isStructuredSalePriceKey = (key: string): boolean =>
    /^(?:price|priceRubles|purchaseCost|pricePerM2)$/i.test(key) ||
    /^lot\.(?:price|price_per_m2|purchase_cost)$/i.test(key);
  const hypothesisFactKeys = new Set(
    (buyerHypothesis?.evidenceReferences ?? []).filter((key) =>
      !isStructuredSalePriceKey(key) && facts.some((fact) => fact.key === key && trusted(fact)),
    ),
  );
  const groundedBriefFactKeys = new Set(
    relevantBriefItems
      .filter((item) => item.evidenceStatus === "GROUNDED")
      .flatMap((item) => item.evidenceFactKeys)
      .filter((key) => !isStructuredSalePriceKey(key)),
  );
  const hasGroundedBuyerHypothesis = !input.buyerBrief &&
    !!buyerHypothesis?.statement.trim() &&
    hypothesisFactKeys.size > 0;
  const buyerRelevanceFactKeys = groundedBriefFactKeys.size > 0
    ? groundedBriefFactKeys
    : !input.buyerBrief && hasGroundedBuyerHypothesis
      ? hypothesisFactKeys
      : input.buyerBrief || buyerHypothesis?.statement.trim()
        ? new Set<string>()
        : undefined;
  const titleFacts = facts.filter((fact) =>
    trusted(fact) && factExpressed(fact, content.title),
  );
  const titleFactKeys = titleFacts.map((fact) => fact.key);
  const baselineTitleFacts = new Set([
    "rooms", "roomCount", "areaM2", "floor", "floorsTotal", "price", "priceRubles",
  ]);
  const buyerRelevantTitleFactKeys = titleFactKeys.filter((key) =>
    !baselineTitleFacts.has(key) &&
    (!buyerRelevanceFactKeys || buyerRelevanceFactKeys.has(key)),
  );
  const buyerRelevantOpeningFactKeys = buyerRelevanceFactKeys
    ? [...buyerRelevanceFactKeys].filter((key) => {
        const fact = facts.find((candidate) => candidate.key === key && trusted(candidate));
        return factExpressed(fact, opening);
      })
    : [];
  // When several buyer-relevant facts are available, the first screen should
  // extend the title with a second fact rather than repeat its sole argument.
  // If only one suitable fact exists, do not force filler or invent a second.
  const openingExtendsTitle = !buyerRelevanceFactKeys ||
    buyerRelevanceFactKeys.size <= 1 ||
    buyerRelevantOpeningFactKeys.some((key) => !buyerRelevantTitleFactKeys.includes(key));
  // The number must quantify the same buyer-relevant differentiator. A generic
  // area or price elsewhere in the title cannot validate an unquantified feature.
  const buyerRelevantNumericFactAvailable = facts.some((fact) =>
    trusted(fact) &&
    !baselineTitleFacts.has(fact.key) &&
    (!buyerRelevanceFactKeys || buyerRelevanceFactKeys.has(fact.key)) &&
    /^\d+(?:[.,]\d+)?$/.test(String(fact.value).trim()),
  );
  const titleHasDistinctiveProof = titleFacts.some((fact) =>
    buyerRelevantTitleFactKeys.includes(fact.key) &&
    /^\d+(?:[.,]\d+)?$/.test(String(fact.value).trim()),
  ) || (!buyerRelevantNumericFactAvailable && titleFacts.some((fact) =>
    buyerRelevantTitleFactKeys.includes(fact.key),
  ));
  const painFactInOpening = buyerRelevanceFactKeys
    ? [...buyerRelevanceFactKeys].some((key) => {
        const fact = facts.find((candidate) => candidate.key === key && trusted(candidate));
        return factExpressed(fact, opening);
      })
    : false;
  const ctaText = extractCtaSentences(description).join(" ");
  const ctaActionCount = countPrimaryCtaActions(ctaText);
  const ctaExactlyOne = ctaActionCount === 1 && intelligence.quality.cta.isFinal;
  // The detailed ЖК presentation is the owner-defined primary lead magnet.
  // Its preparation/delivery is the owner's responsibility, not generator readiness.
  // Recognize the owner-selected presentation offer in the final Avito-chat CTA.
  // This editorial check does not manage presentation preparation or fulfilment.
  const presentationOfferPresent =
    /напиш[а-яё]*\s+в\s+чат[^.!?\n]{0,80}(?:чтобы\s+)?запрос[а-яё]*[^.!?\n]{0,50}подробн[а-яё]*\s+презентац[а-яё]*\s+(?:жк|жилого\s+комплекса)|запрос[а-яё]*[^.!?\n]{0,50}подробн[а-яё]*\s+презентац[а-яё]*\s+(?:жк|жилого\s+комплекса)[^.!?\n]{0,80}напиш[а-яё]*\s+в\s+чат/i.test(ctaText);
  const ctaSpecific = presentationOfferPresent &&
    !intelligence.quality.issues.some((issue) => issue.code === "cta_generic");
  const ctaDescribesValue = presentationOfferPresent;
  const servicePhrases = SERVICE_TEXT.test(description);
  const phoneSolicitation = PHONE_SOLICITATION.test(description);
  const externalMessengerSolicitation = EXTERNAL_MESSENGER_SOLICITATION.test(ctaText);
  const genericHeading = GENERIC_HEADINGS.test(description);
  const distanceOnlyClaims = [...description.matchAll(WALKING_DISTANCE_ONLY)];
  const deliveryExpressed = factExpressed(delivery, description);
  const dealExpressed = factExpressed(required.get("deal"), description);
  const finishExpressed = factExpressed(required.get("finish"), description);
  const structuredPriceRepeated = factExpressed(required.get("price"), description) || factExpressed(required.get("price"), content.title);
  // Price is a structured listing characteristic, not advertising copy. Never require it in title/body.
  const locationExpressed = ["school", "kindergarten", "stop"]
    .some((key) => factExpressed(required.get(key), description));
  const availableLocationFact = ["school", "kindergarten", "stop"].some((key) => !!required.get(key));
  const availableRequiredFieldsExpressed =
    (!required.get("delivery") || deliveryExpressed) &&
    (!required.get("deal") || dealExpressed) &&
    (!required.get("finish") || finishExpressed) &&
    (!availableLocationFact || locationExpressed);
  const monthlyPaymentFact = factByAliases(facts, ["monthlyPaymentRubles", "monthlyPayment", "paymentAmount", "mortgagePayment"]);
  const paymentClaimed = selectedAsset?.kind === "PAYMENT_CALCULATION" || /(?:плат[её]ж|ежемесячн[а-яё]*\s+плат[её]ж)[^.!?\n]{0,80}\d[^.!?\n]{0,40}(?:₽|руб)/i.test(description);
  const paymentInputs = ["bank", "mortgageBank", "rate", "interestRate", "downPayment", "downPaymentPercent", "loanTerm", "mortgageTerm", "loanAmount", "monthlyPaymentRubles", "monthlyPayment", "paymentAmount", "paymentType", "calculationDate"];
  const missingPaymentInputs = paymentClaimed
    ? paymentInputs.filter((key) => !factByAliases(facts, [key]))
    : [];
  // Count only buyer-question dimensions for which the passport actually has
  // evidence. Unknown delivery/deal/finish/location/payment data must not lower
  // editorial quality merely because the generator correctly refuses to invent it.
  // A listed price is already shown in Avito structured characteristics; it is not copy coverage.
  // The sale price is already visible in Avito’s structured price field, so it
  // can answer a budget question without being repeated in advertising copy.
  const moneyEvidenceAvailable = !!required.get("price") || !!monthlyPaymentFact || selectedAsset?.kind === "PAYMENT_CALCULATION";
  const moneyCovered = !!required.get("price") || factExpressed(monthlyPaymentFact, description) || selectedAsset?.kind === "PAYMENT_CALCULATION";
  const buyerQuestionAvailability = [
    !!delivery, !!required.get("deal"), moneyEvidenceAvailable,
    !!required.get("finish"), availableLocationFact,
  ];
  const availableBuyerQuestionCount = buyerQuestionAvailability.filter(Boolean).length;
  const buyerQuestionCount = [
    deliveryExpressed, dealExpressed, moneyCovered, finishExpressed, locationExpressed,
  ].filter(Boolean).length;
  const buyerQuestionCoverageSufficient = availableBuyerQuestionCount > 0 &&
    buyerQuestionCount >= Math.min(3, availableBuyerQuestionCount);
  const fitSentence = description.split(/[.!?]+/u).find((sentence) =>
    /(?:подойд[её]т|для\s+(?:пары|тех|семьи|покупателя))/iu.test(sentence),
  );
  // A buyer-fit sentence must explain a practical relationship between the
  // verified feature and the buyer's task; merely attaching a fact to "подойдёт"
  // is not a value proposition.
  const fitSentenceHasPracticalBridge = !!fitSentence &&
    /(?:котор(?:ому|ой|ым)|важно|нужн[аоы]?|позволя|помога|чтобы|для\s+(?:оцен|сравн|раздел|хран|организ|переезд|план))/iu.test(fitSentence) &&
    /(?:раздел|отдел|объедин|организ|размест|хран|сравн|оцен|планир|сопостав|провер|рассчит|переезд|использ|готов|отдых|работ|учеб)/iu.test(fitSentence);
  const fitSentenceGrounded = !!fitSentence && fitSentenceHasPracticalBridge &&
    facts.some((fact) =>
      trusted(fact) &&
      (!buyerRelevanceFactKeys || buyerRelevanceFactKeys.has(fact.key)) &&
      factExpressed(fact, fitSentence),
    );
  const factIntegrityPass = intelligence.factIntegrity.status === "PASS";

  const checks: NewBuildCopyCheck[] = [
    {
      id: "H1_FIRST_SCREEN",
      criterion: "HOOK",
      passed: openingIdentifiesComplex && titleHasDistinctiveProof && openingExtendsTitle,
      evidence: [
        "opening_chars:" + opening.length,
        ...(titleHasDistinctiveProof ? ["title_buyer_fact_keys:" + buyerRelevantTitleFactKeys.join(",")] : []),
        ...firstScreenFacts.map((fact) => "fact:" + fact.key),
        ...buyerRelevantOpeningFactKeys.filter((key) => !buyerRelevantTitleFactKeys.includes(key)).map((key) => "opening_extends_title_fact:" + key),
        ...(opening.includes("?") ? ["opening_question"] : []),
      ],
      failure: "В заголовке нужны точная цифра из подтверждённых фактов и одно конкретное отличие, важное выбранному покупателю; если доступны другие подтверждённые факты под его задачу, первый экран должен продолжить заголовок новым аргументом, а не повторять то же отличие. Не используйте пустые эпитеты, фальшивую срочность и кликбейт.",
    },
    {
      id: "H2_SEGMENT_HOOK",
      criterion: "HOOK",
      passed: painFactInOpening,
      evidence: painFactInOpening ? ["buyer-need fact is expressed in first 200 characters"] : [],
      failure: "В хук не вынесен подтверждённый факт, отвечающий на главную потребность выбранного сегмента.",
    },
    {
      id: "P1_PAIN_MAP",
      criterion: "BUYER_PAIN",
      passed: relevantBriefItems.length >= 3 && buyerQuestionCoverageSufficient,
      evidence: [
        ...relevantBriefItems.map((item) => item.classification + ":" + item.statement),
        "buyer_questions_covered:" + buyerQuestionCount + "/" + availableBuyerQuestionCount + "_available",
      ],
      failure: "Нужно сопоставить минимум три боли/требования покупателя с фактами или вопросами менеджеру.",
    },
    {
      id: "P2_MAIN_PAIN_PROOF",
      criterion: "BUYER_PAIN",
      passed: painFactInOpening,
      evidence: [
        ...relevantBriefItems.filter((item) => item.evidenceStatus === "GROUNDED").flatMap((item) => item.evidenceFactKeys),
        ...(!relevantBriefItems.length && hasGroundedBuyerHypothesis ? [...hypothesisFactKeys].map((key) => "hypothesis_fact:" + key) : []),
        "buyer_questions_covered:" + buyerQuestionCount + "/" + availableBuyerQuestionCount + "_available",
      ],
      failure: "Главная боль сегмента не закрыта подтверждённым фактом в первом экране.",
    },
    {
      id: "J1_SEGMENT_AND_JOB",
      criterion: "JTBD",
      passed: (!!content.audience?.trim() && !!input.buyerBrief?.audienceContext?.trim() && !!input.buyerBrief?.primaryGoal?.trim()) ||
        (!input.buyerBrief && hasGroundedBuyerHypothesis),
      evidence: [
        ...[content.audience, input.buyerBrief?.audienceContext, input.buyerBrief?.primaryGoal].filter((value): value is string => !!value?.trim()),
        ...(!input.buyerBrief && hasGroundedBuyerHypothesis ? ["provisional_buyer_hypothesis:" + (buyerHypothesis?.statement ?? ""), ...[...hypothesisFactKeys].map((key) => "fact:" + key)] : []),
      ],
      failure: "Укажите один сегмент, контекст покупателя и основную задачу покупки (JTBD).",
    },
    {
      id: "J2_COPY_ALIGNS_WITH_JOB",
      criterion: "JTBD",
      passed: (
        !!content.audience?.trim() && !!input.buyerBrief?.primaryGoal?.trim() ||
        !input.buyerBrief && hasGroundedBuyerHypothesis
      ) && painFactInOpening && fitSentenceGrounded,
      evidence: [
        ...(painFactInOpening ? [input.buyerBrief ? "opening supports the stated buyer job" : "opening supports a provisional, fact-linked buyer-task hypothesis"] : []),
        ...(fitSentenceGrounded ? ["fact-grounded practical buyer-fit sentence"] : []),
      ],
      failure: "Текст не связывает выбранный сценарий с главным подтверждённым аргументом.",
    },
    {
      id: "L1_READY_LEAD_MAGNET",
      criterion: "LEAD_MAGNET",
      passed: presentationOfferPresent,
      evidence: presentationOfferPresent ? ["owner_managed_detailed_complex_presentation"] : ["mandatory_presentation_offer_missing"],
      failure: "В каждом продающем объявлении обязательно предложите подробную презентацию ЖК; наличие файла и SLA не являются условием для CTA.",
    },
    {
      id: "L2_VALUE_AND_SLA",
      criterion: "LEAD_MAGNET",
      passed: ctaExactlyOne && ctaSpecific && ctaDescribesValue,
      evidence: [...(presentationOfferPresent ? ["detailed_complex_presentation_offer"] : []), ...(ctaExactlyOne ? ["one_primary_action", "final_position"] : [])],
      failure: "Обязателен один финальный CTA с конкретным предложением получить подробную презентацию ЖК; generic chat CTA, несколько действий или отсутствие CTA не принимаются.",
    },
    {
      id: "C1_CLAIMS_AND_LANGUAGE",
      criterion: "COMPLIANCE",
      passed: factIntegrityPass && !phoneSolicitation && !externalMessengerSolicitation && !servicePhrases && !genericHeading && distanceOnlyClaims.length === 0 && missingPaymentInputs.length === 0,
      evidence: [
        "fact_integrity:" + intelligence.factIntegrity.status,
        ...intelligence.factIntegrity.issues.map((issue) => issue.code),
        ...(phoneSolicitation ? ["phone_solicitation"] : []),
        ...(externalMessengerSolicitation ? ["external_messenger_solicitation"] : []),
        ...(servicePhrases ? ["service_phrase"] : []),
        ...(genericHeading ? ["generic_heading"] : []),
        ...(distanceOnlyClaims.length ? ["distance_without_walking_time"] : []),
        ...missingPaymentInputs.map((key) => "missing_payment_input:" + key),
      ],
      failure: "Удалите неподтверждённые claims, телефонные призывы, служебные фразы, шаблонные заголовки и расстояния без времени пешком.",
    },
    {
      id: "C2_AVAILABLE_FIELDS_AND_CTA",
      criterion: "COMPLIANCE",
      passed: availableRequiredFieldsExpressed && !structuredPriceRepeated && ctaExactlyOne && ctaSpecific,
      evidence: [
        ...[...required.entries()].filter(([, fact]) => !!fact).map(([key]) => "available_required:" + key),
        ...(deliveryExpressed ? ["delivery-in-copy"] : []),
        ...(dealExpressed ? ["deal-in-copy"] : []),
        ...(finishExpressed ? ["finish-in-copy"] : []),
        ...(structuredPriceRepeated ? ["structured-price-repeated-in-copy"] : ["price-left-in-structured-characteristics"]),
        ...(locationExpressed ? ["location-in-copy"] : []),
        ...(ctaExactlyOne ? ["exactly-one-final-cta"] : []),
        ...(ctaSpecific ? ["cta-specific"] : []),
      ],
      failure: "Укажите в тексте подтверждённые обязательные сведения, которые уже доступны в паспорте, и оставьте один конкретный финальный CTA.",
    },
  ];

  if (required.get("delivery") && !deliveryExpressed) blockers.push("delivery_missing_from_copy");
  if (required.get("deal") && !dealExpressed) blockers.push("deal_missing_from_copy");
  if (required.get("finish") && !finishExpressed) blockers.push("finish_missing_from_copy");
  if (structuredPriceRepeated) blockers.push("structured_price_repeated_in_copy");
  if (availableLocationFact && !locationExpressed) blockers.push("walking_location_fact_missing_from_copy");
  if (missingPaymentInputs.length) blockers.push("monthly_payment_missing_required_inputs");
  if (/[?？]/u.test(opening)) blockers.push("rhetorical_question_in_hook");
  if (!complex || !factExpressed(complex, opening)) blockers.push("complex_missing_from_first_screen");
  if (phoneSolicitation) blockers.push("phone_solicitation");
  if (externalMessengerSolicitation) blockers.push("external_messenger_solicitation");
  if (servicePhrases) blockers.push("service_text_in_description");
  if (genericHeading) blockers.push("generic_section_heading");
  if (!titleHasDistinctiveProof) blockers.push("title_missing_buyer_relevant_distinction");
  if (!ctaExactlyOne) blockers.push("cta_count_must_equal_one");
  if (!presentationOfferPresent) blockers.push("primary_lead_magnet_missing");
  if (!ctaSpecific) blockers.push("cta_not_specific");
  // An attached offer can improve the copy, but its operational readiness is not
  // a generation/export permission gate.
  if (distanceOnlyClaims.length) blockers.push("distance_without_walking_time");
  if (!factIntegrityPass) blockers.push("fact_integrity_not_pass");

  const criteria: NewBuildCopyAcceptanceReport["criteria"] = ([
    "HOOK", "BUYER_PAIN", "JTBD", "LEAD_MAGNET", "COMPLIANCE",
  ] as const).map((key) => ({
    key,
    score: checks.filter((check) => check.criterion === key && check.passed).length,
    maximumScore: 2,
  }));
  const score = checks.filter((check) => check.passed).length;
  const noZeroCriterion = criteria.every((criterion) => criterion.score > 0);
  const commercialCriteriaComplete = ["HOOK", "JTBD", "LEAD_MAGNET"].every((key) =>
    criteria.find((criterion) => criterion.key === key)?.score === 2,
  );
  const status = score >= 9 && noZeroCriterion && commercialCriteriaComplete && blockers.length === 0 ? "READY" :
    questions.length > 0 ? "NEEDS_DATA" : "NOT_READY";
  return {
    status,
    score,
    maximumScore: 10,
    threshold: 9,
    criteria,
    checks,
    hardBlockers: [...new Set(blockers)],
    managerQuestions: [...new Set(questions)],
  };
}
