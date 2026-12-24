import type { ContentVersion } from "../../domain/model.js";
import type { PropertyPassportVersion } from "../../domain/property-passport.js";
import type { BrokerPersona } from "./ai-copywriter.js";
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
  { id: "priceDate", label: "дата актуальности цены", keys: ["priceValidityDate", "priceCheckedAt"], valid: (value) => Number.isFinite(Date.parse(value)), requiresFreshCheck: true },
  { id: "delivery", label: "срок сдачи", keys: ["delivery", "deliveryDate", "handoverDate"] },
  { id: "deal", label: "схема сделки (ДДУ/эскроу)", keys: ["dealScheme", "transactionScheme", "contractType"], valid: (value) => /(?:дду|эскроу|договор\s+долевого\s+участия)/i.test(value) },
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
function factExpressed(fact: VerifiedPropertyFact | undefined, text: string): boolean {
  if (!fact) return false;
  if (isVerifiedFactExpressedInText(fact, text)) return true;
  // Accept ordinary thousands separators and decimal comma for numeric facts,
  // while keeping the value tied to the same trusted fact key.
  const raw = String(fact.value).trim();
  if (!/^\d+(?:[.,]\d+)?$/.test(raw)) return false;
  const normalizedValue = raw.replace(/[\s\u00a0]/g, "").replace(",", ".");
  const normalizedText = text.replace(/[\s\u00a0]/g, "").replace(/,/g, ".");
  const expectedNumber = Number(normalizedValue);
  if (!Number.isFinite(expectedNumber)) return false;
  return [...normalizedText.matchAll(/(?<!\d)\d+(?:\.\d+)?(?!\d)/gu)]
    .some(([token]) => Number(token) === expectedNumber);
}
function complexNameRepeatedInDescription(fact: VerifiedPropertyFact | undefined, description: string): boolean {
  if (!fact) return false;
  const name = String(fact.value).trim().replace(/^жк\s*/iu, "").replace(/[«»"“”]/gu, "").trim();
  if (name.length < 3) return false;
  const escaped = name.replace(/[.*+?^\${}()|[\]\\]/gu, "\\$&");
  return new RegExp("(?<![\\p{L}\\p{N}])" + escaped + "(?![\\p{L}\\p{N}])", "iu").test(description);
}
function priceFactRepeatedInDescription(fact: VerifiedPropertyFact | undefined, description: string): boolean {
  if (!fact) return false;
  const amount = Number(String(fact.value).replace(/[\s\u00a0]/g, "").replace(",", "."));
  if (!Number.isFinite(amount) || amount <= 0) return false;
  const whole = Math.round(amount).toString();
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/gu, "[\\s\\u00a0]");
  const exactCurrency = new RegExp("(?<!\\d)" + grouped + "(?:[,.]\\d{1,2})?\\s*(?:₽|руб(?:\\.|лей|ля)?)(?![\\p{L}])", "iu");
  if (exactCurrency.test(description)) return true;
  if (amount < 1_000_000) return false;
  const millions = (amount / 1_000_000).toFixed(2).replace(/\.?0+$/u, "").replace(".", "[,.]");
  return new RegExp("(?<![\\d])" + millions + "\\s*(?:млн\\.?|миллион[а-яё]*)(?![\\p{L}])", "iu").test(description);
}

function normalizeLeadMagnetCopy(value: string): string {
  return value.toLocaleLowerCase("ru").replace(/[«»„“"'.,:;!?()—–-]/gu, " ").replace(/\s+/gu, " ").trim();
}

function assetTitleMatchesCopy(asset: ReadyLeadMagnet, description: string): boolean {
  const copy = normalizeLeadMagnetCopy(description);
  const title = normalizeLeadMagnetCopy(asset.title);
  return title.length >= 3 && copy.includes(title);
}

function assetValueMatchesCopy(asset: ReadyLeadMagnet, description: string): boolean {
  const copy = normalizeLeadMagnetCopy(description);
  const buyerValue = normalizeLeadMagnetCopy(asset.deliverableSummary ?? "");
  return buyerValue.length >= 8 && copy.includes(buyerValue);
}

export function evaluateNewBuildCopyAcceptance(input: {
  content: ContentVersion;
  facts: readonly VerifiedPropertyFact[];
  asOf?: string;
  buyerBrief?: BuyerBriefInput;
  leadMagnetAssets?: readonly ReadyLeadMagnet[];
  passportVersion?: PropertyPassportVersion;
  brokerPersona?: BrokerPersona;
}): NewBuildCopyAcceptanceReport {
  const { content, facts } = input;
  const asOf = input.asOf ?? new Date().toISOString();
  const description = content.description;
  // The first visible sentence is the hook; later text cannot rescue a weak opener.
  const opening = (description.split(/(?<=[.!?])\s+|\n+/u).map((sentence) => sentence.trim()).find(Boolean) ?? description).slice(0, 200);
  const blockers: string[] = [];
  const questions: string[] = [];
  const required = new Map(REQUIRED_FIELDS.map((field) => {
    const explicitFact = factByAliases(facts, field.keys);
    const checkedPrice = field.id === "priceDate" ? factByAliases(facts, ["priceRubles", "price"]) : undefined;
    const fact = field.id === "priceDate" && checkedPrice?.checkedAt
      ? { ...checkedPrice, value: checkedPrice.checkedAt }
      : explicitFact;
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
  const hasBasicUnitIdentifier = [roomCount, area, floor]
    .some((fact) => factExpressed(fact, opening));
  const baselineOpeningKeys = new Set([
    "developerName", "city", "district", "complex", "complexName", "rooms", "roomCount",
    "areaM2", "floor", "floorsTotal", "price", "priceRubles", "availability", "delivery", "dealScheme",
  ]);
  const distinctiveLotFactInOpening = firstScreenFacts.some((fact) => !baselineOpeningKeys.has(fact.key));
  const openingHasCoreFacts = (hasBasicUnitIdentifier || distinctiveLotFactInOpening) && !/[?？]/u.test(opening);
  const passportVersionApproved = input.passportVersion?.status === "APPROVED";
  const readyAssets = (input.leadMagnetAssets ?? []).filter((asset) =>
    passportVersionApproved &&
    isOperationallyReadyLeadMagnet(asset, asOf) &&
    isLeadMagnetBoundToPassportVersion(asset, input.passportVersion) &&
    ["PRESENTATION", "PAYMENT_CALCULATION", "VIDEO", "FLOOR_PLAN", "NEIGHBORHOOD_GUIDE", "OTHER"].includes(asset.kind));
  // Exactly one valid owner-selected offer must reach the gate. Array order is
  // not an owner decision and must never resolve an ambiguous selection.
  const selectedAsset = input.leadMagnetAssets?.length === 1 && readyAssets.length === 1 ? readyAssets[0] : undefined;
  const multipleSelectedAssets = (input.leadMagnetAssets?.length ?? 0) > 1;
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
  const hookNeedPriority = ["PRIMARY_GOAL", "HARD_REQUIREMENT", "PREFERENCE", "CONCERN"] as const;
  const prioritizedHookItems = hookNeedPriority
    .map((classification) => relevantBriefItems.filter((item) =>
      item.classification === classification &&
      item.evidenceStatus === "GROUNDED" &&
      item.evidenceFactKeys.length > 0,
    ))
    .find((items) => items.length > 0) ?? [];
  const hookRelevantBriefItems = prioritizedHookItems.length > 0 ? prioritizedHookItems : relevantBriefItems;
  const titleFacts = facts.filter((fact) =>
    trusted(fact) && factExpressed(fact, content.title),
  );
  const titleFactKeys = titleFacts.map((fact) => fact.key);
  const baselineTitleFacts = new Set([
    "rooms", "roomCount", "areaM2", "floor", "floorsTotal", "price", "priceRubles",
  ]);
  const buyerRelevantTitleFactKeys = titleFactKeys.filter((key) =>
    !baselineTitleFacts.has(key) &&
    (hookRelevantBriefItems.length === 0 || hookRelevantBriefItems.some((item) =>
      item.evidenceStatus === "GROUNDED" && item.evidenceFactKeys.includes(key))),
  );
  // A buyer-relevant differentiator may be numeric or qualitative. It must
  // match the exact trusted fact; unrelated area/price figures cannot validate it.
  const titleHasDistinctiveProof = titleFacts.some((fact) =>
    buyerRelevantTitleFactKeys.includes(fact.key),
  );
  const painFactInOpening = hookRelevantBriefItems.some((item) =>
    item.evidenceStatus === "GROUNDED" &&
    item.evidenceFactKeys.some((key) => {
      const fact = facts.find((candidate) => candidate.key === key && trusted(candidate));
      return factExpressed(fact, opening);
    }));
  const ctaText = extractCtaSentences(description).join(" ");
  const ctaActionCount = countPrimaryCtaActions(ctaText);
  const ctaExactlyOne = ctaActionCount === 1 && intelligence.quality.cta.isFinal;
  // The passport adapter must pass exactly one valid owner-selected asset.
  // Array order is not a selection mechanism; ambiguity is rejected below.
  const selectedOfferNamed = !!selectedAsset && assetTitleMatchesCopy(selectedAsset, ctaText);
  const selectedOfferValueDescribed = !!selectedAsset && assetValueMatchesCopy(selectedAsset, ctaText);
  const ctaSpecific = selectedOfferNamed &&
    !intelligence.quality.issues.some((issue) => issue.code === "cta_generic");
  const ctaDescribesValue = selectedOfferValueDescribed;
  const ctaStartIndex = ctaText ? description.toLocaleLowerCase("ru").lastIndexOf(ctaText.toLocaleLowerCase("ru")) : -1;
  const brokerParagraphsBeforeCta = ctaStartIndex >= 0
    ? description.slice(0, ctaStartIndex).split(/\n\s*\n/u)
    : [];
  const brokerProfileExpressed = !!input.brokerPersona &&
    brokerParagraphsBeforeCta.some((paragraph) =>
      [input.brokerPersona!.fullName, input.brokerPersona!.role, input.brokerPersona!.responsibility]
        .every((value) => paragraph.toLocaleLowerCase("ru").includes(value.trim().toLocaleLowerCase("ru"))),
    );
  const servicePhrases = SERVICE_TEXT.test(description);
  const phoneSolicitation = PHONE_SOLICITATION.test(description);
  const genericHeading = GENERIC_HEADINGS.test(description);
  const distanceOnlyClaims = [...description.matchAll(WALKING_DISTANCE_ONLY)];
  const deliveryExpressed = factExpressed(delivery, description);
  const dealExpressed = factExpressed(required.get("deal"), description);
  const finishExpressed = factExpressed(required.get("finish"), description);
  const priceExpressed = factExpressed(required.get("price"), description);
  const complexRepeatedInDescription = complexNameRepeatedInDescription(complex, description);
  const priceRepeatedInDescription = priceFactRepeatedInDescription(required.get("price"), description);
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
  const moneyCovered = priceExpressed &&
    (factExpressed(monthlyPaymentFact, description) || selectedAsset?.kind === "PAYMENT_CALCULATION");
  const buyerQuestionCount = [
    deliveryExpressed, dealExpressed, moneyCovered, finishExpressed, locationExpressed,
  ].filter(Boolean).length;
  const descriptionSentences = description.split(/[.!?]+/u).map((sentence) => sentence.trim()).filter(Boolean);
  const practicalUseIndex = descriptionSentences.findIndex((sentence) =>
    /(?:могут\s+(?:спать|готовить|работать|учиться|отдыхать|хранить|проводить)|(?:можно|позволяет|помогает)\s+(?:разделить|отделить|организовать|разместить|хранить|готовить|работать|учиться|отдыхать|проводить)|оста[её]тся\s+(?:общей|семейной|рабочей|личной|отдельной)\s+(?:зоной|комнатой|пространством)|для\s+(?:приготовления|работы|уч[её]бы|отдыха|хранения|совместного времени)|(?:спать|готовить|работать|учиться|отдыхать)\s+(?:в|по|на))/iu.test(sentence),
  );
  // The practical-use sentence itself must express the buyer-relevant fact.
  // Including the previous sentence would let a bare opening hook validate an
  // unrelated explanation that happens to follow it.
  const practicalUseSentence = practicalUseIndex >= 0 ? descriptionSentences[practicalUseIndex] ?? "" : "";
  const buyerTaskFactInPracticalUse = !!practicalUseSentence && relevantBriefItems.some((item) =>
    item.evidenceStatus === "GROUNDED" &&
    item.evidenceFactKeys.some((key) => {
      const supportingFact = facts.find((fact) => fact.key === key && trusted(fact));
      return factExpressed(supportingFact, practicalUseSentence);
    }),
  );
  const strategyMap = content.generator?.strategyMap;
  const buyerHypothesis = strategyMap?.buyerHypothesis;
  const hypothesisSupportingFactKeys = strategyMap?.supportingFactKeys ?? [];
  const hypothesisEvidenceFactKeys = (buyerHypothesis?.evidenceReferences ?? []).filter((key) =>
    facts.some((fact) => fact.key === key && trusted(fact)) &&
    hypothesisSupportingFactKeys.includes(key),
  );
  const buyerHypothesisGrounded = !!buyerHypothesis?.statement.trim() &&
    hypothesisEvidenceFactKeys.some((key) => {
      const supportingFact = facts.find((fact) => fact.key === key && trusted(fact));
      return factExpressed(supportingFact, opening);
    });
  const buyerHypothesisPracticalUseGrounded = !!practicalUseSentence &&
    hypothesisEvidenceFactKeys.some((key) => {
      const supportingFact = facts.find((fact) => fact.key === key && trusted(fact));
      return factExpressed(supportingFact, practicalUseSentence);
    });
  // Buyer Brief is optional enrichment. Its audience context is sufficient when
  // supplied; without it, only a source-linked, fact-expressed strategy hypothesis
  // may support the JTBD diagnostic. A hypothesis is never promoted to a reported need.
  const buyerContextAvailable = !!(content.audience?.trim() || input.buyerBrief?.audienceContext?.trim());
  const explicitBuyerJobAvailable = !!input.buyerBrief?.primaryGoal?.trim();
  const inferredBuyerJobAvailable = !input.buyerBrief && buyerHypothesisGrounded;
  const factIntegrityPass = intelligence.factIntegrity.status === "PASS";

  const checks: NewBuildCopyCheck[] = [
    {
      id: "H1_FIRST_SCREEN",
      criterion: "HOOK",
      passed: openingHasCoreFacts && titleHasDistinctiveProof,
      evidence: [
        "opening_chars:" + opening.length,
        ...(titleHasDistinctiveProof ? ["title_buyer_fact_keys:" + titleFactKeys.join(",")] : []),
        ...firstScreenFacts.map((fact) => "fact:" + fact.key),
        ...(opening.includes("?") ? ["opening_question"] : []),
      ],
      failure: "В заголовке нужно одно конкретное подтверждённое отличие, важное выбранному покупателю. Первый экран должен дать хотя бы один полезный факт о лоте или его отличии; не повторяйте название ЖК, цену и характеристики, которые уже показаны в структурированных полях объявления. Не используйте пустые эпитеты, фальшивую срочность и кликбейт.",
    },
    {
      id: "M1_NO_COMPLEX_DUPLICATION",
      criterion: "COMPLIANCE",
      passed: !complexRepeatedInDescription,
      evidence: complexRepeatedInDescription ? ["complex name is already present in the structured complex field"] : [],
      failure: "Уберите повтор названия ЖК: оно уже отображается в отдельном поле объявления.",
    },
    {
      id: "M2_NO_PRICE_DUPLICATION",
      criterion: "COMPLIANCE",
      passed: !priceRepeatedInDescription,
      evidence: priceRepeatedInDescription ? ["listing price is already present in the structured price field"] : [],
      failure: "Уберите цену из описания: она уже отображается в отдельном поле объявления.",
    },
    {
      id: "H2_SEGMENT_HOOK",
      criterion: "HOOK",
      passed: painFactInOpening,
      evidence: painFactInOpening ? ["buyer-need fact is expressed in the first visible sentence"] : [],
      failure: "В хук не вынесен подтверждённый факт, отвечающий на главную потребность выбранного сегмента.",
    },
    {
      id: "P1_PAIN_MAP",
      criterion: "BUYER_PAIN",
      passed: relevantBriefItems.length >= 3 && buyerQuestionCount >= 3,
      evidence: [...relevantBriefItems.map((item) => item.classification + ":" + item.statement), "buyer_questions_covered:" + buyerQuestionCount + "/5"],
      failure: "Нужно сопоставить минимум три боли/требования покупателя с фактами или вопросами менеджеру.",
    },
    {
      id: "P2_MAIN_PAIN_PROOF",
      criterion: "BUYER_PAIN",
      passed: painFactInOpening,
      evidence: [...relevantBriefItems.filter((item) => item.evidenceStatus === "GROUNDED").flatMap((item) => item.evidenceFactKeys), "buyer_questions_covered:" + buyerQuestionCount + "/5"],
      failure: "Главная боль сегмента не закрыта подтверждённым фактом в первом экране.",
    },
    {
      id: "J1_SEGMENT_AND_JOB",
      criterion: "JTBD",
      passed: (buyerContextAvailable && explicitBuyerJobAvailable) || inferredBuyerJobAvailable,
      evidence: [
        ...(content.audience?.trim() ? ["configured_audience:" + content.audience.trim()] : []),
        ...(input.buyerBrief?.audienceContext?.trim() ? ["buyer_brief_context:" + input.buyerBrief.audienceContext.trim()] : []),
        ...(input.buyerBrief?.primaryGoal?.trim() ? ["buyer_brief_goal:" + input.buyerBrief.primaryGoal.trim()] : []),
        ...(buyerHypothesisGrounded && buyerHypothesis ? [
          "provisional_buyer_hypothesis:" + buyerHypothesis.statement,
          "hypothesis_evidence_facts:" + hypothesisEvidenceFactKeys.join(","),
          "hypothesis_confidence:" + buyerHypothesis.confidence,
        ] : []),
      ],
      failure: "Укажите контекст покупателя и его задачу либо используйте отдельную осторожную гипотезу, связанную с подтверждённым фактом.",
    },
    {
      id: "J2_COPY_ALIGNS_WITH_JOB",
      criterion: "JTBD",
      passed: input.buyerBrief
        ? buyerContextAvailable && explicitBuyerJobAvailable && painFactInOpening && buyerTaskFactInPracticalUse
        : inferredBuyerJobAvailable && buyerHypothesisPracticalUseGrounded,
      evidence: [
        ...(painFactInOpening ? ["opening supports the stated buyer job"] : []),
        ...(buyerTaskFactInPracticalUse ? ["buyer-need fact is expressed in the practical-use explanation"] : []),
        ...(inferredBuyerJobAvailable && buyerHypothesisPracticalUseGrounded
          ? ["provisional buyer hypothesis is linked to a trusted fact expressed in the practical-use explanation"]
          : []),
      ],
      failure: "Текст не связывает задачу покупателя или осторожную гипотезу с практическим объяснением на основе подтверждённого факта.",
    },
    {
      id: "L1_READY_LEAD_MAGNET",
      criterion: "LEAD_MAGNET",
      passed: selectedOfferNamed,
      evidence: selectedOfferNamed ? ["owner_selected_offer_named_in_final_cta:" + selectedAsset?.kind] : ["owner_selected_offer_not_named_in_final_cta"],
      failure: "Если владелец выбрал материал, назовите его точное название и конкретную пользу из настроек в одном финальном CTA. Не подменяйте выбранное предложение презентацией.",
    },
    {
      id: "L2_VALUE_AND_SLA",
      criterion: "LEAD_MAGNET",
      passed: ctaExactlyOne && ctaSpecific && ctaDescribesValue,
      evidence: [...(selectedOfferNamed ? ["owner_selected_offer:" + selectedAsset?.title] : []), ...(selectedOfferValueDescribed ? ["configured_buyer_deliverable_in_final_cta"] : []), ...(ctaExactlyOne ? ["one_primary_action", "final_position"] : [])],
      failure: "Оставьте один финальный CTA в чате Авито: назовите выбранный материал и передайте его настроенную пользу без добавления неподтверждённых обещаний.",
    },
    {
      id: "C1_CLAIMS_AND_LANGUAGE",
      criterion: "COMPLIANCE",
      passed: factIntegrityPass && !phoneSolicitation && !servicePhrases && !genericHeading && distanceOnlyClaims.length === 0 && missingPaymentInputs.length === 0,
      evidence: [
        "fact_integrity:" + intelligence.factIntegrity.status,
        ...intelligence.factIntegrity.issues.map((issue) => issue.code),
        ...(phoneSolicitation ? ["phone_solicitation"] : []),
        ...(servicePhrases ? ["service_phrase"] : []),
        ...(genericHeading ? ["generic_heading"] : []),
        ...(distanceOnlyClaims.length ? ["distance_without_walking_time"] : []),
        ...missingPaymentInputs.map((key) => "missing_payment_input:" + key),
      ],
      failure: "Удалите неподтверждённые claims, телефонные призывы, служебные фразы, шаблонные заголовки и расстояния без времени пешком.",
    },
    {
      id: "C3_PERSONAL_BROKER",
      criterion: "COMPLIANCE",
      passed: !input.brokerPersona || brokerProfileExpressed,
      evidence: input.brokerPersona
        ? (brokerProfileExpressed ? ["configured_broker_identity_role_and_responsibility_present"] : ["configured_broker_profile_not_fully_expressed"])
        : ["no_broker_profile_supplied; identity must not be invented"],
      failure: "Добавьте настроенного персонального брокера: точное имя, роль и указанную владельцем ответственность. Не заменяйте его безличной командой.",
    },
    {
      id: "C2_AVAILABLE_FIELDS_AND_CTA",
      criterion: "COMPLIANCE",
      passed: availableRequiredFieldsExpressed && ctaExactlyOne,
      evidence: [
        ...[...required.entries()].filter(([, fact]) => !!fact).map(([key]) => "available_required:" + key),
        ...(deliveryExpressed ? ["delivery-in-copy"] : []),
        ...(dealExpressed ? ["deal-in-copy"] : []),
        ...(finishExpressed ? ["finish-in-copy"] : []),
        ...(locationExpressed ? ["location-in-copy"] : []),
        ...(ctaExactlyOne ? ["exactly-one-final-cta"] : []),
        ...(ctaExactlyOne ? ["one-final-cta"] : []),
      ],
      failure: "Укажите подтверждённые условия сделки, сроки, отделку и доступные маршруты. Не дублируйте цену и название ЖК, если они уже показаны в структурированных полях объявления; оставьте один конкретный финальный CTA.",
    },
  ];

  if (complexRepeatedInDescription) blockers.push("complex_repeated_in_description");
  if (priceRepeatedInDescription) blockers.push("price_repeated_in_description");
  if (required.get("delivery") && !deliveryExpressed) blockers.push("delivery_missing_from_copy");
  if (required.get("deal") && !dealExpressed) blockers.push("deal_missing_from_copy");
  if (required.get("finish") && !finishExpressed) blockers.push("finish_missing_from_copy");
  if (availableLocationFact && !locationExpressed) blockers.push("walking_location_fact_missing_from_copy");
  if (missingPaymentInputs.length) blockers.push("monthly_payment_missing_required_inputs");
  if (/[?？]/u.test(opening)) blockers.push("rhetorical_question_in_hook");
  if (!hasBasicUnitIdentifier && !distinctiveLotFactInOpening) blockers.push("lot_argument_missing_from_first_screen");
  if (phoneSolicitation) blockers.push("phone_solicitation");
  if (servicePhrases) blockers.push("service_text_in_description");
  if (genericHeading) blockers.push("generic_section_heading");
  if (!titleHasDistinctiveProof) blockers.push("title_missing_buyer_relevant_distinction");
  if (!ctaExactlyOne) blockers.push("cta_count_must_equal_one");
  if (input.passportVersion && !passportVersionApproved) {
    blockers.push("passport_version_not_approved");
  }
  if (multipleSelectedAssets) {
    blockers.push("multiple_owner_selected_lead_magnets");
  } else if (!selectedAsset) {
    blockers.push("owner_selected_lead_magnet_missing");
  } else if (!selectedOfferNamed) {
    blockers.push("owner_selected_lead_magnet_missing_or_not_named");
  } else if (!selectedOfferValueDescribed) {
    blockers.push("owner_selected_lead_magnet_value_missing");
  }
  if (selectedAsset && !ctaSpecific) blockers.push("cta_not_specific");
  if (input.brokerPersona && !brokerProfileExpressed) blockers.push("configured_broker_profile_missing_from_copy");
  // Only the single owner-selected asset may satisfy the CTA contract.
  if (distanceOnlyClaims.length) blockers.push("distance_without_walking_time");
  if (!factIntegrityPass) blockers.push("fact_integrity_not_pass");

  const criteria: NewBuildCopyAcceptanceReport["criteria"] = ([
    "HOOK", "BUYER_PAIN", "JTBD", "LEAD_MAGNET", "COMPLIANCE",
  ] as const).map((key) => ({
    key,
    score: Math.min(2, checks.filter((check) => check.criterion === key && check.passed).length),
    maximumScore: 2,
  }));
  const score = criteria.reduce((total, criterion) => total + criterion.score, 0);
  const noZeroCriterion = criteria.every((criterion) => criterion.score > 0);
  const status = score >= 9 && noZeroCriterion && blockers.length === 0 ? "READY" :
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
