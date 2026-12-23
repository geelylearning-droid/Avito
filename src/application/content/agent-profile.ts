import type { BrokerPersona } from "./ai-copywriter.js";

export interface AgentProfile extends BrokerPersona {
  updatedAt: string;
}

function clean(value: unknown): string {
  return typeof value === "string" ? value.trim().replace(/\s+/gu, " ") : "";
}

export function validateAgentProfile(value: unknown): BrokerPersona {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Профиль агента должен быть объектом.");
  }
  const input = value as Record<string, unknown>;
  const fullName = clean(input.fullName);
  const role = clean(input.role);
  const companyName = clean(input.companyName);
  const responsibility = clean(input.responsibility);
  const fields: Array<[string, string, number, number]> = [
    ["Имя и фамилия", fullName, 2, 120],
    ["Роль", role, 2, 120],
    ["Ответственность", responsibility, 5, 240],
  ];
  for (const [label, field, min, max] of fields) {
    if (field.length < min || field.length > max || /[\u0000-\u001f\u007f]/u.test(field)) {
      throw new Error(label + ": допустимая длина от " + min + " до " + max + " символов.");
    }
  }
  if (companyName && (companyName.length < 2 || companyName.length > 160 || /[\u0000-\u001f\u007f]/u.test(companyName))) {
    throw new Error("Название компании должно содержать от 2 до 160 символов.");
  }
  return {
    fullName,
    role,
    ...(companyName ? { companyName } : {}),
    responsibility,
  };
}

export function mapAgentProfileRow(row: Record<string, unknown>): AgentProfile {
  return {
    fullName: String(row.full_name),
    role: String(row.role),
    ...(row.company_name ? { companyName: String(row.company_name) } : {}),
    responsibility: String(row.responsibility),
    updatedAt: new Date(String(row.updated_at)).toISOString(),
  };
}
