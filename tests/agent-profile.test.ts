import assert from "node:assert/strict";
import test from "node:test";
import { validateAgentProfile, mapAgentProfileRow } from "../src/application/content/agent-profile.js";
import { PostgresAgentProfileStore } from "../src/infrastructure/db/postgres-agent-profile-store.js";

const valid = {
  fullName: "  Никита   Иванов ",
  role: "Специалист по новостройкам",
  companyName: "Агентство",
  responsibility: "Подбор квартиры и сопровождение покупки",
};

test("agent profile trims and normalizes public-facing identity fields", () => {
  assert.deepEqual(validateAgentProfile(valid), {
    fullName: "Никита Иванов",
    role: "Специалист по новостройкам",
    companyName: "Агентство",
    responsibility: "Подбор квартиры и сопровождение покупки",
  });
});

test("agent profile rejects missing identity, unsafe control characters and oversized fields", () => {
  assert.throws(() => validateAgentProfile({ ...valid, fullName: "" }), /Имя и фамилия/);
  assert.throws(() => validateAgentProfile({ ...valid, role: "x".repeat(121) }), /Роль/);
  assert.throws(() => validateAgentProfile({ ...valid, responsibility: "abc\u0000def" }), /Ответственность/);
  assert.throws(() => validateAgentProfile({ ...valid, companyName: "x" }), /Название компании/);
});

test("agent profile store reads the singleton row and persists an upsert", async () => {
  const calls: Array<{ sql: string; params?: unknown[] }> = [];
  const db = {
    async query(sql: string, params?: unknown[]) {
      calls.push({ sql, params });
      return { rows: [{
        full_name: "Никита Иванов",
        role: "Специалист по новостройкам",
        company_name: "Агентство",
        responsibility: "Подбор квартиры и сопровождение покупки",
        updated_at: "2026-12-22T12:00:00.000Z",
      }] };
    },
  };
  const store = new PostgresAgentProfileStore(db);
  const loaded = await store.get();
  assert.equal(loaded?.fullName, "Никита Иванов");
  const saved = await store.save(valid);
  assert.equal(saved.companyName, "Агентство");
  assert.match(calls[0]!.sql, /SELECT full_name, role, company_name, responsibility/);
  assert.match(calls[1]!.sql, /ON CONFLICT \(profile_key\) DO UPDATE/);
  assert.deepEqual(calls[1]!.params, [
    "Никита Иванов",
    "Специалист по новостройкам",
    "Агентство",
    "Подбор квартиры и сопровождение покупки",
  ]);
});

test("agent profile row mapper returns a stable ISO timestamp", () => {
  const profile = mapAgentProfileRow({
    full_name: "Никита Иванов",
    role: "Агент",
    company_name: null,
    responsibility: "Сопровождение сделки",
    updated_at: new Date("2026-12-22T12:00:00.000Z"),
  });
  assert.equal(profile.updatedAt, "2026-12-22T12:00:00.000Z");
  assert.equal("companyName" in profile, false);
});
