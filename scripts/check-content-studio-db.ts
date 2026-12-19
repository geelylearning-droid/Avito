import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import pg from "pg";
import { isMigrationFile } from "../src/infrastructure/db/migration-file-filter.js";

const connectionString = process.env.DATABASE_URL?.trim();

async function main(): Promise<void> {
  if (!connectionString) {
    console.error("DATABASE_URL не задан. История и решения менеджера не будут сохраняться.");
    process.exitCode = 2;
    return;
  }

  const pool = new pg.Pool({ connectionString, max: 1, connectionTimeoutMillis: 5_000 });
  try {
    const connection = await pool.query<{ database_name: string; server_version: string }>(
      "SELECT current_database() AS database_name, current_setting('server_version') AS server_version",
    );
    console.log("PostgreSQL: доступен (" + connection.rows[0]!.server_version + ").");
    // Do not print the database URL, host, username, or database name.

    const migrations = (await readdir(resolve("migrations"))).filter(isMigrationFile).sort();
    const migrationTable = await pool.query<{ exists: boolean }>(
      "SELECT to_regclass('public.schema_migrations') IS NOT NULL AS exists",
    );
    if (!migrationTable.rows[0]?.exists) {
      console.error("Миграции не применены: таблица schema_migrations отсутствует.");
      process.exitCode = 1;
      return;
    }

    const appliedResult = await pool.query<{ filename: string; checksum: string | null }>(
      "SELECT filename, checksum FROM public.schema_migrations ORDER BY filename",
    );
    const applied = new Map(appliedResult.rows.map((row) => [row.filename, row.checksum]));
    const pending: string[] = [];
    const checksumMismatches: string[] = [];

    for (const filename of migrations) {
      const current = applied.get(filename);
      if (current === undefined) {
        pending.push(filename);
        continue;
      }
      if (current) {
        const sql = await readFile(resolve("migrations", filename), "utf8");
        const expected = createHash("sha256").update(sql, "utf8").digest("hex");
        if (current !== expected) checksumMismatches.push(filename);
      }
    }

    const requiredTables = ["public.content_versions", "public.content_operator_reviews"];
    const tableResult = await pool.query<{ table_name: string; exists: boolean }>(
      "SELECT table_name, to_regclass(table_name) IS NOT NULL AS exists FROM unnest($1::text[]) AS required(table_name)",
      [requiredTables],
    );
    const missingTables = tableResult.rows.filter((row) => !row.exists).map((row) => row.table_name);

    if (pending.length) console.error("Не применены миграции: " + pending.join(", "));
    if (checksumMismatches.length) console.error("Контрольные суммы миграций отличаются: " + checksumMismatches.join(", "));
    if (missingTables.length) console.error("Отсутствуют таблицы: " + missingTables.join(", "));

    if (pending.length || checksumMismatches.length || missingTables.length) {
      console.error("База не готова для полной проверки Content Studio. Скрипт ничего не изменял.");
      process.exitCode = 1;
      return;
    }

    console.log("Миграции и таблицы Content Studio готовы; скрипт выполнял только чтение.");
    console.log("Это проверка готовности БД, не подтверждение полного браузерного сценария.");
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error("Проверка БД не выполнена: " + (error instanceof Error ? error.message : "неизвестная ошибка"));
  process.exitCode = 1;
});
