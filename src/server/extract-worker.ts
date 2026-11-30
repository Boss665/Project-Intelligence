/**
 * Reads one PDF or Word file in a worker thread, so a bad file can be
 * stopped without stopping the server (see ./extract.ts).
 *
 * pdf / docx: the file's text.
 * pdf-info: a PDF's text and page count, to tell a typed PDF from a scan.
 * pdf-pages: the first pages of a PDF as PNG images, for scanned papers.
 */
import { parentPort, workerData } from "node:worker_threads";

const { ext, bytes, maxPages, scale } = workerData as {
  ext: "pdf" | "docx" | "pdf-info" | "pdf-pages";
  bytes: Uint8Array;
  maxPages?: number;
  scale?: number;
};

async function pdfText() {
  const { extractText } = await import("unpdf");
  const result = await extractText(bytes, { mergePages: true });
  return { text: Array.isArray(result.text) ? result.text.join("\n") : result.text, pages: result.totalPages };
}

async function pdfPages() {
  const { getDocumentProxy, renderPageAsImage } = await import("unpdf");
  const pdf = await getDocumentProxy(bytes);
  const count = Math.min(pdf.numPages, maxPages ?? 20);
  const pages: Uint8Array[] = [];
  for (let n = 1; n <= count; n++) {
    const png = await renderPageAsImage(pdf, n, { canvasImport: () => import("@napi-rs/canvas"), scale: scale ?? 2 });
    pages.push(new Uint8Array(png));
  }
  return pages;
}

async function read() {
  if (ext === "pdf") return (await pdfText()).text;
  if (ext === "pdf-info") return pdfText();
  if (ext === "pdf-pages") return pdfPages();
  const mammoth = await import("mammoth");
  return (await mammoth.extractRawText({ buffer: Buffer.from(bytes) })).value;
}

read().then((result) => parentPort!.postMessage(result));
