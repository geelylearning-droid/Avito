import { parentPort, workerData } from "node:worker_threads";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

async function main() {
  const loadingTask = getDocument({
    data: new Uint8Array(workerData.bytes),
    isEvalSupported: false,
    useSystemFonts: false,
    disableFontFace: true,
    stopAtErrors: true,
    verbosity: 0,
  });
  const document = await loadingTask.promise;
  try {
    if (document.numPages > workerData.maxPages) {
      throw new Error(`PDF page count exceeds the configured limit of ${workerData.maxPages}.`);
    }
    const pages = [];
    let itemCount = 0;
    let characterCount = 0;
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      try {
        const content = await page.getTextContent();
        const items = [];
        for (const item of content.items) {
          if (!("str" in item) || typeof item.str !== "string" || !item.str.trim()) continue;
          const transform = item.transform;
          if (!Array.isArray(transform) || transform.length < 6) continue;
          items.push({
            text: item.str.slice(0, 5000),
            x: Number(transform[4]) || 0,
            y: Number(transform[5]) || 0,
            width: Math.max(0, Number(item.width) || 0),
            height: Math.max(0, Number(item.height) || 0),
          });
          itemCount += 1;
          characterCount += item.str.length;
          if (characterCount > 300000) throw new Error("PDF text output exceeds the configured character limit.");
          if (itemCount > 30000) throw new Error("PDF text item count exceeds the configured limit.");
        }
        pages.push({ pageNumber, items });
      } finally {
        page.cleanup();
      }
    }
    parentPort?.postMessage({ ok: true, pages });
  } finally {
    await loadingTask.destroy();
  }
}

main().catch((error) => {
  parentPort?.postMessage({
    ok: false,
    error: error instanceof Error ? error.message.slice(0, 300) : "PDF parsing failed.",
  });
}).finally(() => parentPort?.close());
