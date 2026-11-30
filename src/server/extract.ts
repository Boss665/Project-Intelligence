/** Reads the text out of an uploaded PDF, Word (.docx) or text file. */
import { Worker } from "node:worker_threads";
import { MAX_SCAN_PAGES } from "@/lib/config";

const MAX_TEXT = 200_000;

/**
 * A PDF or .docx is compressed inside, and a small file can unpack to
 * gigabytes (a "zip bomb"). So each one is read in a worker thread that is
 * stopped if it takes too long or uses more memory than this.
 */
const MAX_MEMORY = 512 * 1024 * 1024;
const MAX_TIME_MS = 30_000;

export async function extractText(name: string, bytes: Uint8Array): Promise<string> {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  try {
    const raw = ext === "txt" ? new TextDecoder().decode(bytes.subarray(0, MAX_TEXT * 4)) : ext === "pdf" || ext === "docx" ? await inWorker(ext, bytes) : "";
    // Cap first, then tidy line by line: a /[ \t]+\n/ regex on a long run of
    // spaces backtracks quadratically and would block every request.
    const text = raw.slice(0, MAX_TEXT * 2).replace(/\u0000/g, "");
    return text.split("\n").map((line) => line.trimEnd()).join("\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, MAX_TEXT);
  } catch (error) {
    console.error(`[files] Couldn't read text from ${ext} file:`, error instanceof Error ? error.message : error);
    return "";
  }
}

/**
 * A PDF's text and page count. A scanned paper has pages but almost no
 * text, which is how the question bank knows to read it as images.
 */
export async function readPdf(bytes: Uint8Array): Promise<{ text: string; pages: number }> {
  try {
    return await inWorker<{ text: string; pages: number }>("pdf-info", bytes);
  } catch (error) {
    console.error("[files] Couldn't read a PDF:", error instanceof Error ? error.message : error);
    return { text: "", pages: 0 };
  }
}

/**
 * The first pages of a PDF as PNG images (about 150 dpi), for reading a
 * scanned paper with a vision model. Has longer to run than reading text.
 */
export function renderPdfPages(bytes: Uint8Array, maxPages = MAX_SCAN_PAGES) {
  return inWorker<Uint8Array[]>("pdf-pages", bytes, { maxPages, scale: 2 }, 120_000);
}

function inWorker<T = string>(ext: "pdf" | "docx" | "pdf-info" | "pdf-pages", bytes: Uint8Array, options: Record<string, unknown> = {}, maxTime = MAX_TIME_MS) {
  return new Promise<T>((resolve, reject) => {
    const worker = new Worker(new URL("./extract-worker.ts", import.meta.url), { workerData: { ext, bytes, ...options } });
    const started = Date.now();
    let done = false;
    function finish(error: Error | null, result?: T) {
      if (done) return;
      done = true;
      worker.terminate();
      if (error) reject(error);
      else resolve(result as T);
    }
    worker.once("message", (result: T) => finish(null, result));
    worker.once("error", (error) => finish(error));
    worker.once("exit", () => finish(new Error("the reader stopped without an answer")));

    // A worker's heap limit doesn't count the raw buffers a bomb fills
    // ("external" memory), so check both while it runs.
    (async function watch() {
      while (!done) {
        await new Promise((wait) => setTimeout(wait, 50));
        const stats = await worker.getHeapStatistics().catch(() => null);
        if (stats && stats.used_heap_size + stats.external_memory > MAX_MEMORY) finish(new Error("it needed too much memory"));
        else if (Date.now() - started > maxTime) finish(new Error("it took too long"));
      }
    })();
  });
}
