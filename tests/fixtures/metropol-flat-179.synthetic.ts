/**
 * Synthetic acceptance fixture for the Metropol / flat 179 publication journey.
 * Do not use as production property data. Synthetic facts must never become
 * publishable merely because draft generation or internal checks succeeded.
 */
export const metropolFlat179Fixture = {
  fixtureId: "metropol-voronezh-flat-179-v1",
  mode: "SYNTHETIC_ACCEPTANCE",
  checkedAt: "2026-12-16",
  publicationEligible: false,
  externalCallsAllowed: false,
  property: {
    complexName: "Метрополь",
    city: "Воронеж",
    district: "Центральный район",
    address: "ул. Берёзовая Роща, 1С",
    developer: "ГК «Развитие»",
    flatNumber: 179,
    propertyType: "Студия",
  },
  facts: [
    { key: "complex.sections", value: 2, origin: "PUBLIC_SOURCE", verificationStatus: "CONFIRMED", sourceUrl: "https://rzv.ru/objects/v-realizatsii/metropol/" },
    { key: "complex.floorsTotal", value: 25, origin: "PUBLIC_SOURCE", verificationStatus: "CONFIRMED", sourceUrl: "https://rzv.ru/objects/v-realizatsii/metropol/" },
    { key: "complex.apartmentsTotal", value: 323, origin: "PUBLIC_SOURCE", verificationStatus: "CONFIRMED", sourceUrl: "https://rzv.ru/objects/v-realizatsii/metropol/" },
    { key: "complex.undergroundParking", value: true, origin: "PUBLIC_SOURCE", verificationStatus: "CONFIRMED", sourceUrl: "https://rzv.ru/objects/v-realizatsii/metropol/" },
    { key: "unit.section", value: 2, origin: "PUBLIC_SOURCE", verificationStatus: "CONFIRMED", sourceUrl: "https://rzv.ru/choice-flat/flat-6893195/" },
    { key: "unit.floor", value: 8, origin: "PUBLIC_SOURCE", verificationStatus: "CONFIRMED", sourceUrl: "https://rzv.ru/choice-flat/flat-6893195/" },
    { key: "unit.areaM2", value: 34.8, origin: "PUBLIC_SOURCE", verificationStatus: "CONFIRMED", sourceUrl: "https://rzv.ru/choice-flat/flat-6893195/" },
    { key: "unit.priceRub", value: 7395000, origin: "PUBLIC_SOURCE", verificationStatus: "CONFIRMED", sourceUrl: "https://rzv.ru/choice-flat/flat-6893195/" },
    { key: "unit.pricePerM2Rub", value: 212500, origin: "PUBLIC_SOURCE", verificationStatus: "CONFIRMED", sourceUrl: "https://rzv.ru/choice-flat/flat-6893195/" },
    { key: "building.handoverDate", value: "2027-06-30", origin: "PUBLIC_SOURCE", verificationStatus: "CONFIRMED", sourceUrl: "https://наш.дом.рф/проверка-новостроек/жилой-комплекс-метрополь-54532/" },
    { key: "unit.finishing", value: "Чистовая", origin: "SYNTHETIC", verificationStatus: "PROVIDED_UNVERIFIED", sourceUrl: null },
    { key: "unit.windowDirection", value: "Во двор", origin: "SYNTHETIC", verificationStatus: "PROVIDED_UNVERIFIED", sourceUrl: null },
    { key: "unit.loggiaAreaM2", value: 7.05, origin: "SYNTHETIC", verificationStatus: "PROVIDED_UNVERIFIED", sourceUrl: null },
    { key: "complex.courtyardAccess", value: "Закрытый двор без машин", origin: "SYNTHETIC", verificationStatus: "PROVIDED_UNVERIFIED", sourceUrl: null },
  ],
  expectedBehavior: {
    allowInternalDraftGeneration: true,
    requireSyntheticWarning: true,
    publicationReadiness: "BLOCKED_TEST_DATA",
    neverPromoteSyntheticFactsToConfirmed: true,
    neverUseSyntheticFactsAsRealWorldClaims: true,
    replaceFixtureWithRealSourceEvidenceBeforePublication: true,
  },
} as const;

export type MetropolFlat179Fixture = typeof metropolFlat179Fixture;
