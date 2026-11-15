/** Reads the text out of an uploaded PDF, Word (.docx) or text file. */

const MAX_TEXT = 200_000;

export async function extractText(name: string, bytes: Uint8Array): Promise<string> {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  try {
    let text = "";
    if (ext === "txt" || ext === "md") {
      text = new TextDecoder().decode(bytes);
    } else if (ext === "pdf") {
      const { extractText: pdfText } = await import("unpdf");
      const result = await pdfText(new Uint8Array(bytes), { mergePages: true });
      text = Array.isArray(result.text) ? result.text.join("\n") : result.text;
    } else if (ext === "docx") {
      const mammoth = await import("mammoth");
      text = (await mammoth.extractRawText({ buffer: Buffer.from(bytes) })).value;
    }
    return text.replace(/\u0000/g, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, MAX_TEXT);
  } catch (error) {
    console.error(`[files] Couldn't read text from ${ext} file:`, error instanceof Error ? error.message : error);
    return "";
  }
}
