export type DocxPassportFieldScope = "COMPLEX" | "BUILDING" | "LOT";

export interface DocxPassportFieldSuggestion {
  scope: DocxPassportFieldScope;
  fieldKey: string;
  label: string;
}

const RULES: readonly (DocxPassportFieldSuggestion & { aliases: readonly string[] })[] = [
  { aliases: ["площадь", "общая площадь", "общая площадь м2", "общая площадь м 2", "общая площадь кв м", "площадь квартиры", "общая площадь квартиры", "площадь м2", "площадь м 2", "площадь квартиры м2", "общая площадь квартиры м2", "площадь кв м", "площадь квартиры кв м", "общая площадь квартиры кв м"], scope: "LOT", fieldKey: "property.area", label: "Площадь квартиры" },
  { aliases: ["количество комнат", "число комнат", "комнатность", "комнаты", "кол во комнат"], scope: "LOT", fieldKey: "property.rooms", label: "Количество комнат" },
  { aliases: ["цена", "цена квартиры", "цена за квартиру", "цена лота", "стоимость", "стоимость квартиры", "стоимость лота", "цена квартиры руб", "стоимость квартиры руб"], scope: "LOT", fieldKey: "property.price", label: "Цена квартиры" },
  { aliases: ["валюта", "валюта цены", "валюта стоимости"], scope: "LOT", fieldKey: "property.currency", label: "Валюта цены" },
  { aliases: ["название квартиры", "тип квартиры", "тип помещения"], scope: "LOT", fieldKey: "property.name", label: "Название / тип квартиры" },
  { aliases: ["описание квартиры", "описание лота"], scope: "LOT", fieldKey: "property.description", label: "Описание квартиры" },
  { aliases: ["город квартиры", "город расположения квартиры"], scope: "LOT", fieldKey: "property.city", label: "Город квартиры" },
  { aliases: ["адрес квартиры", "улица квартиры"], scope: "LOT", fieldKey: "property.street", label: "Адрес квартиры" },
  { aliases: ["застройщик", "девелопер", "наименование застройщика"], scope: "COMPLEX", fieldKey: "property.developer", label: "Застройщик" },
  { aliases: ["название жк", "наименование жк", "жк", "жилой комплекс", "название жилого комплекса", "название проекта", "наименование проекта"], scope: "COMPLEX", fieldKey: "property.name", label: "Название ЖК" },
  { aliases: ["описание жк", "описание жилого комплекса", "описание проекта"], scope: "COMPLEX", fieldKey: "property.description", label: "Описание ЖК" },
  { aliases: ["город жк", "город расположения жк"], scope: "COMPLEX", fieldKey: "property.city", label: "Город ЖК" },
  { aliases: ["адрес жк", "адрес жилого комплекса", "улица жк"], scope: "COMPLEX", fieldKey: "property.street", label: "Адрес ЖК" },
  { aliases: ["индекс жк", "почтовый индекс жк"], scope: "COMPLEX", fieldKey: "property.postal_code", label: "Индекс ЖК" },
  { aliases: ["корпус", "название корпуса", "наименование корпуса", "номер корпуса"], scope: "BUILDING", fieldKey: "property.name", label: "Название корпуса" },
  { aliases: ["описание корпуса"], scope: "BUILDING", fieldKey: "property.description", label: "Описание корпуса" },
  { aliases: ["город корпуса"], scope: "BUILDING", fieldKey: "property.city", label: "Город корпуса" },
  { aliases: ["адрес корпуса", "улица корпуса"], scope: "BUILDING", fieldKey: "property.street", label: "Адрес корпуса" },
];

function normalizeLabel(label: string): string {
  return label
    .toLocaleLowerCase("ru")
    .replace(/ё/g, "е")
    .replace(/[²]/g, "2")
    .replace(/[.,:;()№₽]/g, " ")
    .replace(/[-–—]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Suggest only complete, recognized labels. No prefix matching: "площадь кухни"
 * and "цена за м²" must not map to total apartment area or price.
 */
export function suggestDocxPassportField(label: string | null | undefined): DocxPassportFieldSuggestion | undefined {
  const normalized = normalizeLabel(String(label ?? ""));
  if (!normalized) return undefined;

  const withoutTrailingUnit = normalized.replace(/\s+(?:м2|кв м|руб(?:ль|ля|лей)?|р)$/u, "").trim();
  const candidates = new Set([normalized, withoutTrailingUnit]);

  for (const rule of RULES) {
    if (rule.aliases.some((alias) => candidates.has(alias))) {
      return { scope: rule.scope, fieldKey: rule.fieldKey, label: rule.label };
    }
  }
  return undefined;
}


export interface DocxPassportInlineLabelValue {
  label: string;
  value: string;
  suggestion: DocxPassportFieldSuggestion;
}

/** Recognizes an exact supported label followed by a colon and a non-empty value. */
export function parseDocxPassportInlineLabelValue(
  text: string | null | undefined,
): DocxPassportInlineLabelValue | undefined {
  const source = String(text ?? "");
  const separators = [source.indexOf(":"), source.indexOf("：")].filter((index) => index >= 0);
  if (separators.length === 0) return undefined;
  const separatorIndex = Math.min(...separators);
  const label = source.slice(0, separatorIndex).trim();
  const value = source.slice(separatorIndex + 1).trim();
  if (!label || !value) return undefined;
  const suggestion = suggestDocxPassportField(label);
  return suggestion ? { label, value, suggestion } : undefined;
}
