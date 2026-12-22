import type {
  PropertyPassportDraft,
  PropertyPassportVersion,
  PassportFactObservation,
} from "../../domain/property-passport.js";
import type { CopyVariant, CopywriterModel } from "./ai-copywriter.js";
import { preparePassportNewBuildCopywriterInput } from "./passport-newbuild-copywriter.js";
import { createReviewedVariants, rankReviewedVariants } from "./content-pipeline.js";
import { buildListingDocx } from "../../integrations/content-export/docx-listing-export.js";

/**
 * One deterministic, in-memory acceptance path for the first new-build listing.
 * Every fact is explicitly synthetic and operator-confirmed only inside this
 * fixture. The fixture never writes to the production passport store or publishes.
 */
const AS_OF = "2026-12-19T10:00:00.000Z";
const OWNER = "synthetic-demo-owner";
const PASSPORT_ID = "synthetic-passport-north-garden";
const COMPLEX_ID = "synthetic-complex-north-garden";
const BUILDING_ID = "synthetic-building-1";
const LOT_ID = "synthetic-lot-42";

function makeFact(input: {
  id: string;
  key: string;
  scope: PassportFactObservation["scope"];
  subjectId: string;
  value: string | number;
  evidenceId: string;
}): PassportFactObservation {
  return {
    id: input.id,
    factKey: input.key,
    scope: input.scope,
    subjectId: input.subjectId,
    rawValue: input.value,
    normalizedValue: input.value,
    sourceId: "synthetic-operator-source",
    evidenceId: input.evidenceId,
    status: "OPERATOR_CONFIRMED",
    extractionMethod: "MANUAL",
    confidence: 1,
    observedAt: AS_OF,
    reviewedBy: OWNER,
    reviewedAt: AS_OF,
  };
}

export function createSyntheticFirstListingPassport(): PropertyPassportVersion {
  const facts: PassportFactObservation[] = [
    makeFact({ id: "fact-complex-name", key: "complex.name", scope: "COMPLEX", subjectId: COMPLEX_ID, value: "ЖК «Северный сад»", evidenceId: "evidence-complex-name" }),
    makeFact({ id: "fact-building-floors", key: "building.floors_total", scope: "BUILDING", subjectId: BUILDING_ID, value: 18, evidenceId: "evidence-building-floors" }),
    makeFact({ id: "fact-lot-type", key: "lot.property_type", scope: "LOT", subjectId: LOT_ID, value: "apartment", evidenceId: "evidence-lot-type" }),
    makeFact({ id: "fact-lot-rooms", key: "lot.rooms", scope: "LOT", subjectId: LOT_ID, value: 2, evidenceId: "evidence-lot-rooms" }),
    makeFact({ id: "fact-lot-area", key: "lot.total_area", scope: "LOT", subjectId: LOT_ID, value: 54.6, evidenceId: "evidence-lot-area" }),
    makeFact({ id: "fact-lot-floor", key: "lot.floor", scope: "LOT", subjectId: LOT_ID, value: 7, evidenceId: "evidence-lot-floor" }),
    makeFact({ id: "fact-lot-layout", key: "lot.layout", scope: "LOT", subjectId: LOT_ID, value: "кухня-гостиная и две отдельные спальни", evidenceId: "evidence-lot-layout" }),
    makeFact({ id: "fact-lot-loggia", key: "lot.loggia", scope: "LOT", subjectId: LOT_ID, value: "лоджия", evidenceId: "evidence-lot-loggia" }),
  ];
  const evidence = facts.map((fact) => ({
    id: fact.evidenceId,
    sourceId: "synthetic-operator-source",
    locatorKind: "MANUAL_CONFIRMATION" as const,
    locator: "synthetic-fixture://" + fact.id,
    excerpt: "Вымышленное значение для локального acceptance-теста; не является сведением о реальном ЖК.",
  }));
  const presentationArtifactId = "synthetic-presentation-artifact";
  const draft: PropertyPassportDraft = {
    schemaVersion: "1.1",
    passportId: PASSPORT_ID,
    createdAt: AS_OF,
    complex: { id: COMPLEX_ID, name: "ЖК «Северный сад»", city: "Воронеж" },
    buildings: [{ id: BUILDING_ID, complexId: COMPLEX_ID, name: "Корпус 1" }],
    lots: [{ id: LOT_ID, buildingId: BUILDING_ID, unitReference: "Квартира 42 (синтетическая)" }],
    sources: [{
      id: "synthetic-operator-source",
      kind: "OPERATOR",
      authority: "OPERATOR_CONFIRMATION",
      evidenceClass: "E",
      title: "Синтетический источник тестовых данных",
      accessStatus: "ALLOWED",
      registeredAt: AS_OF,
    }],
    artifacts: [{
      id: presentationArtifactId,
      sourceId: "synthetic-operator-source",
      storageRef: "artifact:synthetic-presentation",
      mediaType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      sha256: "a".repeat(64),
      byteSize: 1,
      capturedAt: AS_OF,
    }],
    evidence,
    facts,
    applicability: [
      {
        id: "applicability-complex-name-to-lot",
        factId: "fact-complex-name",
        targetScope: "LOT",
        targetSubjectIds: [LOT_ID],
        evidenceId: "evidence-complex-name",
        rationale: "Название ЖК относится к выбранной квартире в составе этого комплекса.",
        reviewedBy: OWNER,
        reviewedAt: AS_OF,
      },
      {
        id: "applicability-building-floors-to-lot",
        factId: "fact-building-floors",
        targetScope: "LOT",
        targetSubjectIds: [LOT_ID],
        evidenceId: "evidence-building-floors",
        rationale: "Этажность корпуса относится к выбранной квартире этого корпуса.",
        reviewedBy: OWNER,
        reviewedAt: AS_OF,
      },
    ],
    media: [{
      id: "synthetic-owner-selected-presentation",
      subjectScope: "COMPLEX",
      subjectId: COMPLEX_ID,
      kind: "PRESENTATION",
      sourceId: "synthetic-operator-source",
      artifactId: presentationArtifactId,
      rightsStatus: "CONFIRMED",
      rightsConfirmedBy: OWNER,
      rightsConfirmedAt: AS_OF,
      displayLabel: "Подробная презентация ЖК — синтетический макет",
      leadMagnet: {
        deliverableSummary: "Подробная презентация проекта с планировками и описанием инфраструктуры. Синтетический макет для теста, не реальный файл для покупателя.",
      },
    }],
  };
  return {
    id: "synthetic-passport-version-1",
    passportId: PASSPORT_ID,
    version: 1,
    status: "DRAFT",
    snapshot: draft,
    createdAt: AS_OF,
    createdBy: OWNER,
  };
}

class SyntheticPassportCopywriter implements CopywriterModel {
  async generate(input: Parameters<CopywriterModel["generate"]>[0]): Promise<CopyVariant[]> {
    const variants: Partial<Record<CopyVariant["angle"], CopyVariant>> = {
      FACT_FIRST: {
        angle: "FACT_FIRST",
        title: "Две отдельные спальни в ЖК «Северный сад»",
        description: "В ЖК «Северный сад» планировка объединяет кухню-гостиную и две отдельные спальни — личные комнаты не приходится совмещать с общей зоной. Запросите подробную презентацию ЖК в чате Авито.",
        usedFactKeys: ["complex", "lot.layout"],
        strategyMap: {
          buyerNeed: "Разделить личные комнаты и общее пространство семьи.",
          primaryArgument: "Две отдельные спальни отделены от общей кухни-гостиной.",
          supportingFactKeys: ["lot.layout"],
          objectionAddressed: null,
          narrativeLogic: "Сначала показать разделение личных и общих зон, затем обозначить персональное сопровождение и предложить подробную презентацию проекта.",
          referencePattern: "CONCISE_FACTUAL",
          trustPattern: "CIAN_EXPERT",
        },
      },
      LIFESTYLE: {
        angle: "LIFESTYLE",
        title: "Лоджия и отдельные спальни — ЖК «Северный сад»",
        description: "В ЖК «Северный сад» планировка позволяет разделить кухню-гостиную и две отдельные спальни. Лоджию можно использовать как дополнительное пространство в повседневных сценариях. Запросите подробную презентацию ЖК в чате Авито.",
        usedFactKeys: ["complex", "lot.layout", "lot.loggia"],
        strategyMap: {
          buyerNeed: "Сохранить общее пространство и отдельные личные зоны.",
          primaryArgument: "Общая кухня-гостиная сочетается с двумя отдельными спальнями и лоджией.",
          supportingFactKeys: ["lot.layout", "lot.loggia"],
          objectionAddressed: null,
          narrativeLogic: "Показать повседневные сценарии общей зоны, личных комнат и лоджии, затем обозначить персональное сопровождение и предложить презентацию.",
          referencePattern: "CONCISE_FACTUAL",
          trustPattern: "CIAN_EXPERT",
        },
      },
      INVESTMENT: {
        angle: "INVESTMENT",
        title: "Планировка с двумя спальнями — ЖК «Северный сад»",
        description: "В ЖК «Северный сад» подтверждена планировка с двумя отдельными спальнями и кухней-гостиной. Эти характеристики описывают конфигурацию квартиры, но сами по себе не подтверждают арендный спрос или доходность. Запросите подробную презентацию ЖК в чате Авито.",
        usedFactKeys: ["complex", "lot.layout"],
        strategyMap: {
          buyerNeed: "Понять, какие параметры объекта подтверждены до финансовой оценки.",
          primaryArgument: "Паспорт подтверждает конфигурацию, но не содержит данных для расчёта доходности.",
          supportingFactKeys: ["lot.layout"],
          objectionAddressed: null,
          narrativeLogic: "Отделить известную конфигурацию от отсутствующих финансовых показателей, затем обозначить ответственного специалиста и презентацию.",
          referencePattern: "CONCISE_FACTUAL",
          trustPattern: "CIAN_EXPERT",
        },
      },
    };
    return input.requiredAngles.map((angle) => {
      const variant = variants[angle];
      if (!variant) throw new Error("Missing synthetic variant for " + angle);
      if (variant.usedFactKeys.some((key) => !(key in input.allowedFacts))) {
        throw new Error("Synthetic variant references a fact outside the passport-derived allowlist.");
      }
      const result = structuredClone(variant);
      if (input.brokerPersona) {
        const { fullName, role, responsibility } = input.brokerPersona;
        const brokerSentence = `С выбором помогает ${fullName}, ${role}: она ${responsibility}.`;
        const presentationCta = "Запросите подробную презентацию ЖК в чате Авито.";
        if (result.description.endsWith(presentationCta)) {
          result.description = result.description.slice(0, -presentationCta.length).trimEnd() + " " + brokerSentence + " " + presentationCta;
        }
      }
      return result;
    });
  }
}

export async function runPassportBackedSyntheticFirstListing(brokerPersona = {
  fullName: "Анна Соколова",
  role: "брокер по новостройкам",
  responsibility: "разбирает планировки и помогает сопоставить требования покупателя с характеристиками квартиры",
}) {
  const version = createSyntheticFirstListingPassport();
  const prepared = preparePassportNewBuildCopywriterInput({
    version,
    selectedLotId: LOT_ID,
    constructionStage: "UNDER_CONSTRUCTION",
    audience: "Семья, которой нужны отдельные спальни и общее пространство.",
    brokerPersona,
    buyerBrief: {
      audienceContext: "Семья, которой нужны отдельные спальни и общее пространство.",
      primaryGoal: "Разделить личные комнаты и общее пространство семьи.",
      hardRequirements: ["Две отдельные спальни", "Общая кухня-гостиная"],
      preferences: ["Лоджия"],
      concerns: ["Какие характеристики подтверждены документально?"],
    },
  });
  if (prepared.status !== "READY_TO_GENERATE" || !prepared.input) {
    throw new Error("Synthetic passport did not prepare a copywriter input: " + prepared.issues.map((issue) => issue.code).join(", "));
  }
  const variants = rankReviewedVariants(
    await createReviewedVariants(new SyntheticPassportCopywriter(), prepared.input),
    prepared.input.buyerBrief,
  );
  if (variants.length === 0) throw new Error("Synthetic passport produced no reviewed listing variants.");
  const primary = variants[0]!;
  const docx = buildListingDocx({
    title: "СИНТЕТИЧЕСКИЕ ДАННЫЕ — НЕ ДЛЯ ПУБЛИКАЦИИ · " + primary.content.title,
    description: primary.content.description,
    displayedCharacteristics: prepared.input.displayedCharacteristics ?? [],
  });
  return {
    label: "СИНТЕТИЧЕСКИЕ ДАННЫЕ — НЕ ДЛЯ ПУБЛИКАЦИИ",
    passport: {
      id: version.passportId,
      version: version.version,
      status: version.status,
      validation: prepared.issues,
    },
    selectedLotId: prepared.selectedLotId,
    factLineage: prepared.input.facts.map((fact) => ({
      key: fact.key,
      sourceRecordId: fact.provenance.sourceRecordId,
      passportId: fact.provenance.passportId,
      passportVersion: fact.provenance.passportVersion,
      passportScope: fact.provenance.passportScope,
      passportSubjectId: fact.provenance.passportSubjectId,
    })),
    listing: {
      title: primary.content.title,
      description: primary.content.description,
      angle: primary.angle,
      complianceStatus: primary.content.complianceStatus,
      critique: primary.critique,
      acceptance: primary.newBuildAcceptance,
      variants: variants.map((item) => ({
        angle: item.angle,
        strategyMap: item.content.generator?.strategyMap,
        title: item.content.title,
        description: item.content.description,
        complianceStatus: item.content.complianceStatus,
        critique: item.critique,
        acceptance: item.newBuildAcceptance,
      })),
    },
    export: {
      filename: "synthetic-first-listing.docx",
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      bytes: docx,
    },
    persisted: false,
    published: false,
    note: "Локальный acceptance-сценарий: паспорт → выбранная квартира → Copy Critic и New Build Acceptance → редактируемый DOCX. Никаких внешних API, production-записей или публикаций.",
  };
}
