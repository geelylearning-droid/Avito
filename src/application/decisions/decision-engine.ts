import { randomUUID } from "node:crypto";
import type { Decision, ISODateTime, UUID } from "../../domain/model.js";
import type { BottleneckSignal, FunnelStage } from "../analytics/bottlenecks.js";

export interface DecisionContext {
  listingId: UUID;
  signal: BottleneckSignal;
  createdAt: ISODateTime;
  policyVersion: string;
}

const stageActions: Record<FunnelStage, { problem: string; hypothesis: string; action: string }> = {
  IMPRESSION_TO_VIEW: {
    problem: "Низкая конверсия из показов в просмотры относительно сопоставимой когорты",
    hypothesis: "Первый экран карточки может быть менее привлекательным для целевой аудитории",
    action: "Подготовить контролируемый тест обложки и заголовка, меняя один фактор за эксперимент",
  },
  VIEW_TO_CONTACT: {
    problem: "Низкая конверсия из просмотров в обращения относительно сопоставимой когорты",
    hypothesis: "Карточка может недостаточно ясно передавать ценность объекта или содержать барьер для обращения",
    action: "Провести аудит оффера, первых строк, галереи, цены и CTA; выбрать один фактор для теста",
  },
  CONTACT_TO_QUALIFIED: {
    problem: "Низкая доля квалифицированных лидов среди обращений",
    hypothesis: "Объявление может привлекать неподходящую аудиторию или квалификация лидов требует проверки",
    action: "Проверить сегмент, обещания карточки и критерии квалификации в CRM до изменения рекламы",
  },
  QUALIFIED_TO_VIEWING: {
    problem: "Низкая конверсия квалифицированных лидов в просмотр объекта",
    hypothesis: "Потеря может происходить после Авито: скорость ответа, коммуникация или условия показа",
    action: "Проверить CRM-воронку, скорость первого ответа и причины отказа от просмотра",
  },
  VIEWING_TO_RESERVATION: {
    problem: "Низкая конверсия просмотров объекта в бронирование",
    hypothesis: "Причина может находиться в цене, состоянии объекта, ожиданиях клиента или работе после просмотра",
    action: "Разобрать причины отказов после просмотра и сопоставить объект с аналогами",
  },
  RESERVATION_TO_DEAL: {
    problem: "Низкая конверсия бронирований в сделки",
    hypothesis: "Потери могут происходить на финансовом, юридическом или операционном этапе",
    action: "Провести разбор сорванных броней по CRM; не менять карточку без подтверждения причины",
  },
};

export function decisionFromBottleneck(context: DecisionContext): Decision | undefined {
  const { signal } = context;
  if (signal.confidence === "INSUFFICIENT_DATA" || signal.relativeGap === undefined || signal.relativeGap >= 0) return undefined;

  const template = stageActions[signal.stage];
  const confidence = signal.confidence === "HIGH" ? 0.85 : signal.confidence === "MEDIUM" ? 0.7 : 0.5;

  return {
    id: randomUUID(),
    listingId: context.listingId,
    problem: template.problem,
    evidence: [{
      kind: "cohort_funnel_gap",
      reference: signal.stage,
      value: {
        listingRate: signal.listingRate,
        cohortRate: signal.cohortRate,
        relativeGap: signal.relativeGap,
        sampleConfidence: signal.confidence,
      },
    }],
    hypothesis: template.hypothesis,
    recommendedAction: {
      type: "RECOMMENDATION_ONLY",
      action: template.action,
      mutationAllowed: false,
    },
    expectedEffect: {
      direction: "improve_stage_conversion",
      stage: signal.stage,
      magnitude: "unknown_until_experiment",
    },
    confidence,
    risk: "LOW",
    autonomyLevel: "L1",
    measurementPlan: {
      method: "controlled_experiment_or_before_after_with_comparable_period",
      primaryMetric: signal.stage,
      changeOneFactorAtATime: true,
      controlFor: ["price", "promotion", "listing_age", "seasonality", "weekday", "property_changes"],
    },
    rollbackCondition: {
      rule: "stop_or_revert_if_primary_metric_deteriorates_materially_or_compliance_risk_appears",
    },
    policyVersion: context.policyVersion,
    createdAt: context.createdAt,
  };
}
