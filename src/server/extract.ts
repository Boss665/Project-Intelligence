/** Reads the text out of an uploaded PDF, Word (.docx) or text file. */
import { Worker } from "node:worker_threads";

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

function inWorker(ext: "pdf" | "docx", bytes: Uint8Array) {
  return new Promise<string>((resolve, reject) => {
    const worker = new Worker(new URL("./extract-worker.ts", import.meta.url), { workerData: { ext, bytes } });
    const started = Date.now();
    let done = false;
    function finish(error: Error | null, text = "") {
      if (done) return;
      done = true;
      worker.terminate();
      if (error) reject(error);
      else resolve(text);
    }
    worker.once("message", (text: string) => finish(null, text));
    worker.once("error", (error) => finish(error));
    worker.once("exit", () => finish(new Error("the reader stopped without an answer")));

    // A worker's heap limit doesn't count the raw buffers a bomb fills
    // ("external" memory), so check both while it runs.
    (async function watch() {
      while (!done) {
        await new Promise((wait) => setTimeout(wait, 50));
        const stats = await worker.getHeapStatistics().catch(() => null);
        if (stats && stats.used_heap_size + stats.external_memory > MAX_MEMORY) finish(new Error("it needed too much memory"));
        else if (Date.now() - started > MAX_TIME_MS) finish(new Error("it took too long"));
      }
    })();
  });
}
