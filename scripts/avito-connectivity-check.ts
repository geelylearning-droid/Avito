import { loadAvitoConfig } from "../src/integrations/avito/config.js";
import { AvitoReadOnlyClient } from "../src/integrations/avito/client.js";
import { AvitoIntegrationError } from "../src/integrations/avito/types.js";

async function main(): Promise<void> {
  const config = loadAvitoConfig();
  const client = new AvitoReadOnlyClient(config);
  const account = await client.getAccountIdentity();

  console.log(JSON.stringify({
    ok: true,
    capability: "account_identity",
    accountId: account.id,
  }));
}

main().catch((error: unknown) => {
  if (error instanceof AvitoIntegrationError) {
    console.error(JSON.stringify({
      ok: false,
      code: error.code,
      status: error.status,
      message: error.message,
    }));
    process.exitCode = 1;
    return;
  }

  console.error(JSON.stringify({
    ok: false,
    code: "UNEXPECTED",
  }));
  process.exitCode = 1;
});
