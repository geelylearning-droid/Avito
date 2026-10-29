import type { ListingAnalysis } from "../analytics/analysis-engine.js";
import type { Property } from "../../domain/model.js";
import type { FunnelStage } from "../analytics/bottlenecks.js";

export type StrategyLever = "COVER" | "TITLE" | "OFFER" | "PRICE" | "PROMOTION" | "CRM_PROCESS" | "HOLD";

export interface AvitoStrategyDiagnosis {
  listingId: string;
  stage?: FunnelStage;
  diagnosis: string;
  primaryLevers: readonly StrategyLever[];
  avoid: readonly StrategyLever[];
  rationale: readonly string[];
  nextAction: string;
  needsExperiment: boolean;
}

export function diagnoseAvitoStrategy(input: {
  analysis: ListingAnalysis;
  property: Property;
}): AvitoStrategyDiagnosis {
  const weak = input.analysis.weakest;
  if (!weak) {
    return {
      listingId: input.analysis.listingId,
      diagnosis: "Недостаточно подтвержденных данных для выбора узкого места.",
      primaryLevers: ["HOLD"], avoid: ["PRICE", "PROMOTION"],
      rationale: ["Не усиливать трафик и не менять цену без измеримого узкого места."],
      nextAction: "Продолжить сбор статистики и сохранить текущую конфигурацию объявления.",
      needsExperiment: false,
    };
  }

  const common = { listingId: input.analysis.listingId, stage: weak.stage, needsExperiment: true };
  switch (weak.stage) {
    case "IMPRESSION_TO_VIEW":
      return {...common,
        diagnosis: "Объявление получает показы, но хуже сопоставимых объектов превращает их в просмотры.",
        primaryLevers: ["COVER","TITLE"], avoid: ["PROMOTION","PRICE"],
        rationale: ["Проблема возникает до открытия карточки.", "Платное увеличение показов не исправляет слабый вход в карточку."],
        nextAction: "Сначала протестировать один элемент первого экрана: обложку или заголовок; продвижение не увеличивать до улучшения CTR.",
      };
    case "VIEW_TO_CONTACT":
      return {...common,
        diagnosis: "Карточку открывают, но она хуже сопоставимых объектов превращает просмотры в обращения.",
        primaryLevers: ["OFFER"], avoid: ["PROMOTION"],
        rationale: ["Трафик уже доходит до карточки, поэтому приоритет — ценность оффера, первые строки, галерея и CTA.", "Дополнительный трафик масштабирует текущую слабую конверсию."],
        nextAction: "Проверить оффер и презентацию карточки; цену рассматривать только после подтверждения ценового разрыва отдельными рыночными данными.",
      };
    case "CONTACT_TO_QUALIFIED":
      return {...common,
        diagnosis: "Объявление генерирует обращения, но качество лидов ниже сопоставимого уровня.",
        primaryLevers: ["OFFER","CRM_PROCESS"], avoid: ["PROMOTION","PRICE"],
        rationale: ["Нужно отделить ошибку позиционирования от ошибки квалификации CRM."],
        nextAction: "Сверить обещания объявления с целевой аудиторией и причины дисквалификации лидов до изменения бюджета.",
      };
    default:
      return {...common,
        diagnosis: "Основная потеря происходит после получения качественного лида, поэтому карточка Авито не является первым кандидатом на изменение.",
        primaryLevers: ["CRM_PROCESS"], avoid: ["TITLE","COVER","PROMOTION"],
        rationale: ["Узкое место находится ниже рекламной части воронки."],
        nextAction: "Разобрать CRM-причины потерь на этом этапе и только после подтверждения причины формировать изменение объявления.",
      };
  }
}
