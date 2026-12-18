import { parentPort, workerData } from "node:worker_threads";
import mammoth from "mammoth";

async function main() {
  const imageConverter = mammoth.images.imgElement(async () => ({ src: "" }));
  const result = await mammoth.convertToHtml(
    { buffer: Buffer.from(workerData.bytes) },
    {
      externalFileAccess: false,
      includeEmbeddedStyleMap: false,
      convertImage: imageConverter,
    },
  );
  parentPort?.postMessage({
    ok: true,
    html: result.value,
    messages: (result.messages ?? []).map((message) => ({
      type: message.type,
      message: String(message.message ?? "").slice(0, 300),
    })),
  });
}

main().catch((error) => {
  parentPort?.postMessage({
    ok: false,
    error: error instanceof Error ? error.message.slice(0, 300) : "DOCX parsing failed.",
  });
}).finally(() => parentPort?.close());
