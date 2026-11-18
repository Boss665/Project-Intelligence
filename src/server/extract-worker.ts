/**
 * Reads the text out of one PDF or Word file, in a worker thread so a bad
 * file can be stopped without stopping the server (see ./extract.ts).
 */
import { parentPort, workerData } from "node:worker_threads";

const { ext, bytes } = workerData as { ext: "pdf" | "docx"; bytes: Uint8Array };

async function read() {
  if (ext === "pdf") {
    const { extractText } = await import("unpdf");
    const result = await extractText(bytes, { mergePages: true });
    return Array.isArray(result.text) ? result.text.join("\n") : result.text;
  }
  const mammoth = await import("mammoth");
  return (await mammoth.extractRawText({ buffer: Buffer.from(bytes) })).value;
}

read().then((text) => parentPort!.postMessage(text));
