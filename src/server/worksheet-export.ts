/**
 * Worksheets as files a student can print: an A4 PDF (pdfkit) and a Word
 * document (docx), laid out like a school paper: name/class/date lines,
 * marks per question, MCQ options with an answer bracket, boxed working
 * space for structured questions, ruled lines for written answers, and an
 * optional answer key on its own page.
 *
 * The PDF uses DejaVu Sans (from the dejavu-fonts-ttf package) because it
 * has the maths symbols worksheets need, like × ÷ √ ℓ ² ³ and π.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  AlignmentType,
  BorderStyle,
  Document,
  HeightRule,
  Packer,
  PageBreak,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TabStopType,
  TextRun,
  WidthType,
} from "docx";
import PDFDocument from "pdfkit";
import { APP_NAME } from "@/lib/config";
import type { Worksheet, WorksheetQuestion } from "@/lib/types";
import { answerLines, needsWorking, plainText, richRuns, totalMarks, workingHeight } from "@/lib/worksheet";

const LETTERS = "abcdefgh";

function marksLabel(marks: number) {
  return marks ? `[${marks}]` : "";
}

function instructions(sheet: Worksheet) {
  const lines = ["Answer all questions."];
  if (sheet.questions.some((q) => q.type === "mcq")) lines.push("For each multiple-choice question, write the number of the correct option (1, 2, 3 or 4) in the brackets.");
  if (sheet.questions.some((q) => needsWorking(q, sheet.subject))) lines.push("Show your working clearly in the space provided.");
  return lines;
}

/** A safe file name, e.g. "Fractions practice.pdf". */
export function fileName(sheet: Worksheet, ext: string, withKey: boolean) {
  const base = plainText(sheet.title).replace(/[^\p{L}\p{N} _.-]+/gu, "").trim().slice(0, 80) || "Worksheet";
  return `${base}${withKey ? " (with answers)" : ""}.${ext}`;
}

/* ---------- PDF ---------- */

const FONT_DIR = path.join(process.cwd(), "node_modules", "dejavu-fonts-ttf", "ttf");
let fonts: { regular: Buffer; bold: Buffer } | null = null;
function loadFonts() {
  fonts ??= {
    regular: readFileSync(path.join(FONT_DIR, "DejaVuSans.ttf")),
    bold: readFileSync(path.join(FONT_DIR, "DejaVuSans-Bold.ttf")),
  };
  return fonts;
}

const PAGE = { margin: 54, width: 595.28, height: 841.89 };
const INK = "#111111";
const MUTED = "#555555";
const RULE = "#9a9a9a";

export function worksheetPdf(sheet: Worksheet, withKey: boolean): Promise<Buffer> {
  const { regular, bold } = loadFonts();
  const doc = new PDFDocument({
    size: "A4",
    margins: { top: PAGE.margin, bottom: PAGE.margin + 10, left: PAGE.margin, right: PAGE.margin },
    bufferPages: true,
    info: { Title: plainText(sheet.title), Creator: APP_NAME },
  });
  doc.registerFont("body", regular);
  doc.registerFont("bold", bold);
  doc.font("body").fontSize(11).fillColor(INK);

  const left = PAGE.margin;
  const right = PAGE.width - PAGE.margin;
  const width = right - left;
  const indent = 26;
  const textWidth = width - indent - 44; // room for the marks on the right
  const bottom = PAGE.height - PAGE.margin - 10;

  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve) => doc.on("end", () => resolve(Buffer.concat(chunks))));

  /** Writes text with **bold** runs at the current position. */
  function rich(text: string, x: number, w: number, size = 11) {
    const runs = richRuns(text);
    doc.fontSize(size);
    runs.forEach((run, i) => {
      const continued = i < runs.length - 1;
      doc.font(run.bold ? "bold" : "body");
      // Only the first run sets the position and width; later runs carry on the same paragraph.
      if (i === 0) doc.text(run.text, x, doc.y, { width: w, continued, lineGap: 2 });
      else doc.text(run.text, { continued });
    });
    doc.font("body");
  }

  function richHeight(text: string, w: number, size = 11) {
    doc.font("body").fontSize(size);
    return doc.heightOfString(plainText(text), { width: w, lineGap: 2 });
  }

  function ensure(space: number) {
    if (doc.y + space > bottom) doc.addPage();
  }

  function ruledLines(count: number, x: number) {
    for (let i = 0; i < count; i++) {
      ensure(24);
      doc.y += 22;
      doc.moveTo(x, doc.y).lineTo(right, doc.y).lineWidth(0.6).strokeColor(RULE).stroke();
    }
    doc.y += 6;
  }

  function workingBox(height: number, x: number) {
    ensure(height + 8);
    const top = doc.y + 4;
    doc.rect(x, top, right - x, height).lineWidth(0.6).strokeColor(RULE).stroke();
    doc.font("body").fontSize(8).fillColor(MUTED).text("Working", x + 6, top + 5, { lineBreak: false });
    doc.fillColor(INK).fontSize(11);
    doc.y = top + height + 4;
    doc.x = left;
  }

  function answerLine(x: number) {
    ensure(28);
    doc.y += 14;
    const label = "Ans:";
    const lineStart = right - 190;
    doc.font("body").fontSize(11).text(label, lineStart - doc.widthOfString(label) - 6, doc.y - 10, { lineBreak: false });
    doc.moveTo(lineStart, doc.y + 2).lineTo(right, doc.y + 2).lineWidth(0.6).strokeColor(INK).stroke();
    doc.y += 20;
    doc.x = x;
  }

  /* header */
  doc.font("bold").fontSize(17).text(plainText(sheet.title), left, doc.y, { width });
  doc.moveDown(0.2);
  const total = totalMarks(sheet.questions);
  doc
    .font("body")
    .fontSize(10)
    .fillColor(MUTED)
    .text([sheet.subject, sheet.level, `${sheet.questions.length} questions`, total ? `${total} marks` : ""].filter(Boolean).join("  ·  "), { width });
  doc.fillColor(INK).moveDown(0.8);

  const fieldY = doc.y + 10;
  const fields: Array<[string, number, number]> = [
    ["Name", left, left + 250],
    ["Class", left + 268, left + 380],
    ["Date", left + 398, right],
  ];
  doc.fontSize(11);
  for (const [label, x, end] of fields) {
    doc.text(`${label}:`, x, fieldY - 11, { lineBreak: false });
    const start = x + doc.widthOfString(`${label}:`) + 6;
    doc.moveTo(start, fieldY + 2).lineTo(end, fieldY + 2).lineWidth(0.6).strokeColor(INK).stroke();
  }
  doc.y = fieldY + 18;
  doc.x = left;

  doc.font("body").fontSize(9.5).fillColor(MUTED);
  for (const line of instructions(sheet)) doc.text(line, left, doc.y, { width });
  doc.fillColor(INK);
  doc.moveTo(left, doc.y + 8).lineTo(right, doc.y + 8).lineWidth(0.8).strokeColor(INK).stroke();
  doc.y += 20;

  /* questions */
  sheet.questions.forEach((q, i) => {
    // Keep at least the question text and a little answer space together.
    ensure(richHeight(q.text, textWidth) + (q.type === "mcq" ? 60 : 50));
    const startY = doc.y;
    doc.font("bold").fontSize(11).text(`${i + 1}.`, left, startY, { width: indent, lineBreak: false });
    if (q.marks) doc.font("body").fontSize(10).text(marksLabel(q.marks), right - 40, startY, { width: 40, align: "right", lineBreak: false });
    doc.y = startY;
    rich(q.text, left + indent, textWidth);

    if (q.type === "mcq") {
      doc.moveDown(0.3);
      (q.options ?? []).forEach((option, n) => {
        ensure(richHeight(option, textWidth - 30) + 4);
        const y = doc.y;
        doc.font("body").fontSize(11).text(`(${n + 1})`, left + indent, y, { width: 30, lineBreak: false });
        doc.y = y;
        rich(option, left + indent + 30, textWidth - 30);
        doc.moveDown(0.15);
      });
      ensure(22);
      doc.font("body").fontSize(11).text("(        )", right - 60, doc.y + 2, { width: 60, align: "right" });
      doc.moveDown(0.6);
    } else if (q.parts?.length) {
      q.parts.forEach((part, n) => {
        doc.moveDown(0.4);
        ensure(richHeight(part, textWidth - 24) + 40);
        const y = doc.y;
        doc.font("body").fontSize(11).text(`(${LETTERS[n]})`, left + indent, y, { width: 24, lineBreak: false });
        doc.y = y;
        rich(part, left + indent + 24, textWidth - 24);
        if (needsWorking(q, sheet.subject)) {
          workingBox(workingHeight(q, q.parts!.length), left + indent + 24);
          answerLine(left);
        } else {
          ruledLines(Math.max(2, Math.ceil(answerLines({ ...q, type: "open" }, sheet.subject) / q.parts!.length)), left + indent + 24);
        }
      });
      doc.moveDown(0.6);
    } else if (needsWorking(q, sheet.subject)) {
      workingBox(workingHeight(q), left + indent);
      answerLine(left);
      doc.moveDown(0.4);
    } else if (q.type === "short") {
      answerLine(left);
      doc.moveDown(0.4);
    } else {
      ruledLines(answerLines(q, sheet.subject), left + indent);
      doc.moveDown(0.4);
    }
    doc.x = left;
  });

  doc.moveDown(0.5);
  ensure(20);
  doc.font("body").fontSize(10).fillColor(MUTED).text("End of worksheet", left, doc.y, { width, align: "center" });
  doc.fillColor(INK);

  /* answer key */
  if (withKey && sheet.answers?.length) {
    doc.addPage();
    doc.font("bold").fontSize(15).text("Answer key", left, doc.y, { width });
    doc.moveDown(0.6);
    sheet.answers.forEach((answer, i) => {
      ensure(richHeight(answer, width - indent) + 8);
      const y = doc.y;
      doc.font("bold").fontSize(11).text(`${i + 1}.`, left, y, { width: indent, lineBreak: false });
      doc.y = y;
      rich(answer, left + indent, width - indent);
      doc.moveDown(0.5);
    });
  }

  /* page numbers */
  const range = doc.bufferedPageRange();
  for (let p = range.start; p < range.start + range.count; p++) {
    doc.switchToPage(p);
    // Writing inside the bottom margin would otherwise start a new page.
    doc.page.margins.bottom = 0;
    doc
      .font("body")
      .fontSize(8.5)
      .fillColor(MUTED)
      .text(`${plainText(sheet.title)}  ·  Page ${p + 1} of ${range.count}`, left, PAGE.height - PAGE.margin + 8, {
        width,
        align: "center",
        lineBreak: false,
      });
  }

  doc.end();
  return done;
}

/* ---------- Word ---------- */

const FONT = "Arial";
const TWIP = 20; // twentieths of a point

function runs(text: string, size = 22) {
  return richRuns(text).map((r) => new TextRun({ text: r.text, bold: r.bold, font: FONT, size }));
}

/** A paragraph with a hanging number, e.g. "1." or "(a)", and the marks at the right margin. */
function numbered(label: string, text: string, opts: { indent: number; marks?: number; boldLabel?: boolean }) {
  const children = [new TextRun({ text: `${label}\t`, bold: opts.boldLabel, font: FONT, size: 22 }), ...runs(text)];
  if (opts.marks) children.push(new TextRun({ text: `\t${marksLabel(opts.marks)}`, font: FONT, size: 20 }));
  return new Paragraph({
    children,
    indent: { left: opts.indent, hanging: 520 },
    tabStops: [
      { type: TabStopType.LEFT, position: opts.indent },
      { type: TabStopType.RIGHT, position: 9740 },
    ],
    spacing: { before: 160, after: 80 },
    // Keep a question with its options, working box or lines.
    keepNext: true,
    keepLines: true,
  });
}

/** Ruled answer lines: a borderless table whose rows each have a bottom rule (separate paragraphs' borders would merge into one box). */
function ruled(count: number, indent: number) {
  const none = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
  const rule = { style: BorderStyle.SINGLE, size: 4, color: "9A9A9A" };
  return new Table({
    width: { size: 9740 - indent, type: WidthType.DXA },
    indent: { size: indent, type: WidthType.DXA },
    borders: { top: none, bottom: none, left: none, right: none, insideHorizontal: none, insideVertical: none },
    rows: Array.from(
      { length: count },
      () =>
        new TableRow({
          height: { value: 440, rule: HeightRule.EXACT },
          cantSplit: true,
          children: [
            new TableCell({
              width: { size: 9740 - indent, type: WidthType.DXA },
              borders: { top: none, left: none, right: none, bottom: rule },
              children: [new Paragraph({ children: [] })],
            }),
          ],
        })
    ),
  });
}

function working(heightPt: number, indent: number) {
  return new Table({
    width: { size: 9740 - indent, type: WidthType.DXA },
    indent: { size: indent, type: WidthType.DXA },
    rows: [
      new TableRow({
        height: { value: Math.round(heightPt * TWIP), rule: HeightRule.EXACT },
        children: [
          new TableCell({
            width: { size: 9740 - indent, type: WidthType.DXA },
            borders: {
              top: { style: BorderStyle.SINGLE, size: 4, color: "9A9A9A" },
              bottom: { style: BorderStyle.SINGLE, size: 4, color: "9A9A9A" },
              left: { style: BorderStyle.SINGLE, size: 4, color: "9A9A9A" },
              right: { style: BorderStyle.SINGLE, size: 4, color: "9A9A9A" },
            },
            children: [new Paragraph({ children: [new TextRun({ text: "Working", font: FONT, size: 16, color: "555555" })] })],
          }),
        ],
      }),
    ],
  });
}

function answerLineDocx() {
  return new Paragraph({
    children: [
      new TextRun({ text: "\tAns: ", font: FONT, size: 22 }),
      new TextRun({ text: "\t", font: FONT, size: 22 }),
    ],
    tabStops: [
      { type: TabStopType.LEFT, position: 5600 },
      { type: TabStopType.RIGHT, position: 9740, leader: "underscore" },
    ],
    spacing: { before: 200, after: 120 },
  });
}

export async function worksheetDocx(sheet: Worksheet, withKey: boolean): Promise<Buffer> {
  const body: Array<Paragraph | Table> = [];
  const total = totalMarks(sheet.questions);
  const qIndent = 520;
  const partIndent = 1040;

  body.push(new Paragraph({ children: [new TextRun({ text: plainText(sheet.title), bold: true, font: FONT, size: 34 })], spacing: { after: 60 } }));
  body.push(
    new Paragraph({
      children: [
        new TextRun({
          text: [sheet.subject, sheet.level, `${sheet.questions.length} questions`, total ? `${total} marks` : ""].filter(Boolean).join("  ·  "),
          font: FONT,
          size: 20,
          color: "555555",
        }),
      ],
      spacing: { after: 240 },
    })
  );
  body.push(
    new Paragraph({
      children: [
        new TextRun({ text: "Name: ", font: FONT, size: 22 }),
        new TextRun({ text: "\t", font: FONT, size: 22 }),
        new TextRun({ text: "  Class: ", font: FONT, size: 22 }),
        new TextRun({ text: "\t", font: FONT, size: 22 }),
        new TextRun({ text: "  Date: ", font: FONT, size: 22 }),
        new TextRun({ text: "\t", font: FONT, size: 22 }),
      ],
      tabStops: [
        { type: TabStopType.LEFT, position: 4600, leader: "underscore" },
        { type: TabStopType.LEFT, position: 6600, leader: "underscore" },
        { type: TabStopType.RIGHT, position: 9740, leader: "underscore" },
      ],
      spacing: { after: 200 },
    })
  );
  for (const line of instructions(sheet)) {
    body.push(new Paragraph({ children: [new TextRun({ text: line, font: FONT, size: 19, color: "555555" })] }));
  }
  body.push(
    new Paragraph({
      children: [],
      border: { bottom: { style: BorderStyle.SINGLE, size: 8, color: "111111", space: 4 } },
      spacing: { after: 120 },
    })
  );

  sheet.questions.forEach((q: WorksheetQuestion, i) => {
    body.push(numbered(`${i + 1}.`, q.text, { indent: qIndent, marks: q.marks, boldLabel: true }));
    if (q.type === "mcq") {
      (q.options ?? []).forEach((option, n) => body.push(numbered(`(${n + 1})`, option, { indent: partIndent })));
      body.push(
        new Paragraph({
          children: [new TextRun({ text: "(        )", font: FONT, size: 22 })],
          alignment: AlignmentType.RIGHT,
          spacing: { before: 80, after: 160 },
        })
      );
    } else if (q.parts?.length) {
      q.parts.forEach((part, n) => {
        body.push(numbered(`(${LETTERS[n]})`, part, { indent: partIndent }));
        if (needsWorking(q, sheet.subject)) {
          body.push(working(workingHeight(q, q.parts!.length), partIndent));
          body.push(answerLineDocx());
        } else {
          body.push(ruled(Math.max(2, Math.ceil(answerLines({ ...q, type: "open" }, sheet.subject) / q.parts!.length)), partIndent));
        }
      });
    } else if (needsWorking(q, sheet.subject)) {
      body.push(working(workingHeight(q), qIndent));
      body.push(answerLineDocx());
    } else if (q.type === "short") {
      body.push(answerLineDocx());
    } else {
      body.push(ruled(answerLines(q, sheet.subject), qIndent));
    }
  });

  body.push(
    new Paragraph({
      children: [new TextRun({ text: "End of worksheet", font: FONT, size: 20, color: "555555" })],
      alignment: AlignmentType.CENTER,
      spacing: { before: 360 },
    })
  );

  if (withKey && sheet.answers?.length) {
    body.push(new Paragraph({ children: [new PageBreak()] }));
    body.push(new Paragraph({ children: [new TextRun({ text: "Answer key", bold: true, font: FONT, size: 30 })], spacing: { after: 160 } }));
    sheet.answers.forEach((answer, i) => body.push(numbered(`${i + 1}.`, answer, { indent: qIndent, boldLabel: true })));
  }

  const doc = new Document({
    creator: APP_NAME,
    title: plainText(sheet.title),
    styles: { default: { document: { run: { font: FONT, size: 22 } } } },
    sections: [
      {
        properties: {
          page: {
            size: { width: 11906, height: 16838 }, // A4
            margin: { top: 1080, bottom: 1080, left: 1080, right: 1080 },
          },
        },
        children: body,
      },
    ],
  });
  return Packer.toBuffer(doc);
}
