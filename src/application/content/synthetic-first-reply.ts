export interface SyntheticFirstReply {
  readiness: "SYNTHETIC_REPLY_ONLY";
  triggerCodeword: "ПЛАН" | "СРАВНЕНИЕ";
  acknowledgement: string;
  deliveredBeforeQualification: true;
  deliverable: {
    title: string;
    status: "SIMULATED_IN_CHAT";
    contents: Array<{ label: string; value: string }>;
    limitations: string[];
  };
  qualificationQuestionAfterDelivery: string;
  message: string;
}

type Fact = { key: string; value: string | number };

function factValue(facts: readonly Fact[], key: string): string {
  const fact = facts.find((item) => item.key === key);
  if (!fact) throw new Error("Missing synthetic first-reply fact: " + key);
  return String(fact.value);
}

/**
 * Builds a fictional, deterministic first-response package for the local demo.
 * The package demonstrates fulfilment-before-qualification; it is not a real asset.
 */
export function buildSyntheticFirstReply(input: {
  scenarioId: "first-home" | "family" | "investor-incomplete" | "finished-ready";
  leadMagnetTitle: string;
  facts: readonly Fact[];
}): SyntheticFirstReply {
  let triggerCodeword: SyntheticFirstReply["triggerCodeword"];
  let acknowledgement: string;
  let contents: SyntheticFirstReply["deliverable"]["contents"];
  let limitations: string[];
  let qualificationQuestionAfterDelivery: string;

  if (input.scenarioId === "first-home") {
    triggerCodeword = "ПЛАН";
    acknowledgement = "Понял: сначала важно увидеть конфигурацию квартиры и разобраться, что означает указанная отделка.";
    contents = [
      { label: "Кухня-гостиная", value: factValue(input.facts, "kitchenAreaM2") + " м²" },
      { label: "Отдельная спальня", value: factValue(input.facts, "bedroomAreaM2") + " м²" },
      { label: "Тип отделки", value: factValue(input.facts, "finish") },
    ];
    limitations = ["Состав работ и материалов по черновой отделке не раскрыт в этом синтетическом примере."];
    qualificationQuestionAfterDelivery = "Что важнее проверить следующим шагом: состав отделки или предварительный ипотечный платёж?";
  } else if (input.scenarioId === "family") {
    triggerCodeword = "ПЛАН";
    acknowledgement = "Понял: отправляю схему, чтобы можно было отдельно оценить личные комнаты и общую зону.";
    contents = [
      { label: "Кухня-гостиная", value: factValue(input.facts, "kitchenLivingAreaM2") + " м²" },
      { label: "Первая спальня", value: factValue(input.facts, "bedroomOneAreaM2") + " м²" },
      { label: "Вторая спальня", value: factValue(input.facts, "bedroomTwoAreaM2") + " м²" },
      { label: "Отделка", value: factValue(input.facts, "finish") },
    ];
    limitations = ["Фактические размеры мебели и возможность её размещения этим примером не подтверждаются."];
    qualificationQuestionAfterDelivery = "Какую зону хотите проверить по расстановке мебели в первую очередь?";
  } else if (input.scenarioId === "finished-ready") {
    triggerCodeword = "ПЛАН";
    acknowledgement = "Понял: сначала покажу подтверждённые элементы отделки и комплектации.";
    contents = [
      { label: "Отделка", value: factValue(input.facts, "finish") },
      { label: "Пол", value: factValue(input.facts, "floorFinish") },
      { label: "Стены", value: factValue(input.facts, "wallFinish") },
      { label: "Кухня", value: factValue(input.facts, "kitchen") },
      { label: "Бытовая техника", value: factValue(input.facts, "appliances") },
    ];
    limitations = ["Бытовая техника не включена; остальные элементы комплектации перечислены только в пределах переданных фактов."];
    qualificationQuestionAfterDelivery = "Какой элемент отделки или комплектации важно проверить подробнее?";
  } else {
    triggerCodeword = "СРАВНЕНИЕ";
    acknowledgement = "Понял: сначала покажу, какие исходные данные уже есть и чего не хватает для расчёта.";
    contents = [
      { label: "Цена объекта", value: Number(factValue(input.facts, "priceRubles")).toLocaleString("ru-RU") + " ₽" },
      { label: "Площадь", value: factValue(input.facts, "areaM2") + " м²" },
      { label: "Этаж", value: factValue(input.facts, "floor") + " из " + factValue(input.facts, "floorsTotal") },
      { label: "Расстояние до университета", value: factValue(input.facts, "universityDistanceM") + " м (метод измерения не указан)" },
      { label: "Не хватает данных", value: "арендная ставка, вакантность, налоги, расходы на управление и содержание" },
    ];
    limitations = [
      "Арендная ставка и вакантность не подтверждены.",
      "Доходность, окупаемость и инвестиционный результат не рассчитываются и не предполагаются.",
    ];
    qualificationQuestionAfterDelivery = "Есть ли у вас целевая арендная ставка, которую нужно проверить по актуальному источнику?";
  }

  const message = [
    acknowledgement,
    input.leadMagnetTitle + ":",
    ...contents.map((item) => item.label + " — " + item.value),
    ...limitations.map((item) => "Важно: " + item),
    "Это синтетический пример ответа, а не реальный файл или подтверждение готовности материала.",
  ].join("\n");

  return {
    readiness: "SYNTHETIC_REPLY_ONLY",
    triggerCodeword,
    acknowledgement,
    deliveredBeforeQualification: true,
    deliverable: {
      title: input.leadMagnetTitle,
      status: "SIMULATED_IN_CHAT",
      contents,
      limitations,
    },
    qualificationQuestionAfterDelivery,
    message,
  };
}
