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

export type PdfReportKpi = {
  label: string;
  value: string;
  note?: string;
  tone?: "neutral" | "positive" | "negative" | "accent";
};

export type PdfReportKeyValue = {
  label: string;
  value: string;
  note?: string;
};

export type PdfReportBar = {
  label: string;
  valueText: string;
  share: number;
  color?: string;
  note?: string;
};

export type PdfReportSparkline = {
  label: string;
  value: string;
  values: readonly number[];
  color?: string;
};

export type PdfReportBlock =
  | { type: "kpis"; items: readonly PdfReportKpi[] }
  | { type: "narrative"; title?: string; text: string }
  | { type: "section"; title: string; subtitle?: string }
  | { type: "keyValue"; title?: string; columns?: 2 | 3; items: readonly PdfReportKeyValue[] }
  | { type: "bars"; title?: string; items: readonly PdfReportBar[] }
  | { type: "sparklines"; title?: string; items: readonly PdfReportSparkline[] }
  | { type: "callout"; title: string; items: readonly string[]; tone?: "info" | "warn" }
  | {
      type: "table";
      title?: string;
      columns: readonly PdfColumn[];
      rows: readonly (readonly string[])[];
      emptyText?: string;
    };

export type PdfReportDocument = {
  title: string;
  kicker?: string;
  subtitle?: string;
  metaRight?: string;
  accentColor?: string;
  orientation?: "portrait" | "landscape";
  footerLeft?: string;
  blocks: readonly PdfReportBlock[];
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

/** Parse CSS hex into print-legible PDF RGB components */
function hexToPdfRgb(hex?: string, fallback = "0.24 0.23 0.29", maxLuminance = 0.72): string {
  if (!hex) return fallback;
  const clean = hex.trim().replace(/^#/, "");
  let r = 0;
  let g = 0;
  let b = 0;
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    r = parseInt(clean.slice(0, 2), 16) / 255;
    g = parseInt(clean.slice(2, 4), 16) / 255;
    b = parseInt(clean.slice(4, 6), 16) / 255;
  } else if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    r = parseInt(clean[0] + clean[0], 16) / 255;
    g = parseInt(clean[1] + clean[1], 16) / 255;
    b = parseInt(clean[2] + clean[2], 16) / 255;
  } else {
    return fallback;
  }
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  if (lum > maxLuminance) {
    const scale = maxLuminance / lum;
    r *= scale;
    g *= scale;
    b *= scale;
  }
  return `${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)}`;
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
  font: "F1" | "F2" | "F3",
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

function drawStrokeRect(
  cmds: string[],
  x: number,
  y: number,
  w: number,
  h: number,
  strokeRgb: string,
  lineWidth = 0.5
): void {
  cmds.push(`${strokeRgb} RG ${lineWidth} w ${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re S`);
}

function drawLine(
  cmds: string[],
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  strokeRgb: string,
  lineWidth = 0.5
): void {
  cmds.push(`${strokeRgb} RG ${lineWidth} w ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`);
}

function drawPolyline(cmds: string[], points: readonly [number, number][], strokeRgb: string, lineWidth = 1.2): void {
  if (points.length < 2) return;
  const path = points.map(([x, y], idx) => `${x.toFixed(2)} ${y.toFixed(2)} ${idx === 0 ? "m" : "l"}`).join(" ");
  cmds.push(`${strokeRgb} RG ${lineWidth} w ${path} S`);
}

function finalizePdfDocument(pages: string[][], pageW: number, pageH: number, includeObliqueFont: boolean): Uint8Array {
  const objects: string[] = [];
  const firstPageId = includeObliqueFont ? 6 : 5;
  const pageObjIds = pages.map((_, idx) => firstPageId + idx * 2);
  objects.push("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map(id => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>\nendobj\n`
  );
  objects.push("3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n");
  objects.push(
    "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n"
  );
  if (includeObliqueFont) {
    objects.push(
      "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>\nendobj\n"
    );
  }
  const fontDict = includeObliqueFont ? "/F1 3 0 R /F2 4 0 R /F3 5 0 R" : "/F1 3 0 R /F2 4 0 R";

  pages.forEach((pageCmds, idx) => {
    const pageId = firstPageId + idx * 2;
    const contentId = pageId + 1;
    const stream = `${pageCmds.join("\n")}\n`;
    objects.push(
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /Font << ${fontDict} >> >> /Contents ${contentId} 0 R >>\nendobj\n`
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

  return finalizePdfDocument(pages, PAGE_W, PAGE_H, false);
}

/** Generate a multi-page formatted State Report PDF 1.4 with masthead, KPIs, charts, callouts, and tables */
export function buildReportPdf(doc: PdfReportDocument): Uint8Array {
  const isLandscape = doc.orientation === "landscape";
  const pageW = isLandscape ? 842 : 595;
  const pageH = isLandscape ? 595 : 842;
  const contentW = pageW - MARGIN * 2;
  const accentRgb = hexToPdfRgb(doc.accentColor, "0.24 0.23 0.34", 0.65);

  const toneRgb = (tone: PdfReportKpi["tone"]): string => {
    if (tone === "positive") return "0.16 0.50 0.25";
    if (tone === "negative") return "0.72 0.20 0.20";
    if (tone === "neutral") return "0.38 0.39 0.45";
    return accentRgb;
  };

  const pages: string[][] = [];
  let cmds: string[] = [];
  let y = pageH - MARGIN;

  const startPage = (firstPage: boolean) => {
    cmds = [];
    pages.push(cmds);
    y = pageH - MARGIN;

    if (firstPage) {
      const metaText = doc.metaRight ? sanitizePdfText(doc.metaRight) : "";
      const metaW = metaText ? estimateTextWidth(metaText, 8, true) + 14 : 0;
      const titleMaxW = Math.max(160, contentW - 26 - metaW);
      const titleLines = wrapLines(doc.title, titleMaxW, 15.5, true);
      const subLines = doc.subtitle ? wrapLines(doc.subtitle, contentW - 24, 8.6, false) : [];
      const kickerH = doc.kicker ? 13 : 0;
      const boxH = 14 + kickerH + titleLines.length * 18 + (subLines.length ? subLines.length * 11.5 + 3 : 0);
      const boxBottom = y - boxH;

      drawRect(cmds, MARGIN, boxBottom, contentW, boxH, "0.965 0.96 0.945");
      drawStrokeRect(cmds, MARGIN, boxBottom, contentW, boxH, "0.86 0.85 0.82", 0.5);
      drawRect(cmds, MARGIN, y - 4, contentW, 4, accentRgb);
      drawRect(cmds, MARGIN, boxBottom, 3.5, boxH, accentRgb);

      let curY = y - 15;
      if (doc.kicker) {
        drawText(cmds, MARGIN + 12, curY, doc.kicker.toUpperCase(), "F2", 7.4, accentRgb);
        curY -= 14;
      }
      if (metaText) {
        const pillW = Math.min(contentW * 0.4, metaW);
        const pillX = MARGIN + contentW - 10 - pillW;
        const pillY = y - 22;
        drawRect(cmds, pillX, pillY, pillW, 14, "0.92 0.92 0.94");
        const mw = estimateTextWidth(metaText, 7.6, true);
        drawText(cmds, pillX + Math.max(4, (pillW - mw) / 2), pillY + 4, metaText, "F2", 7.6, "0.24 0.24 0.30");
      }
      titleLines.forEach((line, idx) => {
        drawText(cmds, MARGIN + 12, curY - idx * 18, line, "F2", 15.5, "0.11 0.11 0.15");
      });
      curY -= titleLines.length * 18;
      if (subLines.length) {
        curY -= 1;
        subLines.forEach((line, idx) => {
          drawText(cmds, MARGIN + 12, curY - idx * 11.5, line, "F1", 8.6, "0.35 0.35 0.42");
        });
      }
      y = boxBottom - 10;
      return;
    }

    const headTitle = wrapLines(doc.title, contentW * 0.68, 8.8, true)[0];
    drawText(cmds, MARGIN, y - 8, headTitle, "F2", 8.8, "0.25 0.25 0.30");
    if (doc.kicker) {
      const kicker = wrapLines(doc.kicker.toUpperCase(), contentW * 0.3, 7.2, true)[0];
      const kw = estimateTextWidth(kicker, 7.2, true);
      drawText(cmds, MARGIN + contentW - kw, y - 8, kicker, "F2", 7.2, accentRgb);
    }
    drawLine(cmds, MARGIN, y - 13, MARGIN + contentW, y - 13, accentRgb, 0.7);
    y -= 22;
  };

  const ensureSpace = (height: number): void => {
    if (y - height < BOTTOM_LIMIT) startPage(false);
  };

  const drawSubHeading = (title: string): void => {
    ensureSpace(44);
    drawText(cmds, MARGIN, y - 9, title, "F2", 9.4, "0.18 0.18 0.23");
    y -= 15;
  };

  startPage(true);

  for (const block of doc.blocks) {
    if (block.type === "section") {
      y -= 3;
      ensureSpace(56);
      drawText(cmds, MARGIN, y - 10, block.title, "F2", 11, "0.12 0.12 0.17");
      if (block.subtitle) {
        const sub = wrapLines(block.subtitle, contentW * 0.45, 8, false)[0];
        const sw = estimateTextWidth(sub, 8, false);
        drawText(cmds, MARGIN + contentW - sw, y - 10, sub, "F3", 8, "0.42 0.42 0.48");
      }
      drawLine(cmds, MARGIN, y - 15, MARGIN + contentW, y - 15, accentRgb, 0.95);
      y -= 23;
      continue;
    }

    if (block.type === "narrative") {
      const textLines = wrapLines(block.text, contentW - 22, 8.8, false);
      const titleH = block.title ? 14 : 0;
      const boxH = 12 + titleH + textLines.length * 12;
      ensureSpace(Math.min(boxH, 160));
      const bottom = y - boxH;
      drawRect(cmds, MARGIN, bottom, contentW, boxH, "0.975 0.97 0.955");
      drawStrokeRect(cmds, MARGIN, bottom, contentW, boxH, "0.87 0.86 0.83", 0.4);
      drawRect(cmds, MARGIN, bottom, 3, boxH, accentRgb);
      let curY = y - 13;
      if (block.title) {
        drawText(cmds, MARGIN + 10, curY, block.title, "F2", 8.8, accentRgb);
        curY -= 14;
      }
      textLines.forEach((line, idx) => {
        drawText(cmds, MARGIN + 10, curY - idx * 12, line, "F1", 8.8, "0.18 0.18 0.22");
      });
      y = bottom - 9;
      continue;
    }

    if (block.type === "kpis" && block.items.length) {
      const perRow = 4;
      const gap = 8;
      for (let start = 0; start < block.items.length; start += perRow) {
        const slice = block.items.slice(start, start + perRow);
        const cols = slice.length;
        const cardW = (contentW - gap * (cols - 1)) / cols;
        const prepared = slice.map(item => {
          const innerW = Math.max(30, cardW - 14);
          const lbl = wrapLines(item.label.toUpperCase(), innerW, 6.8, true)[0];
          const valSize = estimateTextWidth(sanitizePdfText(item.value), 11.5, true) <= innerW ? 11.5 : 9.4;
          const val = wrapLines(item.value, innerW, valSize, true)[0];
          const noteLines = item.note ? wrapLines(item.note, innerW, 7.2, false).slice(0, 2) : [];
          return { item, lbl, val, valSize, noteLines };
        });
        const maxNoteLines = Math.max(0, ...prepared.map(p => p.noteLines.length));
        const cardH = Math.max(44, 34 + maxNoteLines * 9.5);
        ensureSpace(cardH + 6);
        const cardBottom = y - cardH;
        prepared.forEach((p, idx) => {
          const cx = MARGIN + idx * (cardW + gap);
          const toneColor = toneRgb(p.item.tone);
          drawRect(cmds, cx, cardBottom, cardW, cardH, "0.985 0.985 0.99");
          drawStrokeRect(cmds, cx, cardBottom, cardW, cardH, "0.86 0.86 0.89", 0.45);
          drawRect(cmds, cx, y - 2.5, cardW, 2.5, toneColor);
          drawText(cmds, cx + 7, y - 12, p.lbl, "F2", 6.8, "0.42 0.42 0.48");
          drawText(cmds, cx + 7, y - 25.5, p.val, "F2", p.valSize, "0.12 0.12 0.17");
          p.noteLines.forEach((line, lIdx) => {
            drawText(cmds, cx + 7, y - 36.5 - lIdx * 9.5, line, "F3", 7.2, "0.40 0.40 0.46");
          });
        });
        y = cardBottom - 9;
      }
      continue;
    }

    if (block.type === "keyValue" && block.items.length) {
      if (block.title) drawSubHeading(block.title);
      const cols = block.columns ?? 2;
      const gap = 10;
      const colW = (contentW - gap * (cols - 1)) / cols;
      for (let start = 0; start < block.items.length; start += cols) {
        const slice = block.items.slice(start, start + cols);
        const cells = slice.map(item => {
          const innerW = Math.max(40, colW - 8);
          const lbl = wrapLines(item.label, innerW, 7.3, false)[0];
          const valLines = wrapLines(item.value, innerW, 8.8, true);
          const noteLines = item.note ? wrapLines(item.note, innerW, 7.3, false) : [];
          return { lbl, valLines, noteLines };
        });
        const maxValLines = Math.max(1, ...cells.map(c => c.valLines.length));
        const maxNoteLines = Math.max(0, ...cells.map(c => c.noteLines.length));
        const rowH = 14 + maxValLines * 11 + (maxNoteLines ? maxNoteLines * 9.5 + 1 : 0) + 4;
        ensureSpace(rowH);
        const rowBottom = y - rowH;
        drawLine(cmds, MARGIN, rowBottom + 1, MARGIN + contentW, rowBottom + 1, "0.90 0.90 0.92", 0.4);
        cells.forEach((cell, idx) => {
          const cx = MARGIN + idx * (colW + gap);
          drawText(cmds, cx + 2, y - 9, cell.lbl, "F1", 7.3, "0.44 0.44 0.50");
          cell.valLines.forEach((line, lIdx) => {
            drawText(cmds, cx + 2, y - 20.5 - lIdx * 11, line, "F2", 8.8, "0.14 0.14 0.18");
          });
          const noteStartY = y - 20.5 - cell.valLines.length * 11;
          cell.noteLines.forEach((line, lIdx) => {
            drawText(cmds, cx + 2, noteStartY - lIdx * 9.5, line, "F3", 7.3, "0.40 0.40 0.46");
          });
        });
        y = rowBottom - 2;
      }
      y -= 6;
      continue;
    }

    if (block.type === "bars" && block.items.length) {
      if (block.title) drawSubHeading(block.title);
      const labelW = contentW * 0.34;
      const trackW = contentW * 0.42;
      const valueW = contentW * 0.22;
      const trackX = MARGIN + labelW + 6;
      for (const item of block.items) {
        const noteLines = item.note ? wrapLines(item.note, trackW + valueW, 7.1, false).slice(0, 1) : [];
        const rowH = noteLines.length ? 25 : 16;
        ensureSpace(rowH);
        const lbl = wrapLines(item.label, labelW - 4, 8.2, false)[0];
        const valText = wrapLines(item.valueText, valueW, 8.2, true)[0];
        const fillPct = Math.max(0, Math.min(100, item.share)) / 100;
        const fillRgb = hexToPdfRgb(item.color, accentRgb, 0.78);
        drawText(cmds, MARGIN, y - 9.5, lbl, "F1", 8.2, "0.16 0.16 0.20");
        drawRect(cmds, trackX, y - 10.5, trackW, 7.5, "0.92 0.92 0.94");
        if (fillPct > 0) drawRect(cmds, trackX, y - 10.5, Math.max(1.5, trackW * fillPct), 7.5, fillRgb);
        const vw = estimateTextWidth(valText, 8.2, true);
        drawText(cmds, MARGIN + contentW - vw, y - 9.5, valText, "F2", 8.2, "0.14 0.14 0.18");
        if (noteLines.length) drawText(cmds, trackX, y - 20, noteLines[0], "F3", 7.1, "0.42 0.42 0.48");
        y -= rowH;
      }
      y -= 6;
      continue;
    }

    if (block.type === "sparklines" && block.items.length) {
      if (block.title) drawSubHeading(block.title);
      const perRow = isLandscape ? Math.min(4, block.items.length) : Math.min(3, block.items.length);
      const gap = 8;
      const cardH = 54;
      for (let start = 0; start < block.items.length; start += perRow) {
        const slice = block.items.slice(start, start + perRow);
        const cardW = (contentW - gap * (slice.length - 1)) / slice.length;
        ensureSpace(cardH + 8);
        const cardBottom = y - cardH;
        slice.forEach((sp, idx) => {
          const cx = MARGIN + idx * (cardW + gap);
          const strokeRgb = hexToPdfRgb(sp.color, accentRgb, 0.75);
          drawRect(cmds, cx, cardBottom, cardW, cardH, "0.985 0.985 0.99");
          drawStrokeRect(cmds, cx, cardBottom, cardW, cardH, "0.86 0.86 0.89", 0.45);

          const lbl = wrapLines(sp.label, cardW * 0.56, 7.3, false)[0];
          const val = wrapLines(sp.value, cardW * 0.38, 8.2, true)[0];
          drawText(cmds, cx + 6, y - 11, lbl, "F1", 7.3, "0.38 0.38 0.44");
          const vw = estimateTextWidth(val, 8.2, true);
          drawText(cmds, cx + cardW - 6 - vw, y - 11, val, "F2", 8.2, "0.14 0.14 0.18");

          const chartX = cx + 6;
          const chartY = cardBottom + 6;
          const chartW = Math.max(20, cardW - 12);
          const chartH = 27;
          drawLine(cmds, chartX, chartY, chartX + chartW, chartY, "0.90 0.90 0.93", 0.4);
          drawLine(cmds, chartX, chartY + chartH, chartX + chartW, chartY + chartH, "0.90 0.90 0.93", 0.4);

          if (sp.values.length >= 2) {
            const min = Math.min(...sp.values);
            const max = Math.max(...sp.values);
            const span = max - min || 1;
            const pts: [number, number][] = sp.values.map((v, pIdx) => [
              chartX + (pIdx / (sp.values.length - 1)) * chartW,
              chartY + 2 + ((v - min) / span) * (chartH - 4)
            ]);
            drawPolyline(cmds, pts, strokeRgb, 1.25);
          } else {
            drawLine(cmds, chartX, chartY + chartH / 2, chartX + chartW, chartY + chartH / 2, strokeRgb, 1);
          }
        });
        y = cardBottom - 8;
      }
      continue;
    }

    if (block.type === "callout" && block.items.length) {
      const isWarn = block.tone === "warn";
      const fill = isWarn ? "0.99 0.94 0.94" : "0.95 0.965 0.99";
      const border = isWarn ? "0.88 0.72 0.72" : "0.78 0.84 0.92";
      const bar = isWarn ? "0.74 0.18 0.18" : accentRgb;
      const wrappedItems = block.items.flatMap(entry => wrapLines(`- ${entry}`, contentW - 22, 8.2, false));
      const boxH = 22 + wrappedItems.length * 11;
      ensureSpace(Math.min(boxH, 140));
      const bottom = y - boxH;
      drawRect(cmds, MARGIN, bottom, contentW, boxH, fill);
      drawStrokeRect(cmds, MARGIN, bottom, contentW, boxH, border, 0.45);
      drawRect(cmds, MARGIN, bottom, 3, boxH, bar);
      drawText(cmds, MARGIN + 10, y - 13, block.title, "F2", 8.8, bar);
      wrappedItems.forEach((line, idx) => {
        drawText(cmds, MARGIN + 10, y - 26 - idx * 11, line, "F1", 8.2, "0.20 0.20 0.24");
      });
      y = bottom - 9;
      continue;
    }

    if (block.type === "table") {
      if (block.title) drawSubHeading(block.title);
      const totalWeight = block.columns.reduce((sum, col) => sum + Math.max(col.weight, 0.2), 0) || 1;
      const colWidths = block.columns.map(col => (Math.max(col.weight, 0.2) / totalWeight) * contentW);
      const colX: number[] = [];
      let cursorX = MARGIN;
      for (const w of colWidths) {
        colX.push(cursorX);
        cursorX += w;
      }

      const drawHeader = () => {
        const barY = y - TABLE_HEADER_H;
        drawRect(cmds, MARGIN, barY, contentW, TABLE_HEADER_H, accentRgb);
        block.columns.forEach((col, i) => {
          const label = wrapLines(col.label, Math.max(10, colWidths[i] - CELL_PAD_X * 2), 8, true)[0];
          const w = estimateTextWidth(label, 8, true);
          const x =
            col.align === "right"
              ? Math.max(colX[i] + CELL_PAD_X, colX[i] + colWidths[i] - CELL_PAD_X - w)
              : colX[i] + CELL_PAD_X;
          drawText(cmds, x, barY + 7, label, "F2", 8, "1 1 1");
        });
        y = barY;
      };

      const rowsToRender = block.rows.length
        ? block.rows
        : [[block.emptyText || "-", ...block.columns.slice(1).map(() => "")]];
      const firstWrapped = block.columns.map((_col, i) =>
        wrapLines(rowsToRender[0][i] ?? "", Math.max(10, colWidths[i] - CELL_PAD_X * 2), 8, false)
      );
      const firstRowH = Math.max(1, ...firstWrapped.map(l => l.length)) * 10.5 + 8;
      ensureSpace(TABLE_HEADER_H + firstRowH);
      drawHeader();

      rowsToRender.forEach((row, rowIndex) => {
        const wrappedCells = block.columns.map((_col, i) =>
          wrapLines(row[i] ?? "", Math.max(10, colWidths[i] - CELL_PAD_X * 2), 8, false)
        );
        const maxLines = Math.max(1, ...wrappedCells.map(lines => lines.length));
        const rowH = maxLines * 10.5 + 8;

        if (y - rowH < BOTTOM_LIMIT) {
          startPage(false);
          drawHeader();
        }

        const rowBottom = y - rowH;
        if (rowIndex % 2 === 1) drawRect(cmds, MARGIN, rowBottom, contentW, rowH, "0.97 0.97 0.985");
        drawLine(cmds, MARGIN, rowBottom, MARGIN + contentW, rowBottom, "0.87 0.87 0.90", 0.45);

        block.columns.forEach((col, i) => {
          wrappedCells[i].forEach((line, lineIdx) => {
            const w = estimateTextWidth(line, 8, false);
            const x =
              col.align === "right"
                ? Math.max(colX[i] + CELL_PAD_X, colX[i] + colWidths[i] - CELL_PAD_X - w)
                : colX[i] + CELL_PAD_X;
            const textY = y - 11.5 - lineIdx * 10.5;
            drawText(cmds, x, textY, line, "F1", 8, "0.14 0.14 0.18");
          });
        });
        y = rowBottom;
      });
      y -= 10;
    }
  }

  const totalPages = pages.length;
  const footerLeft = doc.footerLeft || "Great Geopolitics Map Generator";
  pages.forEach((pageCmds, index) => {
    const pageLabel = `Page ${index + 1} / ${totalPages}`;
    const pw = estimateTextWidth(pageLabel, 7.8, false);
    drawLine(pageCmds, MARGIN, 32, pageW - MARGIN, 32, "0.84 0.84 0.87", 0.5);
    drawText(pageCmds, MARGIN, 19, footerLeft, "F1", 7.8, "0.45 0.45 0.52");
    drawText(pageCmds, pageW - MARGIN - pw, 19, pageLabel, "F1", 7.8, "0.45 0.45 0.52");
  });

  return finalizePdfDocument(pages, pageW, pageH, true);
}

/** Build and download a `<map> <label>.pdf` table report */
export function downloadTablePdf(fileLabel: string, report: PdfTableReport): void {
  const bytes = buildTablePdf(report);
  downloadFile(bytes as BlobPart, `${getFileName(fileLabel)}.pdf`, "application/pdf");
}

/** Build and download a structured `<map> <label>.pdf` state report */
export function downloadReportPdf(fileLabel: string, doc: PdfReportDocument): void {
  const bytes = buildReportPdf(doc);
  downloadFile(bytes as BlobPart, `${getFileName(fileLabel)}.pdf`, "application/pdf");
}
