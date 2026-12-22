import type { PropertyPassportDraft, PassportFactObservation, PassportSource } from "../../domain/property-passport.js";

export type MarketingCharacteristicCategory =
  | "PRODUCT_CONCEPT" | "ARCHITECTURE" | "COURTYARD" | "RESIDENTIAL_PRODUCT"
  | "PARKING" | "ON_SITE_INFRASTRUCTURE" | "GREEN_SPACE" | "EDUCATION"
  | "HEALTHCARE" | "RETAIL" | "TRANSPORT" | "OTHER";
export type BuyerUseCase =
  | "FAMILY_WITH_CHILDREN" | "ACTIVE_LIFESTYLE" | "DAILY_CONVENIENCE"
  | "CAR_OWNER" | "COMMUTER" | "MOVE_IN_READY" | "PRIVACY_AND_COMFORT";

export interface NearbyDestinationInput {
  id: string;
  name: string;
  category: "PARK" | "SQUARE" | "SCHOOL" | "KINDERGARTEN" | "HEALTHCARE" | "PHARMACY" | "GROCERY" | "SHOPPING" | "PUBLIC_TRANSPORT" | "SPORTS" | "CULTURE" | "OTHER";
  /** Distance along a pedestrian route, not a straight-line radius. */
  walkingDistanceMeters?: number;
  walkingMinutes?: number;
  routeBasis: "OWNER_SUPPLIED" | "PEDESTRIAN_ROUTE";
  sourceFactIds?: readonly string[];
}
export interface MarketingCharacteristic {
  id: string;
  factKey: string;
  value: string | number | boolean;
  category: MarketingCharacteristicCategory;
  scope: "COMPLEX" | "BUILDING" | "LOT";
  subjectId: string;
  sourceFactId: string;
  sourceId: string;
  evidenceId: string;
  sourceTitle: string;
}
export interface BuyerAdvantage {
  id: string;
  title: string;
  explanation: string;
  buyerRelevance: string;
  useCases: readonly BuyerUseCase[];
  supportingCharacteristicIds: readonly string[];
  supportingFactIds?: readonly string[];
  strength: "DIRECT" | "CONTEXTUAL";
}
export interface BuyerPositioning {
  id: string;
  audience: BuyerUseCase;
  title: string;
  valueProposition: string;
  supportingAdvantageIds: readonly string[];
  limitations: readonly string[];
}
export interface MarketingHook {
  id: string;
  audience: BuyerUseCase;
  statement: string;
  supportingAdvantageIds: readonly string[];
  supportingFactIds: readonly string[];
  qualification: string;
}
export interface BuyerInsightHypothesis {
  id: string;
  audience: BuyerUseCase;
  /** Buyer situation and selection logic inferred from relevant product facts, not observed market research. */
  icpHypothesis: string;
  jtbdHypothesis: string;
  painHypotheses: readonly string[];
  objectionHypotheses: readonly string[];
  /** Evidence-linked, fact-bounded copy angles; these are not performance claims. */
  marketingHooks: readonly string[];
  supportingAdvantageIds: readonly string[];
  supportingFactIds: readonly string[];
  qualification: string;
}
export interface ComplexMarketingProfile {
  passportId: string;
  passportVersion: number;
  complexId: string;
  complexName: string;
  city: string;
  productSummary: string;
  characteristics: readonly MarketingCharacteristic[];
  advantages: readonly BuyerAdvantage[];
  nearbyDestinations: readonly NearbyDestinationInput[];
  positioning: readonly BuyerPositioning[];
  buyerInsights: readonly BuyerInsightHypothesis[];
  marketingHooks: readonly MarketingHook[];
  uspHypotheses: readonly {
    id: string;
    audience: BuyerUseCase;
    statement: string;
    supportingAdvantageIds: readonly string[];
    qualification: string;
  }[];
  diagnostics: readonly { code: string; message: string }[];
}
export interface BuildComplexMarketingProfileOptions {
  nearbyDestinations?: readonly NearbyDestinationInput[];
  /** Reference time for map-provider observation freshness; defaults to now. */
  asOf?: string;
  /** Version of the immutable passport snapshot used to build this profile. */
  passportVersion?: number;
}

const valueOf = (fact: PassportFactObservation): string | number | boolean | undefined =>
  fact.normalizedValue ?? fact.rawValue ?? undefined;
const usableFact = (fact: PassportFactObservation): boolean =>
  valueOf(fact) !== undefined && valueOf(fact) !== null &&
  fact.status !== "REJECTED" && fact.status !== "UNKNOWN" &&
  fact.status !== "CONFLICTED" && fact.status !== "STALE";
const asText = (value: string | number | boolean): string =>
  typeof value === "string" ? value.trim() : String(value);

function categoryFor(key: string): MarketingCharacteristicCategory {
  const value = key.toLowerCase();
  if (/parking|паркинг/.test(value)) return "PARKING";
  if (/park|square|green|garden|парк|сквер|набережн|зелён|зелен/.test(value)) return "GREEN_SPACE";
  if (/courtyard|yard|двор|благоустройств/.test(value)) return "COURTYARD";
  if (/architecture|facade|архитектур|фасад|входн/.test(value)) return "ARCHITECTURE";
  if (/school|kindergarten|education|школ|детсад|детск.*сад/.test(value)) return "EDUCATION";
  if (/hospital|clinic|health|поликлиник|больниц|медицин/.test(value)) return "HEALTHCARE";
  if (/transport|stop|metro|station|транспорт|останов|метро/.test(value)) return "TRANSPORT";
  if (/shop|retail|grocery|магазин|торгов/.test(value)) return "RETAIL";
  if (/amenity|infrastructure|commercial|инфраструктур|коммерческ/.test(value)) return "ON_SITE_INFRASTRUCTURE";
  if (/concept|class|position|концепц|класс|позиционир/.test(value)) return "PRODUCT_CONCEPT";
  if (/lot\.|building\.|finish|layout|area|floor|elevator|engineering|отделк|планиров|площад|этаж|инженер/.test(value)) return "RESIDENTIAL_PRODUCT";
  return "OTHER";
}

function isExplicitlyNegative(value: string | number | boolean): boolean {
  if (value === false) return true;
  if (typeof value !== "string") return false;
  return /(?:^|[^\p{L}\p{N}])(?:нет|отсутств[а-яё]*|не\s+предусмотрен(?:о|а|ы)?|не\s+имеется|не\s+будет|not available|unavailable)(?=$|[^\p{L}\p{N}])/iu.test(value.trim());
}

function hasPositiveValue(value: string | number | boolean): boolean {
  if (isExplicitlyNegative(value)) return false;
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) && value > 0;
  const text = value.trim();
  if (!text || /^(?:false|no|0)$/i.test(text)) return false;
  const numeric = text.match(/^\s*(\d+(?:[.,]\d+)?)/);
  return numeric ? Number(numeric[1]!.replace(",", ".")) > 0 : true;
}

function deriveAdvantage(characteristic: MarketingCharacteristic): Omit<BuyerAdvantage, "id" | "supportingCharacteristicIds" | "supportingFactIds"> | undefined {
  const key = characteristic.factKey.toLowerCase();
  const value = asText(characteristic.value).toLowerCase();
  if (isExplicitlyNegative(characteristic.value)) return undefined;
  if (/bedroom_area|bedroomaream2/.test(key) && hasPositiveValue(characteristic.value)) {
    const area = typeof characteristic.value === "number" ? `${characteristic.value} м²` : asText(characteristic.value);
    return {
      title: "Отдельная спальня с указанной площадью",
      explanation: `Площадь отдельной спальни указана как ${area}.`,
      buyerRelevance: "Помогает оценить размер приватной комнаты; размещение конкретной мебели следует сверять с планировкой.",
      useCases: ["FAMILY_WITH_CHILDREN", "PRIVACY_AND_COMFORT"], strength: "DIRECT",
    };
  }
  if (/kitchen_area|kitchenaream2/.test(key) && hasPositiveValue(characteristic.value)) {
    const area = typeof characteristic.value === "number" ? `${characteristic.value} м²` : asText(characteristic.value);
    return {
      title: "Отдельно указан метраж кухонной зоны",
      explanation: `Площадь кухни или кухни-гостиной указана как ${area}.`,
      buyerRelevance: "Позволяет сопоставить размер кухонной зоны со своим сценарием использования; вместимость мебели без планировки не предполагается.",
      useCases: ["DAILY_CONVENIENCE", "FAMILY_WITH_CHILDREN"], strength: "DIRECT",
    };
  }
  if (/lot\.layout|^layout$/.test(key) && hasPositiveValue(characteristic.value)) {
    if (/кухн[а-яё\s-]*гостин/iu.test(value)) return {
      title: "Кухня-гостиная как единая общая зона",
      explanation: "В описании планировки указана кухня-гостиная — кухонная и общая зоны объединены в одном пространстве.",
      buyerRelevance: "Может быть важно тем, кто рассматривает общее пространство для приготовления еды и повседневной активности; конкретная расстановка зависит от плана.",
      useCases: ["DAILY_CONVENIENCE", "FAMILY_WITH_CHILDREN"], strength: "DIRECT",
    };
    if (/изолированн/iu.test(value)) return {
      title: "Изолированная конфигурация комнат",
      explanation: "В описании планировки указаны изолированные комнаты, а не смежная конфигурация.",
      buyerRelevance: "Может быть важно покупателям, которым требуется разделить использование комнат; точное назначение помещений зависит от планировки.",
      useCases: ["FAMILY_WITH_CHILDREN", "PRIVACY_AND_COMFORT"], strength: "DIRECT",
    };
  }
  if (/(?:lot\.)?(?:pantry|storage)|кладов|гардероб/iu.test(key) && hasPositiveValue(characteristic.value)) return {
    title: "Предусмотрено отдельное место для хранения",
    explanation: "В характеристиках квартиры указано отдельное место для хранения.",
    buyerRelevance: "Может быть важно тем, кому нужно хранить вещи отдельно от основных жилых зон; точный формат определяется исходной характеристикой.",
    useCases: ["DAILY_CONVENIENCE", "PRIVACY_AND_COMFORT"], strength: "CONTEXTUAL",
  };
  if (/(?:lot\.)?(?:balcony|loggia|terrace)/.test(key) && hasPositiveValue(characteristic.value)) {
    const kind = /terrace/.test(key) ? "террасы" : /loggia/.test(key) ? "лоджии" : "балкона";
    return {
      title: `Наличие ${kind}`,
      explanation: `В характеристиках квартиры указано наличие ${kind}.`,
      buyerRelevance: "Позволяет отдельно оценить дополнительное пространство; его практическое использование зависит от площади, остекления и планировки.",
      useCases: ["DAILY_CONVENIENCE", "PRIVACY_AND_COMFORT"], strength: "CONTEXTUAL",
    };
  }
  if (/courtyard|yard|двор/.test(key) && /без машин|безавтомобил|пешеход|закрыт|озелен|ландшафт/.test(value)) return {
    title: "Более комфортное внутреннее пространство",
    explanation: "Особенность двора задаёт сценарий его использования: пространство предназначено прежде всего для жителей и пешеходной активности.",
    buyerRelevance: "Может быть важно тем, кто хочет проводить время во дворе, гулять с детьми или ценит более спокойную внутреннюю территорию.",
    useCases: ["FAMILY_WITH_CHILDREN", "PRIVACY_AND_COMFORT"], strength: "DIRECT",
  };
  if (/park|square|green|garden|парк|сквер|набережн/.test(key) || characteristic.category === "GREEN_SPACE") return {
    title: "Возможность проводить время на открытом воздухе рядом с домом",
    explanation: "Зелёная зона или общественное пространство поблизости добавляет доступный сценарий прогулок и отдыха вне территории ЖК.",
    buyerRelevance: "Может быть значимо для людей, которые регулярно гуляют, занимаются активным отдыхом или хотят иметь место для прогулок рядом.",
    useCases: ["ACTIVE_LIFESTYLE", "FAMILY_WITH_CHILDREN"], strength: "DIRECT",
  };
  if (/school|kindergarten|education|школ|детсад|детск.*сад/.test(key) || characteristic.category === "EDUCATION") return {
    title: "Образовательная инфраструктура в повседневной доступности",
    explanation: "Наличие школы или детского сада в окружении может сократить часть регулярных бытовых поездок.",
    buyerRelevance: "Особенно важно семьям с детьми и покупателям, планирующим семейный сценарий проживания.",
    useCases: ["FAMILY_WITH_CHILDREN", "DAILY_CONVENIENCE"], strength: "DIRECT",
  };
  if (/hospital|clinic|health|поликлиник|больниц|медицин/.test(key) || characteristic.category === "HEALTHCARE") return {
    title: "Медицинская инфраструктура поблизости",
    explanation: "Медицинские учреждения в окружении расширяют доступность повседневных и плановых медицинских услуг.",
    buyerRelevance: "Может быть полезно семьям, людям с регулярными медицинскими потребностями и тем, кто ценит доступность базовых услуг.",
    useCases: ["DAILY_CONVENIENCE", "FAMILY_WITH_CHILDREN"], strength: "DIRECT",
  };
  if (/transport|stop|metro|station|транспорт|останов|метро/.test(key) || characteristic.category === "TRANSPORT") return {
    title: "Транспортная доступность",
    explanation: "Близость остановки или станции может упростить регулярные поездки по городу.",
    buyerRelevance: "Может быть значимо тем, кто ежедневно ездит на работу, учёбу или часто перемещается по городу.",
    useCases: ["COMMUTER", "DAILY_CONVENIENCE"], strength: "DIRECT",
  };
  if (/parking|паркинг/.test(key) || characteristic.category === "PARKING") return {
    title: "Предусмотрено решение для хранения автомобиля",
    explanation: "Паркинг или парковочные места дают отдельный сценарий размещения автомобиля, не сводя его к поиску места во дворе.",
    buyerRelevance: "Может быть важно владельцам автомобилей; практическая ценность зависит от типа, доступности и условий паркинга.",
    useCases: ["CAR_OWNER", "DAILY_CONVENIENCE"], strength: "CONTEXTUAL",
  };
  if (/finish|отделк/.test(key) && /чистов|готов|под ключ|white.?box|предчистов/.test(value)) return {
    title: "Меньше работ до начала проживания",
    explanation: "Наличие готовой или предчистовой отделки может сократить объём работ, которые покупателю нужно организовать после получения квартиры.",
    buyerRelevance: "Может быть важно тем, кто хочет быстрее перейти к обустройству или не планирует самостоятельно выполнять весь цикл черновых работ.",
    useCases: ["MOVE_IN_READY", "DAILY_CONVENIENCE"], strength: "CONTEXTUAL",
  };
  if (/elevator|лифт/.test(key) || /лифт/.test(value)) return {
    title: "Вертикальная доступность здания",
    explanation: "Лифтовое оборудование облегчает перемещение между этажами и доставку вещей.",
    buyerRelevance: "Может быть полезно семьям с детьми, людям с ограниченной мобильностью и жителям верхних этажей.",
    useCases: ["FAMILY_WITH_CHILDREN", "DAILY_CONVENIENCE"], strength: "CONTEXTUAL",
  };
  return undefined;
}

const NEARBY_FACT_PATTERN = /^location\.poi\.(node|way|relation)_(\d+)\.(name|category|route_basis|walking_distance_meters|walking_minutes)$/;

function nearbyDestinationsFromPassport(passport: PropertyPassportDraft, asOf: string): NearbyDestinationInput[] {
  const referenceTime = Date.parse(asOf);
  if (!Number.isFinite(referenceTime)) return [];
  const sources = new Map(passport.sources.map((source) => [source.id, source]));
  const batches = new Map<string, Map<string, PassportFactObservation[]>>();
  for (const fact of passport.facts) {
    const match = NEARBY_FACT_PATTERN.exec(fact.factKey);
    const observedTime = Date.parse(fact.observedAt);
    if (!match || fact.scope !== "COMPLEX" || fact.subjectId !== passport.complex.id ||
        !usableFact(fact) || sources.get(fact.sourceId)?.authority !== "MAP_PROVIDER" ||
        !Number.isFinite(observedTime) || observedTime > referenceTime || referenceTime - observedTime > 30 * 86_400_000) continue;
    const key = `${match[1]}:${match[2]}`;
    const batchKey = `${fact.sourceId}::${fact.observedAt}`;
    const byBatch = batches.get(key) ?? new Map<string, PassportFactObservation[]>();
    const observations = byBatch.get(batchKey) ?? [];
    observations.push(fact);
    byBatch.set(batchKey, observations);
    batches.set(key, byBatch);
  }

  const result: NearbyDestinationInput[] = [];
  for (const [osmId, byBatch] of batches) {
    const newest = [...byBatch.values()].sort((left, right) =>
      Date.parse(right[0]!.observedAt) - Date.parse(left[0]!.observedAt))[0];
    if (!newest) continue;
    const values = new Map(newest.map((fact) => [fact.factKey.split(".").at(-1)!, fact]));
    const name = values.get("name")?.normalizedValue;
    const category = values.get("category")?.normalizedValue;
    const routeBasis = values.get("route_basis")?.normalizedValue;
    const walkingDistanceMeters = values.get("walking_distance_meters")?.normalizedValue;
    const walkingMinutes = values.get("walking_minutes")?.normalizedValue;
    if (typeof name !== "string" || !name.trim() ||
        typeof category !== "string" ||
        !["PARK", "SQUARE", "SCHOOL", "KINDERGARTEN", "HEALTHCARE", "PHARMACY", "GROCERY", "SHOPPING", "PUBLIC_TRANSPORT", "SPORTS", "CULTURE", "OTHER"].includes(category) ||
        routeBasis !== "PEDESTRIAN_ROUTE") continue;
    const distance = typeof walkingDistanceMeters === "number" && Number.isFinite(walkingDistanceMeters) && walkingDistanceMeters > 0
      ? walkingDistanceMeters : undefined;
    const minutes = typeof walkingMinutes === "number" && Number.isFinite(walkingMinutes) && walkingMinutes > 0
      ? walkingMinutes : undefined;
    if (distance === undefined && minutes === undefined) continue;
    result.push({
      id: osmId, name, category: category as NearbyDestinationInput["category"],
      ...(distance !== undefined ? { walkingDistanceMeters: distance } : {}),
      ...(minutes !== undefined ? { walkingMinutes: minutes } : {}),
      routeBasis: "PEDESTRIAN_ROUTE",
      sourceFactIds: newest.map((fact) => fact.id),
    });
  }
  return result;
}

function destinationCategory(destination: NearbyDestinationInput): MarketingCharacteristicCategory {
  switch (destination.category) {
    case "PARK": case "SQUARE": return "GREEN_SPACE";
    case "SCHOOL": case "KINDERGARTEN": return "EDUCATION";
    case "HEALTHCARE": case "PHARMACY": return "HEALTHCARE";
    case "GROCERY": case "SHOPPING": return "RETAIL";
    case "PUBLIC_TRANSPORT": return "TRANSPORT";
    default: return "OTHER";
  }
}
function isPositiveFiniteWalkingMetric(value: number | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}
function hasValidWalkingMetric(destination: NearbyDestinationInput): boolean {
  return isPositiveFiniteWalkingMetric(destination.walkingMinutes) ||
    isPositiveFiniteWalkingMetric(destination.walkingDistanceMeters);
}
function destinationAdvantage(destination: NearbyDestinationInput): BuyerAdvantage | undefined {
  const walkingMinutes = isPositiveFiniteWalkingMetric(destination.walkingMinutes)
    ? destination.walkingMinutes : undefined;
  const walkingDistanceMeters = isPositiveFiniteWalkingMetric(destination.walkingDistanceMeters)
    ? destination.walkingDistanceMeters : undefined;
  const metric = walkingMinutes !== undefined
    ? `примерно ${walkingMinutes} мин пешком`
    : walkingDistanceMeters !== undefined ? `${walkingDistanceMeters} м пешком` : undefined;
  if (!metric) return undefined;
  const category = destinationCategory(destination);
  const label = category === "GREEN_SPACE" ? "Зелёная зона"
    : category === "EDUCATION" ? "Образовательный объект"
    : category === "HEALTHCARE" ? "Медицинский объект"
    : category === "TRANSPORT" ? "Общественный транспорт"
    : "Объект повседневной инфраструктуры";
  const useCases: BuyerUseCase[] = category === "GREEN_SPACE" ? ["ACTIVE_LIFESTYLE", "FAMILY_WITH_CHILDREN"]
    : category === "EDUCATION" ? ["FAMILY_WITH_CHILDREN", "DAILY_CONVENIENCE"]
    : category === "HEALTHCARE" ? ["DAILY_CONVENIENCE", "FAMILY_WITH_CHILDREN"]
    : category === "TRANSPORT" ? ["COMMUTER", "DAILY_CONVENIENCE"] : ["DAILY_CONVENIENCE"];
  return {
    id: `destination-${destination.id}`, title: `${label} в пешей доступности`,
    explanation: `${destination.name} расположен(а) ${metric} от проекта.`,
    buyerRelevance: "Близость может сократить время на регулярные прогулки, поездки или бытовые задачи — в зависимости от типа объекта.",
    useCases, supportingCharacteristicIds: [], supportingFactIds: destination.sourceFactIds ?? [], strength: "DIRECT",
  };
}
const unique = <T>(items: readonly T[]): T[] => [...new Set(items)];

function buyerInsightFor(
  audience: BuyerUseCase,
  advantages: readonly BuyerAdvantage[],
): BuyerInsightHypothesis {
  const matching = advantages.filter((advantage) =>
    advantage.useCases.includes(audience) && (advantage.supportingFactIds?.length ?? 0) > 0);
  const intent: Record<BuyerUseCase, {
    icp: string; jtbd: string; pains: readonly string[]; objections: readonly string[];
  }> = {
    FAMILY_WITH_CHILDREN: {
      icp: "Гипотеза ICP: покупатель, который выбирает квартиру с учётом повседневных сценариев семьи и детей.",
      jtbd: "Когда выбираю жильё для семейной жизни, хочу заранее понять, насколько планировка и окружение подходят нашим регулярным сценариям.",
      pains: ["Сложно оценить удобство семейного быта только по общей площади.", "Неясно, какие регулярные задачи можно решать рядом с домом."],
      objections: ["Подойдут ли планировка и инфраструктура именно нашей семье?", "Подтверждены ли расстояния и характеристики исходными данными?"],
    },
    ACTIVE_LIFESTYLE: {
      icp: "Гипотеза ICP: покупатель, для которого важны прогулки, спорт и доступ к открытым общественным пространствам.",
      jtbd: "Когда выбираю район для жизни, хочу понимать, где смогу гулять и проводить свободное время рядом с домом.",
      pains: ["По общему описанию района трудно понять доступность мест для прогулок.", "Название зелёной зоны само по себе не показывает реальную доступность."],
      objections: ["Есть ли подтверждённый пеший маршрут, а не только расстояние по прямой?", "Подходит ли конкретное пространство для моего сценария отдыха?"],
    },
    DAILY_CONVENIENCE: {
      icp: "Гипотеза ICP: покупатель, который сравнивает проекты по удобству регулярных бытовых задач.",
      jtbd: "Когда сравниваю новостройки, хочу заранее оценить, какие повседневные дела можно решать без лишних поездок.",
      pains: ["Характеристики ЖК часто перечислены без связи с реальным распорядком дня.", "Трудно сравнить проекты по конкретным бытовым сценариям."],
      objections: ["Насколько актуальны сведения об объектах инфраструктуры?", "Есть ли точные данные о пешей доступности?"],
    },
    CAR_OWNER: {
      icp: "Гипотеза ICP: покупатель, для которого важны условия размещения и повседневного использования автомобиля.",
      jtbd: "Когда выбираю квартиру, хочу понять, какое решение для хранения автомобиля предусмотрено и на каких условиях.",
      pains: ["Слово «паркинг» не раскрывает тип, доступность и условия использования.", "Неясно, относится ли указанное решение к нужному корпусу."],
      objections: ["Есть ли свободные места и какова стоимость?", "Подтверждён ли тип паркинга для выбранного корпуса?"],
    },
    COMMUTER: {
      icp: "Гипотеза ICP: покупатель, чьи регулярные поездки по городу влияют на выбор расположения жилья.",
      jtbd: "Когда выбираю место проживания, хочу оценить доступность транспорта для привычных маршрутов.",
      pains: ["Общие слова о транспортной доступности не помогают оценить ежедневный маршрут.", "Не всегда понятно, подтверждено ли время пешего подхода к остановке."],
      objections: ["Какой именно маршрут и способ измерения использованы?", "Совпадает ли расположение остановки с моим направлением поездок?"],
    },
    MOVE_IN_READY: {
      icp: "Гипотеза ICP: покупатель, который стремится сократить объём работ и организационных задач после получения квартиры.",
      jtbd: "Когда выбираю новостройку, хочу понять, какие работы останутся до переезда и что уже предусмотрено в отделке.",
      pains: ["Формулировки об отделке могут скрывать разный фактический объём работ.", "Трудно оценить будущие затраты без точного состава отделки."],
      objections: ["Что именно входит в заявленный вариант отделки?", "Для какого корпуса или лота указана эта характеристика?"],
    },
    PRIVACY_AND_COMFORT: {
      icp: "Гипотеза ICP: покупатель, который уделяет внимание приватности, функциональности планировки и внутренней среде.",
      jtbd: "Когда выбираю квартиру, хочу понять, насколько пространство поддерживает разделение личных и общих сценариев.",
      pains: ["Описание планировки не всегда объясняет её практическое использование.", "Общие слова о комфорте не показывают конкретных особенностей пространства."],
      objections: ["Подтверждает ли планировка заявленную функциональность?", "Не относится ли характеристика только к отдельному корпусу или лоту?"],
    },
  };
  const selected = intent[audience];
  return {
    id: `buyer-insight-${audience.toLowerCase()}`,
    audience,
    icpHypothesis: selected.icp,
    jtbdHypothesis: selected.jtbd,
    painHypotheses: selected.pains,
    objectionHypotheses: selected.objections,
    marketingHooks: matching.slice(0, 3).map((advantage) =>
      `${advantage.title}: ${advantage.buyerRelevance}`),
    supportingAdvantageIds: matching.map((advantage) => advantage.id),
    supportingFactIds: unique(matching.flatMap((advantage) => advantage.supportingFactIds ?? [])),
    qualification: "Гипотеза для проверки в коммуникации, сформированная из характеристик паспорта. Это не результат интервью, статистики спроса или анализа конкурентов.",
  };
}


export function buildComplexMarketingProfile(
  passport: PropertyPassportDraft,
  options: BuildComplexMarketingProfileOptions = {},
): ComplexMarketingProfile {
  const sources = new Map<string, PassportSource>(passport.sources.map((source) => [source.id, source]));
  const characteristics: MarketingCharacteristic[] = passport.facts.filter((fact) => usableFact(fact) && !NEARBY_FACT_PATTERN.test(fact.factKey)).map((fact) => {
    const source = sources.get(fact.sourceId);
    return {
      id: `characteristic-${fact.id}`, factKey: fact.factKey, value: valueOf(fact)!,
      category: categoryFor(fact.factKey), scope: fact.scope, subjectId: fact.subjectId,
      sourceFactId: fact.id, sourceId: fact.sourceId, evidenceId: fact.evidenceId,
      sourceTitle: source?.title ?? "Источник паспорта",
    };
  });

  const advantageMap = new Map<string, BuyerAdvantage>();
  for (const characteristic of characteristics) {
    const derived = deriveAdvantage(characteristic);
    if (!derived) continue;
    // Identical marketing language must not merge evidence from different passport subjects.
    // A complex-level courtyard and a building-specific courtyard are separate claims.
    const key = [characteristic.scope, characteristic.subjectId, derived.title, derived.explanation].join("::");
    const previous = advantageMap.get(key);
    advantageMap.set(key, previous ? {
      ...previous,
      supportingCharacteristicIds: unique([...previous.supportingCharacteristicIds, characteristic.id]),
      supportingFactIds: unique([...(previous.supportingFactIds ?? []), characteristic.sourceFactId]),
      useCases: unique([...previous.useCases, ...derived.useCases]),
    } : {
      id: `advantage-${advantageMap.size + 1}`, ...derived,
      supportingCharacteristicIds: [characteristic.id], supportingFactIds: [characteristic.sourceFactId],
    });
  }
  const nearbyDestinations = [...(options.nearbyDestinations ?? nearbyDestinationsFromPassport(passport, options.asOf ?? new Date().toISOString()))];
  for (const destination of nearbyDestinations) {
    const advantage = destinationAdvantage(destination);
    if (advantage) advantageMap.set(advantage.id, advantage);
  }
  const advantages = [...advantageMap.values()];
  const audiences = unique(advantages.flatMap((advantage) => advantage.useCases));
  const audienceTitles: Record<BuyerUseCase, string> = {
    FAMILY_WITH_CHILDREN: "Семейный сценарий проживания",
    ACTIVE_LIFESTYLE: "Жизнь рядом с зелёными зонами и местами для прогулок",
    DAILY_CONVENIENCE: "Повседневное удобство",
    CAR_OWNER: "Комфорт для владельцев автомобиля",
    COMMUTER: "Удобство регулярных городских поездок",
    MOVE_IN_READY: "Сценарий с меньшим объёмом ремонта",
    PRIVACY_AND_COMFORT: "Приватность и комфорт внутренней среды",
  };
  const positioning = audiences.map((audience) => {
    const matching = advantages.filter((advantage) => advantage.useCases.includes(audience));
    return {
      id: `positioning-${audience.toLowerCase()}`, audience, title: audienceTitles[audience],
      valueProposition: matching.slice(0, 3).map((item) => item.title.toLowerCase()).join("; "),
      supportingAdvantageIds: matching.map((item) => item.id),
      limitations: ["Направление позиционирования является гипотезой и должно соотноситься с конкретной квартирой и задачей покупателя."],
    };
  });
  const usablePassportFactIds = new Set(passport.facts.filter(usableFact).map((fact) => fact.id));
  const passportFactIds = new Set([
    ...characteristics.map((item) => item.sourceFactId),
    ...nearbyDestinations.flatMap((item) => item.sourceFactIds ?? []).filter((factId) => usablePassportFactIds.has(factId)),
  ]);
  const evidenceBoundAdvantages = advantages.map((advantage) => ({
    ...advantage,
    supportingFactIds: (advantage.supportingFactIds ?? []).filter((factId) => passportFactIds.has(factId)),
  }));
  const buyerInsights = positioning
    .filter((item) => item.supportingAdvantageIds.length > 0)
    .map((item) => buyerInsightFor(item.audience, evidenceBoundAdvantages))
    .filter((item) => item.supportingFactIds.length > 0)
    .sort((left, right) => right.supportingFactIds.length - left.supportingFactIds.length)
    .slice(0, 4);
  const hookCandidatesByAudience: MarketingHook[][] = buyerInsights.map((insight) =>
    insight.supportingAdvantageIds.flatMap((advantageId): MarketingHook[] => {
      const advantage = evidenceBoundAdvantages.find((item) => item.id === advantageId);
      if (!advantage) return [];
      return [{
        id: `hook-${insight.audience.toLowerCase()}-${advantage.id}`,
        audience: insight.audience,
        statement: `${advantage.title}: ${advantage.buyerRelevance}`,
        supportingAdvantageIds: [advantage.id],
        supportingFactIds: [...(advantage.supportingFactIds ?? [])],
        qualification: "Редакционный угол на основе паспорта; не является доказанным преимуществом над конкурентами или результатом A/B-теста.",
      }];
    })
  );
  // Give each supported audience a first representative angle before adding
  // second/third angles from any one segment. Keep the existing five-hook cap.
  const marketingHooks: MarketingHook[] = [];
  const usedHookAdvantageIds = new Set<string>();
  const maxHookDepth = Math.max(0, ...hookCandidatesByAudience.map((items) => items.length));
  for (let depth = 0; depth < maxHookDepth && marketingHooks.length < 5; depth += 1) {
    for (const candidates of hookCandidatesByAudience) {
      const candidate = candidates[depth];
      if (!candidate) continue;
      const advantageId = candidate.supportingAdvantageIds[0];
      if (!advantageId || usedHookAdvantageIds.has(advantageId)) continue;
      marketingHooks.push(candidate);
      usedHookAdvantageIds.add(advantageId);
      if (marketingHooks.length === 5) break;
    }
  }
  const uspHypotheses = positioning.filter((item) => item.supportingAdvantageIds.length > 0).map((item) => ({
    id: `usp-${item.audience.toLowerCase()}`, audience: item.audience,
    statement: `${item.title}: ${item.valueProposition}.`,
    supportingAdvantageIds: item.supportingAdvantageIds,
    qualification: "Рабочая гипотеза УТП на основе характеристик паспорта; не является доказанным превосходством над конкурентами.",
  }));
  const diagnostics: ComplexMarketingProfile["diagnostics"][number][] = [];
  if (!characteristics.length) diagnostics.push({ code: "marketing_profile_no_characteristics", message: "В паспорте пока нет пригодных для маркетингового профиля характеристик с заполненными значениями." });
  if (!advantages.length) diagnostics.push({ code: "marketing_profile_no_derived_advantages", message: "Характеристики сохранены, но для них пока нет правил преобразования в покупательские преимущества." });
  if (nearbyDestinations.some((item) => !hasValidWalkingMetric(item))) diagnostics.push({
    code: "nearby_destination_missing_walk_metric", message: "Для части объектов окружения не передано расстояние или время пешком; система не стала придумывать эти значения.",
  });
  const summaryParts = [passport.complex.name, passport.complex.city,
    characteristics.length ? `характеристик: ${characteristics.length}` : "",
    advantages.length ? `выделено преимуществ: ${advantages.length}` : ""].filter(Boolean);
  return {
    passportId: passport.passportId, passportVersion: options.passportVersion ?? 1,
    complexId: passport.complex.id, complexName: passport.complex.name, city: passport.complex.city,
    productSummary: summaryParts.join(" · "), characteristics, advantages, nearbyDestinations,
    positioning, buyerInsights, marketingHooks, uspHypotheses, diagnostics,
  };
}
