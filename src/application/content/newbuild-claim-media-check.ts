import type { PhotoAssessment } from "../media/photo-intelligence.js";
import type { NewBuildFact, NewBuildIntakeProfile, NewBuildMediaItem } from "./newbuild-intake.js";

export type ClaimMediaStatus =
  | "VISUAL_CANDIDATE"
  | "VISUALIZATION_ONLY"
  | "MEDIA_NOT_ASSESSED"
  | "RIGHTS_REVIEW"
  | "HUMAN_REVIEW"
  | "NO_MATCHING_MEDIA"
  | "SCOPE_MISMATCH"
  | "DOCUMENT_EVIDENCE_REQUIRED"
  | "FACT_NOT_IN_PROFILE"
  | "UNVERIFIED_FACT"
  | "AMBIGUOUS_FACT";

export interface NewBuildClaimMediaCheck {
  claim: string;
  factKey: string;
  factValue: string;
  factScope?: "LOT" | "BUILDING" | "COMPLEX";
  status: ClaimMediaStatus;
  candidateMediaIds: string[];
  explanation: string;
  limitation: string;
  humanReviewRequired: true;
}

interface VisualRule {
  kinds: readonly NewBuildMediaItem["kind"][];
  limitation: string;
}

const VISUAL_RULES: Record<string, VisualRule> = {
  rooms: { kinds: ["UNIT_PLAN"], limitation: "План помогает сверить конфигурацию, но число комнат должно подтверждаться документами объекта." },
  areaM2: { kinds: ["UNIT_PLAN"], limitation: "Изображение плана само по себе не подтверждает точную площадь." },
  kitchenAreaM2: { kinds: ["UNIT_PLAN"], limitation: "Изображение плана само по себе не подтверждает точную площадь кухни." },
  layout: { kinds: ["UNIT_PLAN"], limitation: "План — визуальный материал для проверки; соответствие конкретной квартире проверяет оператор." },
  balcony: { kinds: ["UNIT_PLAN", "REAL_VIEW"], limitation: "Изображение может помочь проверить наличие/расположение, но не заменяет план или документы." },
  loggia: { kinds: ["UNIT_PLAN", "REAL_VIEW"], limitation: "Изображение может помочь проверить наличие/расположение, но не заменяет план или документы." },
  finish: { kinds: ["REAL_INTERIOR", "SHOWROOM", "VISUALIZATION"], limitation: "Реальный интерьер должен относиться к этому лоту; шоурум и рендер не подтверждают фактическую отделку квартиры." },
  renovation: { kinds: ["REAL_INTERIOR", "SHOWROOM", "VISUALIZATION"], limitation: "Реальный интерьер должен относиться к этому лоту; шоурум и рендер не подтверждают состояние квартиры." },
  condition: { kinds: ["REAL_INTERIOR", "SHOWROOM", "VISUALIZATION"], limitation: "Состояние оценивается оператором по актуальному материалу; фото не подтверждает скрытые характеристики." },
  view: { kinds: ["REAL_VIEW", "VISUALIZATION"], limitation: "Нужно подтвердить, что кадр снят именно из указанного лота и актуален." },
  courtyard: { kinds: ["REAL_COURTYARD", "VISUALIZATION"], limitation: "Рендер или генплан показывают проект, а не фактическое состояние двора." },
  yard: { kinds: ["REAL_COURTYARD", "VISUALIZATION"], limitation: "Рендер или генплан показывают проект, а не фактическое состояние двора." },
  facade: { kinds: ["REAL_FACADE", "VISUALIZATION"], limitation: "Кадр должен относиться к указанному корпусу и актуальному состоянию." },
  building: { kinds: ["REAL_FACADE", "VISUALIZATION"], limitation: "Кадр должен относиться к указанному корпусу и актуальному состоянию." },
  lobby: { kinds: ["REAL_LOBBY", "VISUALIZATION"], limitation: "Шоурум или визуализация не подтверждают готовый вид общего пространства." },
  entrance: { kinds: ["REAL_LOBBY", "VISUALIZATION"], limitation: "Шоурум или визуализация не подтверждают готовый вид общего пространства." },
  parking: { kinds: ["MASTER_PLAN", "INFOGRAPHIC"], limitation: "Изображение не подтверждает право, наличие свободных мест или условия приобретения парковки." },
  transport: { kinds: ["LOCATION", "INFOGRAPHIC"], limitation: "Карта помогает проверить расположение, но время в пути и доступность требуют отдельного источника." },
  metro: { kinds: ["LOCATION", "INFOGRAPHIC"], limitation: "Карта помогает проверить расположение, но время в пути и доступность требуют отдельного источника." },
  school: { kinds: ["LOCATION", "INFOGRAPHIC"], limitation: "Карта не подтверждает режим работы, доступность мест или время пути." },
  kindergarten: { kinds: ["LOCATION", "INFOGRAPHIC"], limitation: "Карта не подтверждает режим работы, доступность мест или время пути." },
  park: { kinds: ["LOCATION", "INFOGRAPHIC"], limitation: "Карта не подтверждает доступность или время пути." },
  infrastructure: { kinds: ["LOCATION", "INFOGRAPHIC"], limitation: "Карта не подтверждает режим работы или доступность объектов." },
  location: { kinds: ["LOCATION", "INFOGRAPHIC"], limitation: "Карта помогает сверить географию, но не подтверждает расстояние или время пути." },
  constructionProgress: { kinds: ["CONSTRUCTION_PROGRESS", "REAL_FACADE"], limitation: "Снимок подтверждает только видимое состояние на дату съёмки; сверяйте дату и корпус." },
};

const DOCUMENT_ONLY_KEYS = new Set([
  "price", "priceRubles", "floor", "floorsTotal", "deadline", "handoverDate",
  "constructionDeadline", "paymentTerms", "mortgage", "subsidy", "ownership",
  "contractType", "legalStatus", "commissioningDate",
]);

function parseClaim(claim: string): { key: string; value: string } | undefined {
  const separator = claim.indexOf("=");
  if (separator <= 0) return undefined;
  return { key: claim.slice(0, separator).trim(), value: claim.slice(separator + 1).trim() };
}

function visualRuleFor(fact: NewBuildFact): VisualRule | undefined {
  const exact = VISUAL_RULES[fact.key];
  if (exact) return exact;
  const value = String(fact.value).toLocaleLowerCase("ru").replace(/ё/g, "е");
  if (/(?:двор|территори)/i.test(value)) return VISUAL_RULES.courtyard;
  if (/парковк/i.test(value)) return VISUAL_RULES.parking;
  if (/(?:фасад|корпус|здани)/i.test(value)) return VISUAL_RULES.facade;
  if (/(?:лобби|входн|входная групп)/i.test(value)) return VISUAL_RULES.lobby;
  if (/(?:вид из окна|панорам|вид на)/i.test(value)) return VISUAL_RULES.view;
  if (/(?:транспорт|метро|остановк|школ|детск.*сад|парк|инфраструктур|локац)/i.test(value)) return VISUAL_RULES.location;
  if (/(?:отделк|ремонт|состояни|интерьер)/i.test(value)) return VISUAL_RULES.finish;
  if (/(?:планиров|комнат|площад|кухн|балкон|лоджи)/i.test(value)) return VISUAL_RULES.layout;
  if (/(?:ход строительств|готовност|этап строительств)/i.test(value)) return VISUAL_RULES.constructionProgress;
  return undefined;
}

function claimFacts(profile: NewBuildIntakeProfile, selectedLotId?: string): NewBuildFact[] {
  const selectedLots = profile.listingScope === "COMPLEX_CARD"
    ? []
    : profile.lots.filter((lot) => profile.listingScope !== "MULTI_LOT_SERIES" || lot.id === selectedLotId);
  const lotFacts = selectedLots.flatMap((lot) => lot.facts);
  const buildingIds = new Set(selectedLots.map((lot) => lot.buildingId).filter((id): id is string => !!id));
  const buildingFacts = (profile.buildingFacts ?? [])
    .filter((building) => buildingIds.has(building.buildingId))
    .flatMap((building) => building.facts);
  return [...lotFacts, ...buildingFacts, ...profile.complexFacts];
}

function mediaMatchesScope(media: NewBuildMediaItem, fact: NewBuildFact, selectedLotId?: string): boolean {
  if (fact.scope === "LOT") return media.subjectScope === "LOT" && media.lotId === selectedLotId;
  if (fact.scope === "BUILDING") return media.subjectScope === "BUILDING" && media.buildingId === fact.buildingId;
  if (["transport", "metro", "school", "kindergarten", "park", "infrastructure", "location"].includes(fact.key)) {
    return media.subjectScope === "LOCATION" || media.subjectScope === "COMPLEX";
  }
  return media.subjectScope === "COMPLEX";
}

export function checkNewBuildClaimMedia(
  profile: NewBuildIntakeProfile,
  assessments: readonly PhotoAssessment[],
  claims: readonly string[],
  selectedLotId?: string,
): NewBuildClaimMediaCheck[] {
  const facts = claimFacts(profile, selectedLotId);
  const assessmentIds = new Set(assessments.map((item) => item.photoId));
  return [...new Set(claims)].map((claim) => {
    const parsed = parseClaim(claim);
    if (!parsed) return {
      claim, factKey: "", factValue: "", status: "FACT_NOT_IN_PROFILE" as const,
      candidateMediaIds: [], explanation: "Формат утверждения не связан с ключом факта в паспорте.",
      limitation: "Сначала сопоставьте утверждение с конкретным подтверждённым фактом.", humanReviewRequired: true as const,
    };
    const exactMatches = facts.filter((fact) => fact.key === parsed.key && String(fact.value).trim() === parsed.value);
    const matches = exactMatches.length ? exactMatches : facts.filter((fact) =>
      String(fact.value).trim() === parsed.value || (fact.key + ": " + String(fact.value).trim()) === parsed.value,
    );
    if (matches.length === 0) return {
      claim, factKey: parsed.key, factValue: parsed.value, status: "FACT_NOT_IN_PROFILE" as const,
      candidateMediaIds: [], explanation: "Утверждение не найдено среди фактов выбранного лота и ЖК.",
      limitation: "Не используйте это утверждение до проверки паспорта объекта.", humanReviewRequired: true as const,
    };
    if (matches.length > 1) return {
      claim, factKey: parsed.key, factValue: parsed.value, status: "AMBIGUOUS_FACT" as const,
      candidateMediaIds: [], explanation: "Одинаковый ключ и значение встречаются в нескольких областях фактов.",
      limitation: "Уточните область факта; не переносите его между квартирой и ЖК.", humanReviewRequired: true as const,
    };
    const fact = matches[0]!;
    if (!fact.verified) return {
      claim, factKey: fact.key, factValue: String(fact.value), factScope: fact.scope,
      status: "UNVERIFIED_FACT" as const, candidateMediaIds: [],
      explanation: "Факт не подтверждён и не должен считаться установленным утверждением.",
      limitation: "Фото не заменяет подтверждение источника факта.", humanReviewRequired: true as const,
    };
    const rule = visualRuleFor(fact);
    if (!rule) return {
      claim, factKey: fact.key, factValue: String(fact.value), factScope: fact.scope,
      status: DOCUMENT_ONLY_KEYS.has(fact.key) ? "DOCUMENT_EVIDENCE_REQUIRED" as const : "DOCUMENT_EVIDENCE_REQUIRED" as const,
      candidateMediaIds: [],
      explanation: "Для этого типа утверждения визуальное сопоставление не является надёжным способом проверки.",
      limitation: DOCUMENT_ONLY_KEYS.has(fact.key)
        ? "Проверьте договор, проектную декларацию, официальный документ или иной первичный источник."
        : "Для неизвестного типа факта не назначается визуальное доказательство автоматически.",
      humanReviewRequired: true as const,
    };
    const sameKind = profile.media.filter((item) => rule.kinds.includes(item.kind));
    const scoped = sameKind.filter((item) => mediaMatchesScope(item, fact, selectedLotId));
    if (scoped.length === 0) return {
      claim, factKey: fact.key, factValue: String(fact.value), factScope: fact.scope,
      status: sameKind.length ? "SCOPE_MISMATCH" as const : "NO_MATCHING_MEDIA" as const,
      candidateMediaIds: [],
      explanation: sameKind.length
        ? "Материал подходящего типа есть, но он относится к другой квартире или области объекта."
        : "В загруженных материалах нет подходящего визуального типа.",
      limitation: rule.limitation, humanReviewRequired: true as const,
    };
    const usable = scoped.filter((item) => item.rights === "CONFIRMED" && !item.isVisualization && item.kind !== "SHOWROOM");
    const ids = scoped.map((item) => item.id);
    if (scoped.every((item) => item.rights !== "CONFIRMED")) return {
      claim, factKey: fact.key, factValue: String(fact.value), factScope: fact.scope,
      status: "RIGHTS_REVIEW" as const, candidateMediaIds: ids,
      explanation: "Подходящие материалы найдены, но права на них не подтверждены.",
      limitation: rule.limitation, humanReviewRequired: true as const,
    };
    if (usable.length === 0) return {
      claim, factKey: fact.key, factValue: String(fact.value), factScope: fact.scope,
      status: "VISUALIZATION_ONLY" as const, candidateMediaIds: ids,
      explanation: "Найдены только визуализации, шоурум или другие концептуальные материалы.",
      limitation: rule.limitation, humanReviewRequired: true as const,
    };
    if (usable.every((item) => !assessmentIds.has(item.id))) return {
      claim, factKey: fact.key, factValue: String(fact.value), factScope: fact.scope,
      status: "MEDIA_NOT_ASSESSED" as const, candidateMediaIds: usable.map((item) => item.id),
      explanation: "Материал подходящего типа и области есть, но анализ изображения отсутствует.",
      limitation: rule.limitation, humanReviewRequired: true as const,
    };
    const flagged = assessments.filter((assessment) => usable.some((item) => item.id === assessment.photoId))
      .some((assessment) => assessment.issues.length > 0);
    return {
      claim, factKey: fact.key, factValue: String(fact.value), factScope: fact.scope,
      status: flagged ? "HUMAN_REVIEW" as const : "VISUAL_CANDIDATE" as const,
      candidateMediaIds: usable.filter((item) => assessmentIds.has(item.id)).map((item) => item.id),
      explanation: flagged
        ? "Материал сопоставлен по типу и области, но анализ выявил замечания — нужна проверка оператором."
        : "Найден оценённый материал подходящего типа и области; это кандидат для визуальной сверки, не доказательство факта.",
      limitation: rule.limitation, humanReviewRequired: true as const,
    };
  });
}
