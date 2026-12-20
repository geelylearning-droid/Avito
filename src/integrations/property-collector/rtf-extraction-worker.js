import { createRequire } from "node:module";
import { parentPort, workerData } from "node:worker_threads";

const require = createRequire(import.meta.url);

async function main() {
  const { parse_rtf_bytes } = require("./rtf-wasm/content_studio_rtf_wasm.js");
  const serialized = parse_rtf_bytes(Buffer.from(workerData.bytes));
  const document = JSON.parse(serialized);
  parentPort?.postMessage({ ok: true, document });
}

main().catch((error) => {
  parentPort?.postMessage({
    ok: false,
    error: (error instanceof Error ? error.message : String(error)).slice(0, 300) || "RTF parsing failed",
  });
}).finally(() => parentPort?.close());
