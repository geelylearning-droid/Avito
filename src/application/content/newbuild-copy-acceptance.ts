import type { ContentVersion } from "../../domain/model.js";
import type { VerifiedPropertyFact } from "./content-engine.js";
import {
  analyzeDescriptionIntelligence,
  type BuyerBriefInput,
  type ReadyLeadMagnet,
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
export interface EditorialDiagnosis {
  strongestElement: string;
  weakestElement: string;
  nextEdit: string;
  basis: string[];
}
export interface NewBuildCopyAcceptanceReport {
  editorialDiagnosis: EditorialDiagnosis;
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
const SERVICE_TEXT = /(?:тестов[а-яё]*|перед\s+публикацией|необходимо\s+подтвердить|уточнить\s+у\s+менеджера|проверить\s+перед\s+публикацией|для\s+внутреннего\s+использования|\bTODO\b|\[[^\]]+\])/i;
const GENERIC_HEADINGS = /(?:^|\n)\s*(?:о\s+квартире|о\s+жилом\s+комплексе)\s*(?:\n|$)/i;
const CTA_ACTION = /(?:^|[^а-яё])(?:напиш[а-яё]*|позвон[а-яё]*|набер[а-яё]*|свяж[а-яё]*|зада[а-яё]*\s+вопрос|запиш[а-яё]*|приходите|получ[а-яё]*|уточн[а-яё]*|спрос[а-яё]*)(?=$|[^а-яё])/gi;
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
  return normalizedText.includes(normalizedValue);
}
function assetMatchesCopy(asset: ReadyLeadMagnet, description: string): boolean {
  const text = description.toLocaleLowerCase("ru");
  if (asset.kind === "PRESENTATION") return /презентац/i.test(text);
  if (asset.kind === "PAYMENT_CALCULATION") return /расч[её]т[^.!?\n]{0,40}(?:платеж|платёж)|расч[её]т платеж/i.test(text);
  if (asset.kind === "VIDEO") return /видео(?:обзор|показ|тур)?/i.test(text);
  return false;
}

export function evaluateNewBuildCopyAcceptance(input: {
  content: ContentVersion;
  facts: readonly VerifiedPropertyFact[];
  asOf?: string;
  buyerBrief?: BuyerBriefInput;
  leadMagnetAssets?: readonly ReadyLeadMagnet[];
}): NewBuildCopyAcceptanceReport {
  const { content, facts } = input;
  const asOf = input.asOf ?? new Date().toISOString();
  const description = content.description;
  const opening = description.slice(0, 200);
  const blockers: string[] = [];
  const questions: string[] = [];
  const required = new Map(REQUIRED_FIELDS.map((field) => {
    const fact = factByAliases(facts, field.keys);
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
  const coreParametersInOpening = [roomCount, area, floor]
    .filter((fact) => factExpressed(fact, opening)).length;
  const openingHasCoreFacts = factExpressed(complex, opening) &&
    coreParametersInOpening >= 2 && !/[?？]/u.test(opening);
  const readyAssets = (input.leadMagnetAssets ?? []).filter((asset) =>
    asset.ready && asset.approved && asset.deliverable &&
    !!asset.deliverySla?.trim() && !!asset.deliverableSummary?.trim() &&
    ["PRESENTATION", "PAYMENT_CALCULATION", "VIDEO"].includes(asset.kind));
  const selectedAsset = readyAssets.find((asset) => assetMatchesCopy(asset, description));
  // The SLA is verified against the configured lead-magnet asset below. Exclude
  // this operational promise from property-fact numeric matching so e.g. "15
  // minutes" is not mistaken for an unverified walking-time claim.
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
  const painFactInOpening = relevantBriefItems.some((item) =>
    item.evidenceStatus === "GROUNDED" &&
    item.evidenceFactKeys.some((key) => {
      const fact = facts.find((candidate) => candidate.key === key && trusted(candidate));
      return factExpressed(fact, opening);
    }));
  const ctaActions = description.match(CTA_ACTION) ?? [];
  const ctaExactlyOne = ctaActions.length === 1 && intelligence.quality.cta.isFinal;
  const slaInCopy = !!selectedAsset?.deliverySla &&
    description.toLocaleLowerCase("ru").includes(selectedAsset.deliverySla.toLocaleLowerCase("ru"));
  const ctaDescribesValue = !!selectedAsset?.deliverableSummary &&
    description.toLocaleLowerCase("ru").includes(selectedAsset.deliverableSummary.toLocaleLowerCase("ru"));
  const servicePhrases = SERVICE_TEXT.test(description);
  const phoneSolicitation = PHONE_SOLICITATION.test(description);
  const genericHeading = GENERIC_HEADINGS.test(description);
  const distanceOnlyClaims = [...description.matchAll(WALKING_DISTANCE_ONLY)];
  const deliveryExpressed = factExpressed(delivery, description);
  const dealExpressed = factExpressed(required.get("deal"), description);
  const finishExpressed = factExpressed(required.get("finish"), description);
  const priceExpressed = factExpressed(required.get("price"), description);
  const locationExpressed = ["school", "kindergarten", "stop"]
    .some((key) => factExpressed(required.get(key), description));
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
  const fitSentence = description.split(/[.!?]+/u).find((sentence) =>
    /(?:подойд[её]т|для\\s+(?:пары|тех|семьи|покупателя))/iu.test(sentence),
  );
  const fitSentenceGrounded = !!fitSentence && facts.some((fact) =>
    trusted(fact) && factExpressed(fact, fitSentence),
  );
  const factIntegrityPass = intelligence.factIntegrity.status === "PASS";

  const checks: NewBuildCopyCheck[] = [
    {
      id: "H1_FIRST_SCREEN",
      criterion: "HOOK",
      passed: openingHasCoreFacts,
      evidence: [
        "opening_chars:" + opening.length,
        ...firstScreenFacts.map((fact) => "fact:" + fact.key),
        ...(opening.includes("?") ? ["opening_question"] : []),
      ],
      failure: "В первых 200 знаках укажите ЖК и минимум два из трёх параметров: комнатность, площадь, этаж. Сильнейший аргумент для сегмента проверяется отдельно; не начинайте с вопроса.",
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
      passed: !!content.audience?.trim() && !!input.buyerBrief?.audienceContext?.trim() && !!input.buyerBrief?.primaryGoal?.trim(),
      evidence: [content.audience, input.buyerBrief?.audienceContext, input.buyerBrief?.primaryGoal].filter((value): value is string => !!value?.trim()),
      failure: "Укажите один сегмент, контекст покупателя и основную задачу покупки (JTBD).",
    },
    {
      id: "J2_COPY_ALIGNS_WITH_JOB",
      criterion: "JTBD",
      passed: !!content.audience?.trim() && !!input.buyerBrief?.primaryGoal?.trim() && painFactInOpening && fitSentenceGrounded,
      evidence: [...(painFactInOpening ? ["opening supports the stated buyer job"] : []), ...(fitSentenceGrounded ? ["fact-grounded for-whom sentence"] : [])],
      failure: "Текст не связывает выбранный сценарий с главным подтверждённым аргументом.",
    },
    {
      id: "L1_READY_LEAD_MAGNET",
      criterion: "LEAD_MAGNET",
      passed: !!selectedAsset,
      evidence: selectedAsset ? [selectedAsset.kind, selectedAsset.title] : [],
      failure: "Нет одного готового, одобренного и реально доставляемого лид-магнита из меню: презентация, расчёт платежа или видеопоказ.",
    },
    {
      id: "L2_VALUE_AND_SLA",
      criterion: "LEAD_MAGNET",
      passed: !!selectedAsset && ctaDescribesValue && slaInCopy && ctaExactlyOne,
      evidence: selectedAsset ? [selectedAsset.deliverableSummary ?? "", selectedAsset.deliverySla ?? ""] : [],
      failure: "Единственный CTA должен назвать пользу/состав материала и подтверждённый срок его предоставления.",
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
      id: "C2_MANDATORY_FIELDS_AND_CTA",
      criterion: "COMPLIANCE",
      passed: blockers.length === 0 && deliveryExpressed && dealExpressed && finishExpressed && priceExpressed && locationExpressed && ctaExactlyOne,
      evidence: [
        ...[...required.entries()].filter(([, fact]) => !!fact).map(([key]) => "mandatory:" + key),
        ...(deliveryExpressed ? ["delivery-in-copy"] : []),
        ...(dealExpressed ? ["deal-in-copy"] : []),
        ...(finishExpressed ? ["finish-in-copy"] : []),
        ...(priceExpressed ? ["price-in-copy"] : []),
        ...(locationExpressed ? ["location-in-copy"] : []),
        ...(ctaExactlyOne ? ["exactly-one-final-cta"] : []),
      ],
      failure: "Проверьте обязательные поля новостройки, наличие срока сдачи в тексте и ровно одного CTA.",
    },
  ];

  if (!deliveryExpressed) blockers.push("delivery_missing_from_copy");
  if (!dealExpressed) blockers.push("deal_missing_from_copy");
  if (!finishExpressed) blockers.push("finish_missing_from_copy");
  if (!priceExpressed) blockers.push("price_missing_from_copy");
  if (!locationExpressed) blockers.push("walking_location_fact_missing_from_copy");
  if (missingPaymentInputs.length) blockers.push("monthly_payment_missing_required_inputs");
  if (/[?？]/u.test(opening)) blockers.push("rhetorical_question_in_hook");
  if (coreParametersInOpening < 2) blockers.push("fewer_than_two_core_parameters_in_first_200_chars");
  if (!complex || !factExpressed(complex, opening)) blockers.push("complex_missing_from_first_screen");
  if (phoneSolicitation) blockers.push("phone_solicitation");
  if (servicePhrases) blockers.push("service_text_in_description");
  if (genericHeading) blockers.push("generic_section_heading");
  if (ctaActions.length !== 1) blockers.push("cta_count_must_equal_one");
  if (!selectedAsset) blockers.push("ready_lead_magnet_missing");
  if (selectedAsset && (!ctaDescribesValue || !slaInCopy)) blockers.push("lead_magnet_value_or_sla_missing");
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
  const status = score >= 9 && noZeroCriterion && blockers.length === 0 ? "READY" :
    questions.length > 0 ? "NEEDS_DATA" : "NOT_READY";
  const priority = [
    "H2_SEGMENT_HOOK", "H1_FIRST_SCREEN", "P2_MAIN_PAIN_PROOF", "P1_PAIN_MAP",
    "J2_COPY_ALIGNS_WITH_JOB", "J1_SEGMENT_AND_JOB", "L2_VALUE_AND_SLA",
    "L1_READY_LEAD_MAGNET", "C1_CLAIMS_AND_LANGUAGE", "C2_MANDATORY_FIELDS_AND_CTA",
  ];
  const failedChecks = priority
    .map((id) => checks.find((check) => check.id === id))
    .filter((check): check is NewBuildCopyCheck => !!check && !check.passed);
  const passedChecks = checks.filter((check) => check.passed);
  const strongestCheck = passedChecks[0];
  const weakestCheck = failedChecks[0];
  const editorialDiagnosis: EditorialDiagnosis = {
    strongestElement: strongestCheck
      ? strongestCheck.criterion + ": " + (strongestCheck.evidence[0] ?? "проверка пройдена")
      : "Пока нет критерия с подтверждённым положительным результатом.",
    weakestElement: weakestCheck
      ? weakestCheck.criterion + ": " + weakestCheck.failure
      : "По текущим проверкам явного слабого места не выявлено.",
    nextEdit: weakestCheck
      ? weakestCheck.failure ?? "Исправьте отмеченную проверку."
      : "Не требуется при текущем наборе проверок; сохраните фактическую точность и перечитайте текст как покупатель.",
    basis: [
      ...(strongestCheck ? ["strongest:" + strongestCheck.id] : []),
      ...(weakestCheck ? ["weakest:" + weakestCheck.id] : []),
      ...blockers.map((blocker) => "hard-blocker:" + blocker),
    ],
  };
  return {
    editorialDiagnosis,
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
