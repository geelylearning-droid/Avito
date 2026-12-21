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
export interface BuyerJobHypothesis {
  id: string;
  situation: string;
  functionalJob: string;
  desiredProgress: string;
  supportingAdvantageIds: readonly string[];
  supportingFactIds: readonly string[];
  basis: "PRODUCT_DERIVED_HYPOTHESIS";
  confidence: "LOW";
  validationStatus: "UNVALIDATED";
  limitations: readonly string[];
}
export interface BuyerPainObjectionHypothesis {
  id: string;
  buyerHypothesisId: string;
  question: string;
  supportingAdvantageIds: readonly string[];
  supportingFactIds: readonly string[];
  evidenceGap: string;
  status: "UNVALIDATED_HYPOTHESIS";
}
export interface MarketingHook {
  id: string;
  hook: string;
  buyerTask: string;
  supportingAdvantageIds: readonly string[];
  supportingFactIds: readonly string[];
  qualification: string;
}
export interface LeadMagnetFit {
  primaryOffer: "DETAILED_COMPLEX_PRESENTATION";
  buyerValue: string;
  fulfilmentOwner: "OWNER";
  deliveryPromise: null;
  secondaryOffers: readonly [];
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
  buyerEvidenceStatus: "NOT_PROVIDED";
  buyerEvidenceNote: string;
  buyerHypotheses: readonly BuyerJobHypothesis[];
  painObjectionHypotheses: readonly BuyerPainObjectionHypothesis[];
  marketingHooks: readonly MarketingHook[];
  leadMagnetFit: LeadMagnetFit;
  diagnostics: readonly { code: string; message: string }[];
}
export interface BuildComplexMarketingProfileOptions {
  nearbyDestinations?: readonly NearbyDestinationInput[];
  /** Version of the immutable passport snapshot used to build this profile. */
  passportVersion?: number;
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
function destinationAdvantage(destination: NearbyDestinationInput): BuyerAdvantage | undefined {
  const metric = destination.walkingMinutes !== undefined
    ? `примерно ${destination.walkingMinutes} мин пешком`
    : destination.walkingDistanceMeters !== undefined ? `${destination.walkingDistanceMeters} м пешком` : undefined;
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
interface BuyerTaskTemplate {
  key: string;
  situation: string;
  functionalJob: string;
  desiredProgress: string;
  question: string;
  evidenceGap: string;
}
function buyerTaskForAdvantage(advantage: BuyerAdvantage): BuyerTaskTemplate {
  const text = `${advantage.title} ${advantage.explanation}`.toLowerCase();
  if (/спальн/.test(text)) return {
    key: "private-room",
    situation: "Покупатель сравнивает планировки с отдельной приватной комнатой.",
    functionalJob: "Оценить, подходит ли указанная площадь спальни для предполагаемого использования.",
    desiredProgress: "Понять, как распределить приватную и общую зоны в квартире.",
    question: "Достаточна ли площадь спальни для нужной мебели и повседневного сценария?",
    evidenceGap: "Нужны план квартиры и размеры проёмов/стен; одна площадь не подтверждает расстановку мебели.",
  };
  if (/кухн/.test(text)) return {
    key: "shared-kitchen-zone",
    situation: "Покупатель сравнивает квартиры по конфигурации общей кухонной зоны.",
    functionalJob: "Понять, как использовать кухонную и общую зоны в рамках конкретной планировки.",
    desiredProgress: "Сопоставить площадь и конфигурацию с необходимой мебелью и повседневными задачами.",
    question: "Как фактически организована кухонная зона и какие варианты расстановки допускает план?",
    evidenceGap: "Для ответа нужны планировка и размеры; название формата или площадь сами по себе не подтверждают расстановку.",
  };
  if (/двор|внутренн/.test(text)) return {
    key: "courtyard-use",
    situation: "Покупатель оценивает, как устроено пространство внутри жилого проекта.",
    functionalJob: "Понять, какие сценарии использования двора поддерживают заявленные характеристики.",
    desiredProgress: "Сопоставить устройство внутренней территории со своими повседневными маршрутами.",
    question: "Какие именно зоны и элементы благоустройства входят в состав двора?",
    evidenceGap: "Общее описание двора не раскрывает полный состав зон, оборудования и правила доступа.",
  };
  if (/зелён|парк|прогул/.test(text)) return {
    key: "outdoor-routine",
    situation: "Покупатель сравнивает варианты по доступу к местам для прогулок и отдыха.",
    functionalJob: "Проверить, насколько конкретная зелёная зона доступна по реальному пешеходному маршруту.",
    desiredProgress: "Понять, можно ли включить это место в регулярный маршрут.",
    question: "Как проходит пешеходный маршрут до указанной зелёной зоны и какие у него особенности?",
    evidenceGap: "Расстояние или время без сохранённой карты маршрута не раскрывает его путь и условия прохода.",
  };
  if (/образоват|школ|детск.*сад/.test(text)) return {
    key: "education-route",
    situation: "Покупатель оценивает доступность образовательной инфраструктуры.",
    functionalJob: "Уточнить конкретный объект и реальный маршрут до него.",
    desiredProgress: "Сопоставить подтверждённый маршрут с регулярными поездками.",
    question: "Какой именно образовательный объект имеется в виду и каким маршрутом до него идти?",
    evidenceGap: "Для полного ответа нужны точная идентификация объекта и подтверждённый пешеходный маршрут.",
  };
  if (/транспорт|останов/.test(text)) return {
    key: "city-travel",
    situation: "Покупатель сравнивает варианты по организации регулярных поездок по городу.",
    functionalJob: "Проверить расположение остановки или станции и доступные маршруты.",
    desiredProgress: "Понять, насколько транспортный вариант подходит нужным направлениям поездок.",
    question: "Какие маршруты доступны от указанной остановки и какова актуальная частота движения?",
    evidenceGap: "Наличие остановки не подтверждает направления маршрутов, расписание или частоту движения.",
  };
  if (/паркинг|парков/.test(text)) return {
    key: "car-storage",
    situation: "Покупатель выясняет, как организовано хранение автомобиля.",
    functionalJob: "Сопоставить тип парковки, доступность и условия пользования.",
    desiredProgress: "Понять реальные условия размещения автомобиля.",
    question: "Какой тип парковки предусмотрен и на каких условиях ей можно пользоваться?",
    evidenceGap: "Наличие парковочного решения не раскрывает тип места, доступность, стоимость и условия оформления.",
  };
  if (/отделк|ремонт/.test(text)) return {
    key: "post-handover-work",
    situation: "Покупатель сравнивает объём работ после передачи квартиры.",
    functionalJob: "Уточнить состав отделки и перечень работ, которые останутся после получения ключей.",
    desiredProgress: "Оценить предстоящие затраты времени и организационные задачи без расчёта неподтверждённых сумм.",
    question: "Какие материалы, работы и инженерные элементы входят в заявленную отделку?",
    evidenceGap: "Общее обозначение типа отделки не заменяет спецификацию материалов и состава работ.",
  };
  if (/медицин|поликлиник|больниц|аптек/.test(text)) return {
    key: "healthcare-access",
    situation: "Покупатель оценивает доступность медицинских услуг в окружении.",
    functionalJob: "Уточнить конкретное учреждение, его профиль и маршрут.",
    desiredProgress: "Понять, подходит ли расположение для нужных регулярных или плановых обращений.",
    question: "Какое именно учреждение находится поблизости и какие услуги оно оказывает?",
    evidenceGap: "Категория объекта не подтверждает его профиль, режим работы или доступность нужной услуги.",
  };
  return {
    key: `product-choice-${advantage.id}`,
    situation: "Покупатель сравнивает проекты по конкретной характеристике продукта.",
    functionalJob: `Понять практическое значение характеристики «${advantage.title.toLowerCase()}» для своего сценария.`,
    desiredProgress: "Сопоставить подтверждённую характеристику с личными критериями выбора.",
    question: `Какие дополнительные детали помогут оценить: «${advantage.title.toLowerCase()}»?`,
    evidenceGap: "Текущая характеристика объясняет общий признак, но не все детали его реализации и применимости.",
  };
}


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
  const uspHypotheses = positioning.filter((item) => item.supportingAdvantageIds.length > 0).map((item) => ({
    id: `usp-${item.audience.toLowerCase()}`, audience: item.audience,
    statement: `${item.title}: ${item.valueProposition}.`,
    supportingAdvantageIds: item.supportingAdvantageIds,
    qualification: "Рабочая гипотеза УТП на основе характеристик паспорта; не является доказанным превосходством над конкурентами.",
  }));
  const buyerHypothesisMap = new Map<string, BuyerJobHypothesis>();
  const taskByAdvantageId = new Map<string, BuyerTaskTemplate>();
  for (const advantage of [...advantages].sort((a, b) =>
    Number(b.strength === "DIRECT") - Number(a.strength === "DIRECT"))) {
    const task = buyerTaskForAdvantage(advantage);
    taskByAdvantageId.set(advantage.id, task);
    const previous = buyerHypothesisMap.get(task.key);
    buyerHypothesisMap.set(task.key, previous ? {
      ...previous,
      supportingAdvantageIds: unique([...previous.supportingAdvantageIds, advantage.id]),
      supportingFactIds: unique([...previous.supportingFactIds, ...(advantage.supportingFactIds ?? [])]),
    } : {
      id: `buyer-job-${task.key}`,
      situation: task.situation,
      functionalJob: task.functionalJob,
      desiredProgress: task.desiredProgress,
      supportingAdvantageIds: [advantage.id],
      supportingFactIds: [...(advantage.supportingFactIds ?? [])],
      basis: "PRODUCT_DERIVED_HYPOTHESIS",
      confidence: "LOW",
      validationStatus: "UNVALIDATED",
      limitations: [
        "Выведено из характеристик продукта, а не из наблюдений реальных покупателей.",
        "Не является подтверждённым ICP, частотой спроса или доказательством мотива конкретного человека.",
      ],
    });
  }
  const buyerHypotheses = [...buyerHypothesisMap.values()].slice(0, 4);
  const painObjectionHypotheses: BuyerPainObjectionHypothesis[] = buyerHypotheses.map((hypothesis) => {
    const related = advantages.filter((advantage) => hypothesis.supportingAdvantageIds.includes(advantage.id));
    const task = related.map((advantage) => taskByAdvantageId.get(advantage.id)).find(Boolean)!;
    return {
      id: `buyer-question-${hypothesis.id}`,
      buyerHypothesisId: hypothesis.id,
      question: task.question,
      supportingAdvantageIds: hypothesis.supportingAdvantageIds,
      supportingFactIds: hypothesis.supportingFactIds,
      evidenceGap: task.evidenceGap,
      status: "UNVALIDATED_HYPOTHESIS",
    };
  });
  const marketingHooks: MarketingHook[] = [...advantages]
    .sort((a, b) => Number(b.strength === "DIRECT") - Number(a.strength === "DIRECT"))
    .slice(0, 5)
    .map((advantage) => {
      const relatedTask = taskByAdvantageId.get(advantage.id);
      const sourceCharacteristic = characteristics.find((item) =>
        advantage.supportingCharacteristicIds.includes(item.id));
      return {
        id: `hook-${advantage.id}`,
        hook: sourceCharacteristic
          ? `${advantage.title}: ${asText(sourceCharacteristic.value)}`
          : advantage.explanation,
        buyerTask: relatedTask?.functionalJob ?? advantage.buyerRelevance,
        supportingAdvantageIds: [advantage.id],
        supportingFactIds: [...(advantage.supportingFactIds ?? [])],
        qualification: "Редакторская гипотеза на основе фактов паспорта; не подтверждает спрос, CTR или конверсию.",
      };
    });
  const diagnostics: ComplexMarketingProfile["diagnostics"][number][] = [];
  if (!characteristics.length) diagnostics.push({ code: "marketing_profile_no_characteristics", message: "В паспорте пока нет пригодных для маркетингового профиля характеристик с заполненными значениями." });  if (!buyerHypotheses.length) diagnostics.push({
    code: "marketing_profile_no_product_derived_buyer_hypotheses",
    message: "Недостаточно связанных преимуществ, чтобы сформировать даже предварительные продуктовые гипотезы задач покупателя.",
  });

  if (!advantages.length) diagnostics.push({ code: "marketing_profile_no_derived_advantages", message: "Характеристики сохранены, но для них пока нет правил преобразования в покупательские преимущества." });
  if (nearbyDestinations.some((item) => item.walkingMinutes === undefined && item.walkingDistanceMeters === undefined)) diagnostics.push({
    code: "nearby_destination_missing_walk_metric", message: "Для части объектов окружения не передано расстояние или время пешком; система не стала придумывать эти значения.",
  });
  const summaryParts = [passport.complex.name, passport.complex.city,
    characteristics.length ? `характеристик: ${characteristics.length}` : "",
    advantages.length ? `выделено преимуществ: ${advantages.length}` : ""].filter(Boolean);
  return {
    passportId: passport.passportId, passportVersion: options.passportVersion ?? 1,
    complexId: passport.complex.id, complexName: passport.complex.name, city: passport.complex.city,
    productSummary: summaryParts.join(" · "), characteristics, advantages, nearbyDestinations,
    positioning, uspHypotheses,
    buyerEvidenceStatus: "NOT_PROVIDED",
    buyerEvidenceNote: "В текущем профиле нет подтверждённых наблюдений покупателей, интервью, CRM-исходов или публичных buyer-voice сигналов. Ниже приведены только низкоуверенные гипотезы из характеристик продукта.",
    buyerHypotheses, painObjectionHypotheses, marketingHooks,
    leadMagnetFit: {
      primaryOffer: "DETAILED_COMPLEX_PRESENTATION",
      buyerValue: "Предложение получить подробную презентацию ЖК для самостоятельного изучения и сравнения; конкретное содержание и срок передачи не обещаются.",
      fulfilmentOwner: "OWNER",
      deliveryPromise: null,
      secondaryOffers: [],
    },
    diagnostics,
  };
}
