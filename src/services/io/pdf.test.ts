import { describe, expect, it } from "vitest";
import { buildTablePdf, sanitizePdfText } from "./pdf";

describe("PDF report builder", () => {
  it("sanitizes emoji, arrows, dashes, and control characters for WinAnsi", () => {
    expect(sanitizePdfText("🟡 Grain — ↑10 / ↓5\n(Côte)")).toBe("Grain - +10 / -5 (Côte)");
  });

  it("emits a valid PDF 1.4 document with exact xref offsets, escaping, and multi-page pagination", () => {
    const rows = Array.from({ length: 48 }, (_, i) => [
      `Province (${i + 1}) \\ Sector`,
      "State A",
      `${(i + 1) * 100}`,
      `🌾 Grain (${i + 1})`
    ]);

    const bytes = buildTablePdf({
      title: "State A - Provinces (Goods)",
      subtitle: "Map: Testoria | Generated: 2026-11-27",
      summary: "Provinces: 48 | Producing provinces: 48",
      columns: [
        { label: "Province", weight: 2 },
        { label: "State", weight: 1.5 },
        { label: "Rural", weight: 1, align: "right" },
        { label: "Top goods", weight: 3 }
      ],
      rows
    });

    const text = new TextDecoder("ascii").decode(bytes);
    expect(text.startsWith("%PDF-1.4\n")).toBe(true);
    expect(text.trimEnd().endsWith("%%EOF")).toBe(true);

    // Every object offset in xref points cleanly to `<id> 0 obj`
    const startxrefMatch = /startxref\r?\n(\d+)\r?\n%%EOF/.exec(text);
    expect(startxrefMatch).not.toBeNull();
    const xrefOffset = Number(startxrefMatch![1]);
    const xrefSection = text.slice(xrefOffset);
    const entryMatches = [...xrefSection.matchAll(/^(\d{10}) 00000 n $/gm)];
    expect(entryMatches.length).toBeGreaterThanOrEqual(6);
    entryMatches.forEach((match, idx) => {
      const objOffset = Number(match[1]);
      expect(text.slice(objOffset, objOffset + 16)).toContain(`${idx + 1} 0 obj`);
    });

    // Multi-page pagination and escaped literals are present
    expect(text).toContain("/Count 3");
    expect(text).toContain("Page 1 / 3");
    expect(text).toContain("Page 2 / 3");
    expect(text).toContain("Page 3 / 3");
    expect(text).toContain("Province \\(1\\) \\\\ Sector");
    expect(text).toContain("State A - Provinces \\(Goods\\)");
  });
});
