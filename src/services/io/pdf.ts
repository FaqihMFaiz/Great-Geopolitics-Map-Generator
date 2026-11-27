import { getFileName } from "@/services/io/file-name";
import { downloadFile } from "@/utils/file-utils";

export type PdfColumn = {
  label: string;
  weight: number;
  align?: "left" | "right";
};

export type PdfTableReport = {
  title: string;
  subtitle?: string;
  summary?: string;
  columns: readonly PdfColumn[];
  rows: readonly (readonly string[])[];
};

const PAGE_W = 842; // Landscape A4
const PAGE_H = 595;
const MARGIN = 36;
const CONTENT_W = PAGE_W - MARGIN * 2;
const BOTTOM_LIMIT = 46;
const CELL_PAD_X = 6;
const ROW_PAD_Y = 5;
const HEADER_FONT_SIZE = 8.5;
const CELL_FONT_SIZE = 8.5;
const LINE_HEIGHT = 11;
const TABLE_HEADER_H = 22;

const WINANSI_MAP: Record<string, string> = {
  "\u2191": "+",
  "\u2193": "-",
  "\u2192": "->",
  "\u2014": "-",
  "\u2013": "-",
  "\u2212": "-",
  "\u2018": "'",
  "\u2019": "'",
  "\u201C": '"',
  "\u201D": '"',
  "\u2026": "...",
  "\u00A0": " "
};

/** Normalize arbitrary UI text (including emoji, arrows, and dashes) to WinAnsi-safe ASCII/Latin-1 */
export function sanitizePdfText(raw: string): string {
  let mapped = "";
  for (const ch of raw) {
    if (WINANSI_MAP[ch]) {
      mapped += WINANSI_MAP[ch];
      continue;
    }
    const code = ch.codePointAt(0) ?? 0;
    if (ch === "\n" || ch === "\r" || ch === "\t") mapped += " ";
    else if ((code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff)) mapped += ch;
  }
  return mapped.replace(/\s+/g, " ").trim();
}

function encodePdfLiteral(text: string): string {
  const clean = sanitizePdfText(text);
  let out = "";
  for (let i = 0; i < clean.length; i++) {
    const code = clean.charCodeAt(i);
    const ch = clean[i];
    if (ch === "\\" || ch === "(" || ch === ")") out += `\\${ch}`;
    else if (code >= 0x20 && code <= 0x7e) out += ch;
    else out += `\\${code.toString(8).padStart(3, "0")}`;
  }
  return `(${out})`;
}

const CHAR_WIDTHS = new Float32Array(256).fill(0.54);
for (let code = 65; code <= 90; code++) CHAR_WIDTHS[code] = 0.66;
for (const ch of "ilI1.,:;'|! ") CHAR_WIDTHS[ch.charCodeAt(0)] = 0.3;
for (const ch of "fjrt()[]-") CHAR_WIDTHS[ch.charCodeAt(0)] = 0.38;
for (const ch of "mwMW@%&") CHAR_WIDTHS[ch.charCodeAt(0)] = 0.8;

function estimateTextWidth(text: string, fontSize: number, bold = false): number {
  let units = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    units += code < 256 ? CHAR_WIDTHS[code] : 0.54;
  }
  return units * fontSize * (bold ? 1.07 : 1.0);
}

function wrapLines(raw: string, maxWidth: number, fontSize: number, bold = false): string[] {
  const text = sanitizePdfText(raw);
  if (!text) return [""];

  const fitSlice = (word: string): string[] => {
    const slices: string[] = [];
    let current = "";
    for (const ch of word) {
      if (current && estimateTextWidth(current + ch, fontSize, bold) > maxWidth) {
        slices.push(current);
        current = ch;
      } else {
        current += ch;
      }
    }
    if (current) slices.push(current);
    return slices;
  };

  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const candidate = line ? `${line} ${word}` : word;
    if (estimateTextWidth(candidate, fontSize, bold) <= maxWidth) {
      line = candidate;
      continue;
    }
    if (line) {
      lines.push(line);
      line = "";
    }
    if (estimateTextWidth(word, fontSize, bold) <= maxWidth) {
      line = word;
    } else {
      const broken = fitSlice(word);
      lines.push(...broken.slice(0, -1));
      line = broken[broken.length - 1] ?? "";
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}

function drawText(
  cmds: string[],
  x: number,
  y: number,
  text: string,
  font: "F1" | "F2",
  size: number,
  rgb: string
): void {
  cmds.push(
    `BT ${rgb} rg /${font} ${size} Tf 1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm ${encodePdfLiteral(text)} Tj ET`
  );
}

function drawRect(cmds: string[], x: number, y: number, w: number, h: number, fillRgb: string): void {
  cmds.push(`${fillRgb} rg ${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`);
}

function drawLine(cmds: string[], x1: number, y1: number, x2: number, y2: number, strokeRgb: string): void {
  cmds.push(`${strokeRgb} RG 0.5 w ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`);
}

/** Generate a multi-page Landscape A4 PDF 1.4 table report without external dependencies */
export function buildTablePdf(report: PdfTableReport): Uint8Array {
  const totalWeight = report.columns.reduce((sum, col) => sum + Math.max(col.weight, 0.2), 0) || 1;
  const colWidths = report.columns.map(col => (Math.max(col.weight, 0.2) / totalWeight) * CONTENT_W);
  const colX: number[] = [];
  let cursorX = MARGIN;
  for (const w of colWidths) {
    colX.push(cursorX);
    cursorX += w;
  }

  const pages: string[][] = [];
  let cmds: string[] = [];
  let y = PAGE_H - MARGIN;

  const drawTableHeader = () => {
    const topY = y;
    const barY = topY - TABLE_HEADER_H;
    drawRect(cmds, MARGIN, barY, CONTENT_W, TABLE_HEADER_H, "0.24 0.23 0.29");
    report.columns.forEach((col, i) => {
      const label = wrapLines(col.label, Math.max(10, colWidths[i] - CELL_PAD_X * 2), HEADER_FONT_SIZE, true)[0];
      const w = estimateTextWidth(label, HEADER_FONT_SIZE, true);
      const x =
        col.align === "right"
          ? Math.max(colX[i] + CELL_PAD_X, colX[i] + colWidths[i] - CELL_PAD_X - w)
          : colX[i] + CELL_PAD_X;
      drawText(cmds, x, barY + 7, label, "F2", HEADER_FONT_SIZE, "1 1 1");
    });
    y = barY;
  };

  const startPage = (firstPage: boolean) => {
    cmds = [];
    pages.push(cmds);
    y = PAGE_H - MARGIN;
    if (firstPage) {
      drawText(cmds, MARGIN, y - 12, report.title, "F2", 15, "0.12 0.11 0.16");
      y -= 20;
      if (report.subtitle) {
        drawText(cmds, MARGIN, y - 9, report.subtitle, "F1", 9, "0.35 0.35 0.42");
        y -= 15;
      }
      if (report.summary) {
        const sumLines = wrapLines(report.summary, CONTENT_W - 16, 8.5, true);
        const boxH = sumLines.length * LINE_HEIGHT + 8;
        drawRect(cmds, MARGIN, y - boxH, CONTENT_W, boxH, "0.94 0.94 0.96");
        sumLines.forEach((line, idx) => {
          drawText(cmds, MARGIN + 8, y - 12 - idx * LINE_HEIGHT, line, "F2", 8.5, "0.18 0.17 0.24");
        });
        y -= boxH + 8;
      }
    } else {
      drawText(cmds, MARGIN, y - 9, report.title, "F2", 9, "0.38 0.38 0.44");
      y -= 16;
    }
    drawTableHeader();
  };

  startPage(true);

  report.rows.forEach((row, rowIndex) => {
    const wrappedCells = report.columns.map((_col, i) =>
      wrapLines(row[i] ?? "", Math.max(10, colWidths[i] - CELL_PAD_X * 2), CELL_FONT_SIZE, false)
    );
    const maxLines = Math.max(1, ...wrappedCells.map(lines => lines.length));
    const rowH = maxLines * LINE_HEIGHT + ROW_PAD_Y * 2 - 2;

    if (y - rowH < BOTTOM_LIMIT) startPage(false);

    const rowBottom = y - rowH;
    if (rowIndex % 2 === 1) drawRect(cmds, MARGIN, rowBottom, CONTENT_W, rowH, "0.97 0.97 0.98");
    drawLine(cmds, MARGIN, rowBottom, MARGIN + CONTENT_W, rowBottom, "0.86 0.86 0.89");

    report.columns.forEach((col, i) => {
      wrappedCells[i].forEach((line, lineIdx) => {
        const w = estimateTextWidth(line, CELL_FONT_SIZE, false);
        const x =
          col.align === "right"
            ? Math.max(colX[i] + CELL_PAD_X, colX[i] + colWidths[i] - CELL_PAD_X - w)
            : colX[i] + CELL_PAD_X;
        const textY = y - ROW_PAD_Y - 7.5 - lineIdx * LINE_HEIGHT;
        drawText(cmds, x, textY, line, "F1", CELL_FONT_SIZE, "0.14 0.14 0.17");
      });
    });

    y = rowBottom;
  });

  const totalPages = pages.length;
  pages.forEach((pageCmds, index) => {
    const footer = `Page ${index + 1} / ${totalPages}`;
    const footerW = estimateTextWidth(footer, 8, false);
    drawText(pageCmds, MARGIN, 20, "Great Geopolitics Map Generator", "F1", 8, "0.45 0.45 0.52");
    drawText(pageCmds, PAGE_W - MARGIN - footerW, 20, footer, "F1", 8, "0.45 0.45 0.52");
  });

  const objects: string[] = [];
  const pageObjIds = pages.map((_, idx) => 5 + idx * 2);
  objects.push("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map(id => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>\nendobj\n`
  );
  objects.push("3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n");
  objects.push(
    "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n"
  );

  pages.forEach((pageCmds, idx) => {
    const pageId = 5 + idx * 2;
    const contentId = pageId + 1;
    const stream = `${pageCmds.join("\n")}\n`;
    objects.push(
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`
    );
    objects.push(`${contentId} 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}endstream\nendobj\n`);
  });

  const header = "%PDF-1.4\n%FMG-PDF\n";
  const parts: string[] = [header];
  let byteLength = header.length;
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(byteLength);
    parts.push(obj);
    byteLength += obj.length;
  }

  const xrefOffset = byteLength;
  parts.push(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`);
  for (let i = 1; i < offsets.length; i++) {
    parts.push(`${String(offsets[i]).padStart(10, "0")} 00000 n \n`);
  }
  parts.push(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);

  return new TextEncoder().encode(parts.join(""));
}

/** Build and download a `<map> <label>.pdf` table report */
export function downloadTablePdf(fileLabel: string, report: PdfTableReport): void {
  const bytes = buildTablePdf(report);
  downloadFile(bytes as BlobPart, `${getFileName(fileLabel)}.pdf`, "application/pdf");
}
