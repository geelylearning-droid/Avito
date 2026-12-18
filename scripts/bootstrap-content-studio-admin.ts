import { createInterface } from "node:readline/promises";
import pg from "pg";
import { hashEmployeePassword, normalizeEmployeeLogin } from "../src/application/auth/employee-auth-crypto.js";
import { PostgresEmployeeAuthStore } from "../src/infrastructure/db/postgres-employee-auth-store.js";

async function readPassword(): Promise<string> {
  if (!process.stdin.isTTY) {
    const input = createInterface({ input: process.stdin, output: process.stderr });
    try {
      const answer = await input.question("Admin password (12+ characters): ");
      return answer;
    } finally {
      input.close();
    }
  }

  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    const stdout = process.stdout;
    let value = "";
    const restore = (): void => {
      stdin.removeListener("data", onData);
      if (stdin.isTTY) stdin.setRawMode(false);
      stdin.pause();
      stdout.write("\n");
    };
    const onData = (chunk: Buffer | string): void => {
      const input = chunk.toString("utf8");
      for (const char of input) {
        if (char === "\u0003") {
          restore();
          reject(new Error("Bootstrap cancelled."));
          return;
        }
        if (char === "\r" || char === "\n") {
          restore();
          resolve(value);
          return;
        }
        if (char === "\u007f" || char === "\b") {
          value = value.slice(0, -1);
        } else if (char >= " " && char !== "\u007f") {
          if (value.length < 1024) value += char;
        }
      }
    };
    stdout.write("Admin password (12+ characters): ");
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    stdin.on("data", onData);
  });
}

async function main(): Promise<void> {
  const [loginArg, displayNameArg, ...extra] = process.argv.slice(2);
  if (!loginArg || !displayNameArg || extra.length) {
    throw new Error("Usage: npm run auth:bootstrap-admin -- <login> <display-name> (password is read from stdin, never argv)");
  }
  const login = normalizeEmployeeLogin(loginArg);
  const displayName = displayNameArg.trim();
  if (!displayName || displayName.length > 120) throw new Error("Display name must contain 1–120 characters.");
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) throw new Error("DATABASE_URL is required; run database migrations first.");

  const password = await readPassword();
  const passwordHash = await hashEmployeePassword(password);
  const pool = new pg.Pool({ connectionString, max: 1 });
  try {
    const admin = await new PostgresEmployeeAuthStore(pool).createInitialAdmin({
      login,
      displayName,
      passwordHash,
    });
    process.stdout.write("Created initial Content Studio administrator: " + admin.login + " (" + admin.id + ").\n");
    process.stdout.write("No property access is granted automatically; grant access explicitly after login.\n");
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  process.stderr.write((error instanceof Error ? error.message : "Admin bootstrap failed") + "\n");
  process.exitCode = 1;
});
