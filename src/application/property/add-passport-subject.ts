import { validatePropertyPassportDraft, type PropertyPassportDraft } from "../../domain/property-passport.js";

export interface AddPassportSubjectInput { passport: PropertyPassportDraft; buildingId?: string; buildingName?: string; lotReference?: string; createId: () => string; }
export interface AddPassportSubjectResult { passport: PropertyPassportDraft; buildingId: string; lotId?: string; }

export function addPassportSubject(input: AddPassportSubjectInput): AddPassportSubjectResult {
  const buildingId = input.buildingId?.trim() || undefined;
  const buildingName = input.buildingName?.trim() || undefined;
  const lotReference = input.lotReference?.trim() || undefined;
  if (buildingId && buildingName) throw new Error("Выберите существующий корпус или укажите новый, но не оба сразу.");
  if (!buildingId && !buildingName) throw new Error("Выберите корпус или укажите название нового корпуса.");
  if (buildingName && buildingName.length > 200) throw new Error("Название корпуса не должно превышать 200 символов.");
  if (lotReference && lotReference.length > 80) throw new Error("Номер квартиры не должен превышать 80 символов.");
  if (!buildingName && !lotReference) throw new Error("Для существующего корпуса укажите номер новой квартиры.");
  let targetBuildingId = buildingId;
  const buildings = [...input.passport.buildings];
  const lots = [...input.passport.lots];
  if (buildingName) {
    const normalizedName = buildingName.toLocaleLowerCase("ru-RU");
    if (buildings.some((item) => item.name.trim().toLocaleLowerCase("ru-RU") === normalizedName)) throw new Error("Корпус с таким названием уже есть в паспорте.");
    targetBuildingId = input.createId();
    buildings.push({ id: targetBuildingId, complexId: input.passport.complex.id, name: buildingName });
  } else if (!buildings.some((item) => item.id === targetBuildingId)) {
    throw new Error("Выбранный корпус не найден в текущей версии паспорта.");
  }
  let lotId: string | undefined;
  if (lotReference) {
    const normalizedReference = lotReference.toLocaleLowerCase("ru-RU");
    if (lots.some((item) => item.buildingId === targetBuildingId && item.unitReference.trim().toLocaleLowerCase("ru-RU") === normalizedReference)) throw new Error("Квартира с таким номером уже есть в выбранном корпусе.");
    lotId = input.createId();
    lots.push({ id: lotId, buildingId: targetBuildingId!, unitReference: lotReference });
  }
  const passport: PropertyPassportDraft = { ...input.passport, buildings, lots };
  const validation = validatePropertyPassportDraft(passport);
  if (validation.status === "BLOCKED") throw new Error("Новая структура не прошла проверку паспорта.");
  return { passport, buildingId: targetBuildingId!, ...(lotId ? { lotId } : {}) };
}
