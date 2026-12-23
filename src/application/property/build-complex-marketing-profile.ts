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
  /** Version of the immutable passport snapshot used to build this profile. */
  passportVersion?: number;
}

const nearbyFactCategories: Readonly<Record<string, NearbyDestinationInput["category"]>> = {
  "complex.park": "PARK",
  "complex.square": "SQUARE",
  "complex.school": "SCHOOL",
  "complex.kindergarten": "KINDERGARTEN",
  "complex.hospital": "HEALTHCARE",
  "complex.clinic": "HEALTHCARE",
  "complex.healthcare": "HEALTHCARE",
  "complex.pharmacy": "PHARMACY",
  "complex.grocery": "GROCERY",
  "complex.shopping": "SHOPPING",
  "complex.public_transport": "PUBLIC_TRANSPORT",
  "complex.transport_stop": "PUBLIC_TRANSPORT",
};

/**
 * Converts only explicitly categorized passport facts with an explicit
 * pedestrian metric into nearby-destination inputs. No straight-line
 * distance is converted to walking time and no missing metric is inferred.
 */
export function deriveNearbyDestinationsFromPassportFacts(
  passport: PropertyPassportDraft,
): NearbyDestinationInput[] {
  const destinations: NearbyDestinationInput[] = [];
  for (const fact of passport.facts) {
    const category = nearbyFactCategories[fact.factKey.toLowerCase()];
    const value = valueOf(fact);
    if (!category || fact.scope !== "COMPLEX" || fact.subjectId !== passport.complex.id ||
        typeof value !== "string" || !usableFact(fact)) continue;
    const text = value.trim();
    const minuteMatch = /(?:^|\s)(\d+(?:[.,]\d+)?)\s*(?:мин(?:ут(?:а|ы|е|ах)?)?\.?)(?:\s+(?:пешком|ходьбы))\s*$/iu.exec(text);
    const meterMatch = /(?:^|\s)(\d+(?:[.,]\d+)?)\s*м(?:етр(?:а|ов)?)?(?:\s+пешком)\s*$/iu.exec(text);
    const match = minuteMatch ?? meterMatch;
    if (!match || match.index === undefined) continue;
    const name = text.slice(0, match.index).replace(/[\s,;:—–-]+$/u, "").replace(/\s+в$/iu, "").replace(/\s+(?:находится|расположен[аоы]?)$/iu, "").trim();
    const metric = Number(match[1]!.replace(",", "."));
    if (!name || !Number.isFinite(metric) || metric <= 0) continue;
    destinations.push({
      id: `destination-${fact.id}`,
      name,
      category,
      ...(minuteMatch ? { walkingMinutes: metric } : { walkingDistanceMeters: metric }),
      routeBasis: "OWNER_SUPPLIED",
      sourceFactIds: [fact.id],
    });
  }
  return destinations;
}

const valueOf = (fact: PassportFactObservation): string | number | boolean | undefined =>
  fact.normalizedValue ?? fact.rawValue ?? undefined;
const usableFact = (fact: PassportFactObservation): boolean =>
  valueOf(fact) !== undefined && valueOf(fact) !== null &&
  fact.status !== "REJECTED" && fact.status !== "UNKNOWN" && fact.status !== "CONFLICTED";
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
  if (/^complex\.(?:park|square|school|kindergarten|hospital|clinic|healthcare|pharmacy|grocery|shopping|public_transport|transport_stop)$/u.test(key)) return undefined;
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
function expectedDestinationCategory(destination: NearbyDestinationInput): MarketingCharacteristicCategory {
  switch (destination.category) {
    case "PARK": case "SQUARE": return "GREEN_SPACE";
    case "SCHOOL": case "KINDERGARTEN": return "EDUCATION";
    case "HEALTHCARE": case "PHARMACY": return "HEALTHCARE";
    case "GROCERY": case "SHOPPING": return "RETAIL";
    case "PUBLIC_TRANSPORT": return "TRANSPORT";
    default: return "OTHER";
  }
}
function destinationAdvantage(
  destination: NearbyDestinationInput,
  factsById: ReadonlyMap<string, PassportFactObservation>,
): BuyerAdvantage | undefined {
  const metric = destination.walkingMinutes !== undefined && Number.isFinite(destination.walkingMinutes) && destination.walkingMinutes > 0
    ? `примерно ${destination.walkingMinutes} мин пешком`
    : destination.walkingDistanceMeters !== undefined && Number.isFinite(destination.walkingDistanceMeters) && destination.walkingDistanceMeters > 0
      ? `${destination.walkingDistanceMeters} м пешком` : undefined;
  if (!metric) return undefined;
  // A destination can support a buyer claim only when its own category and
  // walking metric are linked to at least one usable passport fact of the
  // same category. A school fact must never substantiate a nearby-park claim.
  const supportingFactIds = unique((destination.sourceFactIds ?? []).filter((id) => {
    const fact = factsById.get(id);
    return Boolean(fact && usableFact(fact) && categoryFor(fact.factKey) === expectedDestinationCategory(destination));
  }));
  if (!supportingFactIds.length) return undefined;
  const category = destinationCategory(destination);
  const buyerRelevance = destination.category === "PARK" || destination.category === "SQUARE"
    ? "Конкретная точка для прогулок вне территории ЖК; это не описание двора или благоустройства самого проекта."
    : destination.category === "SCHOOL" || destination.category === "KINDERGARTEN"
      ? "Показывает конкретный образовательный объект и заявленное время пешком; наличие мест, закрепление адреса и условия приёма не следуют из расстояния."
      : destination.category === "HEALTHCARE"
        ? "Показывает конкретное медицинское учреждение; профиль услуг и условия приёма нужно уточнять у учреждения."
        : destination.category === "PHARMACY"
          ? "Конкретная точка для покупки лекарств; ассортимент и часы работы не предполагаются."
          : destination.category === "GROCERY" || destination.category === "SHOPPING"
            ? "Конкретная точка для повседневных покупок; ассортимент и часы работы не предполагаются."
            : destination.category === "PUBLIC_TRANSPORT"
              ? "Даёт ориентир по пешему доступу к остановке; маршруты, интервалы и время поездки не выводятся из расстояния."
              : "Конкретная точка окружения с указанным временем пешком; дополнительные свойства объекта не предполагаются.";
  const useCases: BuyerUseCase[] = category === "GREEN_SPACE" ? ["ACTIVE_LIFESTYLE", "FAMILY_WITH_CHILDREN"]
    : category === "EDUCATION" ? ["FAMILY_WITH_CHILDREN", "DAILY_CONVENIENCE"]
    : category === "HEALTHCARE" ? ["DAILY_CONVENIENCE", "FAMILY_WITH_CHILDREN"]
    : category === "TRANSPORT" ? ["COMMUTER", "DAILY_CONVENIENCE"] : ["DAILY_CONVENIENCE"];
  return {
    id: `destination-${destination.id}`, title: `${destination.name} — ${metric}`,
    explanation: `${destination.name}: ${metric} от проекта.`,
    buyerRelevance,
    useCases, supportingCharacteristicIds: [], supportingFactIds, strength: "DIRECT",
  };
}
const unique = <T>(items: readonly T[]): T[] => [...new Set(items)];

export function buildComplexMarketingProfile(
  passport: PropertyPassportDraft,
  options: BuildComplexMarketingProfileOptions = {},
): ComplexMarketingProfile {
  const sources = new Map<string, PassportSource>(passport.sources.map((source) => [source.id, source]));
  const characteristics: MarketingCharacteristic[] = passport.facts.filter(usableFact).map((fact) => {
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
  const nearbyDestinations = [...(options.nearbyDestinations ?? [])];
  const factsById = new Map<string, PassportFactObservation>();
  for (const fact of passport.facts) factsById.set(fact.id, fact);
  for (const destination of nearbyDestinations) {
    const advantage = destinationAdvantage(destination, factsById);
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
  const uspHypotheses = positioning.filter((item) => item.supportingAdvantageIds.length > 0).map((item) => ({
    id: `usp-${item.audience.toLowerCase()}`, audience: item.audience,
    statement: `${item.title}: ${item.valueProposition}.`,
    supportingAdvantageIds: item.supportingAdvantageIds,
    qualification: "Рабочая гипотеза УТП на основе характеристик паспорта; не является доказанным превосходством над конкурентами.",
  }));
  const diagnostics: ComplexMarketingProfile["diagnostics"][number][] = [];
  if (!characteristics.length) diagnostics.push({ code: "marketing_profile_no_characteristics", message: "В паспорте пока нет пригодных для маркетингового профиля характеристик с заполненными значениями." });
  if (!advantages.length) diagnostics.push({ code: "marketing_profile_no_derived_advantages", message: "Характеристики сохранены, но для них пока нет правил преобразования в покупательские преимущества." });
  if (nearbyDestinations.some((item) =>
    !(item.walkingMinutes !== undefined && Number.isFinite(item.walkingMinutes) && item.walkingMinutes > 0) &&
    !(item.walkingDistanceMeters !== undefined && Number.isFinite(item.walkingDistanceMeters) && item.walkingDistanceMeters > 0))) diagnostics.push({
    code: "nearby_destination_missing_or_invalid_walk_metric",
    message: "Для части объектов окружения отсутствует корректное положительное расстояние или время пешком; система не стала придумывать эти значения.",
  });
  if (nearbyDestinations.some((item) => !destinationAdvantage(item, factsById))) diagnostics.push({
    code: "nearby_destination_missing_matching_evidence",
    message: "Для части объектов окружения нет связанного пригодного факта паспорта той же категории; такие объекты не используются как покупательские преимущества.",
  });
  const summaryParts = [passport.complex.name, passport.complex.city,
    characteristics.length ? `характеристик: ${characteristics.length}` : "",
    advantages.length ? `выделено преимуществ: ${advantages.length}` : ""].filter(Boolean);
  return {
    passportId: passport.passportId, passportVersion: options.passportVersion ?? 1,
    complexId: passport.complex.id, complexName: passport.complex.name, city: passport.complex.city,
    productSummary: summaryParts.join(" · "), characteristics, advantages, nearbyDestinations,
    positioning, uspHypotheses, diagnostics,
  };
}
